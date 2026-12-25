/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/unbound-method */
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
  type Type,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { TemplateStudioV2Guard } from '../templates/guards/template-studio-v2.guard';
import { TEMPLATE_PACKAGE_LIMITS } from '../templates/template-package';
import {
  EVENT,
  makeDesignDb,
  OWNER,
  STRANGER,
  TEMPLATE,
  uuid,
  VALID_CONFIG,
} from './design-db.fake-spec';
import {
  CreateDesignDraftDto,
  SaveDesignDraftDto,
} from './dto/event-design.dto';
import { EventDesignDraftsService } from './event-design-drafts.service';
import { EventDesignsController } from './event-designs.controller';

const MB = 1024 * 1024;

function setup() {
  const db = makeDesignDb();
  const service = new EventDesignDraftsService(
    db.prisma,
    db.storage,
    db.activityLogs as never,
  );
  const live = (extra = {}) => db.addVersion(3, 'PUBLISHED', extra);
  const draft = (extra = {}) => db.addVersion(4, 'DRAFT', extra);
  const refs = (...items: [string, number, number][]) =>
    items.map(([slot, order, n]) => ({ slot, order, assetId: uuid(n) }));
  const save = (body: Record<string, unknown> = {}, user = OWNER) => {
    const current = db.state.versions.find((v) => v.status === 'DRAFT');
    return service.saveDraft(
      EVENT,
      {
        config: VALID_CONFIG,
        assets: current?.assets ?? [],
        expectedUpdatedAt: current?.updatedAt.toISOString(),
        ...body,
      } as never,
      user,
    );
  };
  return { ...db, service, live, draft, refs, save };
}

const conflict = (extra: Record<string, unknown> = {}) =>
  expect.objectContaining({
    response: expect.objectContaining({ code: 'VERSION_CONFLICT', ...extra }),
  });

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const validate = (metatype: Type, body: unknown) =>
  pipe.transform(body, { type: 'body', metatype });

describe('starting a draft', () => {
  it('copies the live version under the next number', async () => {
    const { service, live, refs, addAsset, state, activityLogs } = setup();
    addAsset(1);
    live({ assets: refs(['image', 0, 1]) });
    const view = await service.createDraft(EVENT, { from: 'current' }, OWNER);
    expect(view).toMatchObject({
      versionNo: 4,
      publishedAt: null,
      config: { no: 3 },
      assets: [{ id: uuid(1), slot: 'image', order: 0 }],
    });
    const row = state.versions.find((v) => v.versionNo === 4);
    expect(row).toMatchObject({
      status: 'DRAFT',
      originVersionId: 'v1',
      sourceTemplateId: TEMPLATE,
      createdBy: OWNER.id,
    });
    expect(state.versions.find((v) => v.versionNo === 3)?.status).toBe(
      'PUBLISHED',
    );
    expect(activityLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EVENT_DESIGN_DRAFT_CREATE',
        entityType: 'event_design',
        eventId: EVENT,
      }),
    );
  });

  it('gives an older event its copy first, template lock before event lock', async () => {
    const { service, state, locks } = setup();
    const view = await service.createDraft(EVENT, { from: 'current' }, OWNER);
    expect(view).toMatchObject({ versionNo: 2, config: { from: 'pinned' } });
    expect(state.versions.map((v) => [v.versionNo, v.status])).toEqual([
      [1, 'PUBLISHED'],
      [2, 'DRAFT'],
    ]);
    expect(locks.slice(0, 2)).toEqual(['template', 'event']);
  });

  it('locks no template when the event already has a design', async () => {
    const { service, live, locks } = setup();
    live();
    await service.createDraft(EVENT, { from: 'current' }, OWNER);
    expect(locks[0]).toBe('event');
    expect(locks).not.toContain('template');
  });

  it('stops when the event moved to another template in between', async () => {
    const { service, state, prisma } = setup();
    const read = prisma.event.findFirst;
    prisma.event.findFirst = async (args: never) => {
      const event = { ...(await read(args)) };
      state.events[0].templateId = 'another-template';
      return event;
    };
    await expect(
      service.createDraft(EVENT, { from: 'current' }, OWNER),
    ).rejects.toEqual(conflict());
    expect(state.versions).toHaveLength(0);
  });

  it('refuses a second draft', async () => {
    const { service, live, draft, state } = setup();
    live();
    const row = draft();
    await expect(
      service.createDraft(EVENT, { from: 'current' }, OWNER),
    ).rejects.toEqual(
      conflict({ currentUpdatedAt: row.updatedAt.toISOString() }),
    );
    expect(state.versions).toHaveLength(2);
  });

  it('refuses a tab that opened an older live version', async () => {
    const { service, addVersion, state } = setup();
    addVersion(3, 'ARCHIVED');
    addVersion(4, 'PUBLISHED');
    const from = (n: number) =>
      service.createDraft(
        EVENT,
        {
          from: 'current',
          expectedPublishedId: state.versions.find((v) => v.versionNo === n)!
            .id,
        },
        OWNER,
      );
    await expect(from(3)).rejects.toEqual(conflict());
    expect(state.versions).toHaveLength(2);
    await expect(from(4)).resolves.toMatchObject({ versionNo: 5 });
  });

  it('turns a lost race into a conflict', async () => {
    const { service, live, prisma } = setup();
    live();
    const { Prisma } = jest.requireActual('database');
    prisma.eventDesignVersion.create = jest.fn().mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.createDraft(EVENT, { from: 'current' }, OWNER),
    ).rejects.toEqual(conflict());
  });

  it('puts an earlier version into a new draft', async () => {
    const { service, addVersion, live, activityLogs } = setup();
    addVersion(1, 'ARCHIVED');
    live();
    const view = await service.createDraft(
      EVENT,
      { from: 'version', versionId: 'v1' },
      OWNER,
    );
    expect(view).toMatchObject({ versionNo: 4, config: { no: 1 } });
    expect(activityLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EVENT_DESIGN_RESTORE',
        metadata: { versionNo: 4, fromVersionNo: 1 },
      }),
    );
  });

  it('replaces the content of the current draft only when it is the expected one', async () => {
    const { service, addVersion, live, draft, state } = setup();
    addVersion(1, 'ARCHIVED');
    live();
    const row = draft();
    const before = row.updatedAt;
    for (const expectedUpdatedAt of [undefined, new Date(0).toISOString()]) {
      await expect(
        service.createDraft(
          EVENT,
          { from: 'version', versionId: 'v1', expectedUpdatedAt },
          OWNER,
        ),
      ).rejects.toEqual(conflict());
    }
    const view = await service.createDraft(
      EVENT,
      {
        from: 'version',
        versionId: 'v1',
        expectedUpdatedAt: before.toISOString(),
      },
      OWNER,
    );
    expect(view).toMatchObject({ id: 'v4', versionNo: 4, config: { no: 1 } });
    expect(view.updatedAt).not.toBe(before.toISOString());
    expect(state.versions).toHaveLength(3);
  });

  it('only restores versions of this event that were live', async () => {
    const { service, addVersion, live, draft } = setup();
    addVersion(2, 'ARCHIVED', { publishedAt: null });
    addVersion(9, 'ARCHIVED', { eventId: 'someone-else' });
    live();
    draft();
    for (const versionId of ['v2', 'v4', 'v9']) {
      await expect(
        service.createDraft(EVENT, { from: 'version', versionId }, OWNER),
      ).rejects.toThrow(NotFoundException);
    }
  });

  it('accepts only the ways of starting that exist today', async () => {
    for (const from of ['origin', 'template', 'blank', undefined]) {
      await expect(validate(CreateDesignDraftDto, { from })).rejects.toThrow(
        BadRequestException,
      );
    }
    await expect(
      validate(CreateDesignDraftDto, { from: 'version' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      validate(CreateDesignDraftDto, { from: 'current' }),
    ).resolves.toBeDefined();
  });

  it('is refused for a locked design and for strangers', async () => {
    const { service, live, state } = setup();
    live();
    await expect(
      service.createDraft(EVENT, { from: 'current' }, STRANGER),
    ).rejects.toThrow(NotFoundException);
    state.events[0].status = 'ARCHIVED';
    await expect(
      service.createDraft(EVENT, { from: 'current' }, OWNER),
    ).rejects.toThrow(ConflictException);
    state.events[0].status = 'PUBLISHED';
    state.templates[0].renderer = 'CODED';
    await expect(
      service.createDraft(EVENT, { from: 'current' }, OWNER),
    ).rejects.toThrow(ConflictException);
    expect(state.versions).toHaveLength(1);
  });

  it('needs the studio switch on every route that writes', () => {
    for (const route of ['createDraft', 'saveDraft'] as const) {
      const guards: unknown[] =
        Reflect.getMetadata(
          GUARDS_METADATA,
          EventDesignsController.prototype[route],
        ) ?? [];
      expect(guards).toContain(TemplateStudioV2Guard);
    }
  });
});

describe('saving a draft', () => {
  it('stores config and assets, without sample data or a log row', async () => {
    const { live, draft, save, refs, addAsset, state, activityLogs } = setup();
    addAsset(1);
    live();
    const before = draft().updatedAt;
    const view = await save({
      config: { ...VALID_CONFIG, sampleData: { groomName: 'Contoh' } },
      assets: refs(['image', 0, 1]),
    });
    expect(view.config).toEqual(VALID_CONFIG);
    expect(view.assets).toEqual([
      { id: uuid(1), slot: 'image', order: 0, mimeType: 'image/png' },
    ]);
    expect(view.updatedAt).not.toBe(before.toISOString());
    expect(state.versions[1].config).toEqual(VALID_CONFIG);
    expect(state.versions[0].config).toEqual({ version: 1, no: 3 });
    expect(activityLogs.record).not.toHaveBeenCalled();
  });

  it('always moves updatedAt forward', async () => {
    const { live, draft, save } = setup();
    live();
    const future = new Date(Date.now() + 60_000);
    draft({ updatedAt: future });
    const view = await save();
    expect(new Date(view.updatedAt).getTime()).toBeGreaterThan(
      future.getTime(),
    );
  });

  it('refuses a stale tab and names the current time', async () => {
    const { live, draft, save, state } = setup();
    live();
    const row = draft();
    await expect(
      save({ expectedUpdatedAt: new Date(0).toISOString() }),
    ).rejects.toEqual(
      conflict({ currentUpdatedAt: row.updatedAt.toISOString() }),
    );
    expect(state.versions[1].config).toEqual({ version: 1, no: 4 });
  });

  it('refuses when the draft is gone', async () => {
    const { live, save } = setup();
    live();
    await expect(
      save({ expectedUpdatedAt: new Date().toISOString() }),
    ).rejects.toEqual(conflict());
  });

  it('takes only files of this event, in their own slot and in range', async () => {
    const { live, draft, save, refs, addAsset, state } = setup();
    addAsset(1);
    addAsset(2);
    addAsset(3, 'image', { eventId: 'someone-else' });
    addAsset(4, 'thumbnail');
    addAsset(5, 'video');
    addAsset(6, 'music');
    live();
    draft();
    const bad = [
      refs(['image', 0, 3]),
      refs(['image', 0, 99]),
      refs(['ornament', 0, 1]),
      refs(['image', 0, 1], ['image', 0, 2]),
      refs(['thumbnail', 0, 4]),
      refs(['image', 24, 1]),
      refs(['video', 3, 5]),
      refs(['music', 1, 6]),
    ];
    for (const assets of bad) {
      await expect(save({ assets })).rejects.toThrow(/berkas/i);
    }
    expect(state.versions[1].assets).toEqual([]);
  });

  it('limits the total size', async () => {
    const { live, draft, save, refs, addAsset, storage } = setup();
    addAsset(1);
    addAsset(2);
    live();
    draft();
    storage.getStoredSize.mockResolvedValue(
      TEMPLATE_PACKAGE_LIMITS.totalAssetBytes / 2 + MB,
    );
    await expect(
      save({ assets: refs(['image', 0, 1], ['image', 1, 2]) }),
    ).rejects.toThrow('150 MB');
    await expect(
      save({ assets: refs(['image', 0, 1]) }),
    ).resolves.toBeDefined();
  });

  it('measures files only when the asset list changes', async () => {
    const { live, draft, save, refs, addAsset, storage } = setup();
    addAsset(1);
    live();
    draft({ assets: refs(['image', 0, 1]) });
    await save({ config: { ...VALID_CONFIG, renderRevision: 1 } });
    expect(storage.getStoredSize).not.toHaveBeenCalled();
  });

  it('refuses a locked design and strangers', async () => {
    const { live, draft, save, state } = setup();
    live();
    draft();
    await expect(save({}, STRANGER)).rejects.toThrow(NotFoundException);
    state.events[0].status = 'ARCHIVED';
    await expect(save()).rejects.toThrow(ConflictException);
  });

  it('checks the body shape', async () => {
    const body = {
      config: VALID_CONFIG,
      assets: [{ slot: 'image', order: 0, assetId: uuid(1) }],
      expectedUpdatedAt: new Date().toISOString(),
    };
    await expect(validate(SaveDesignDraftDto, body)).resolves.toBeDefined();
    for (const wrong of [
      { ...body, assets: undefined },
      { ...body, expectedUpdatedAt: undefined },
      { ...body, config: undefined },
      { ...body, assets: [{ slot: 'thumbnail', order: 0, assetId: uuid(1) }] },
      { ...body, assets: [{ slot: 'image', order: 0, assetId: 'x' }] },
      { ...body, assets: [{ slot: 'image', order: 0, storageKey: 'media/1' }] },
    ]) {
      await expect(validate(SaveDesignDraftDto, wrong)).rejects.toThrow(
        BadRequestException,
      );
    }
  });
});
