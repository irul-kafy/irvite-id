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
  OTHER_TEMPLATE,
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
    expect(locks.slice(0, 2)).toEqual([`template:${TEMPLATE}`, 'event']);
  });

  it('locks no template when the event already has a design', async () => {
    const { service, live, locks } = setup();
    live();
    await service.createDraft(EVENT, { from: 'current' }, OWNER);
    expect(locks[0]).toBe('event');
    expect(locks.some((lock) => lock.startsWith('template'))).toBe(false);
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

  it('accepts each way of starting with exactly what it needs', async () => {
    const accepted = [
      { from: 'current' },
      { from: 'origin' },
      { from: 'version', versionId: uuid(1) },
      { from: 'template', templateId: OTHER_TEMPLATE },
      { from: 'blank', config: VALID_CONFIG },
    ];
    for (const body of accepted) {
      await expect(validate(CreateDesignDraftDto, body)).resolves.toBeDefined();
    }
    const refused = [
      {},
      { from: 'template' },
      { from: 'version' },
      { from: 'blank' },
      { from: 'blank', config: { version: 1 } },
      { from: 'something' },
    ];
    for (const body of refused) {
      await expect(validate(CreateDesignDraftDto, body)).rejects.toThrow(
        BadRequestException,
      );
    }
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

describe('changing the design', () => {
  const change = (extra = {}) =>
    ({ from: 'template', templateId: OTHER_TEMPLATE, ...extra }) as never;
  const blank = (extra = {}) =>
    ({
      from: 'blank',
      config: { ...VALID_CONFIG, sampleData: { a: 1 } },
      ...extra,
    }) as never;

  function withTemplateFiles() {
    const db = setup();
    db.state.templateAssets.push(
      ...[
        ['image', 0, 'media/tpl-foto'],
        ['music', 0, 'media/tpl-lagu'],
        ['thumbnail', 0, 'media/tpl-thumb'],
      ].map(([slot, order, storageKey]) => ({
        templateId: OTHER_TEMPLATE,
        slot,
        order,
        storageKey,
        mimeType: 'image/png',
      })),
    );
    db.state.templateVersions.push(
      ...[1, 2, 3].map((versionNo) => ({
        id: `other-${versionNo}`,
        templateId: OTHER_TEMPLATE,
        versionNo,
        status: versionNo === 3 ? 'DRAFT' : 'PUBLISHED',
        config: { version: 1, no: versionNo, sampleData: { a: 1 } },
      })),
    );
    return db;
  }

  it('fills the draft from another template and leaves the live version alone', async () => {
    const { service, live, state, activityLogs } = withTemplateFiles();
    const before = { ...live() };
    const view = await service.createDraft(EVENT, change(), OWNER);
    expect(state.versions.map((v) => [v.versionNo, v.status])).toEqual([
      [3, 'PUBLISHED'],
      [4, 'ARCHIVED'],
      [5, 'DRAFT'],
    ]);
    const [published, copy, draft] = state.versions;
    expect(published).toEqual(before);
    expect(copy).toMatchObject({
      config: { version: 1, no: 2 },
      originVersionId: copy.id,
      publishedAt: null,
    });
    expect(draft).toMatchObject({
      config: { version: 1, no: 2 },
      assets: copy.assets,
      originVersionId: copy.id,
      sourceTemplateId: OTHER_TEMPLATE,
      sourceTemplateVersionId: 'other-2',
    });
    expect(copy.config).not.toHaveProperty('sampleData');
    expect(view.assets.map((a) => a.slot)).toEqual(['image', 'music']);
    expect(state.events[0].templateId).toBe(TEMPLATE);
    expect(activityLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EVENT_DESIGN_CHANGE',
        metadata: { versionNo: 5, templateId: OTHER_TEMPLATE },
      }),
    );
  });

  it('uses the files the event already has instead of adding them twice', async () => {
    const { service, live, state, addAsset } = withTemplateFiles();
    addAsset(1, 'image', { storageKey: 'media/tpl-foto' });
    live();
    await service.createDraft(EVENT, change(), OWNER);
    expect(state.assets.map((a) => a.storageKey).sort()).toEqual([
      'media/tpl-foto',
      'media/tpl-lagu',
    ]);
    const draft = state.versions.find((v) => v.status === 'DRAFT')!;
    expect(draft.assets).toContainEqual({
      slot: 'image',
      order: 0,
      assetId: uuid(1),
    });
  });

  it('replaces an unpublished draft only when it is the expected one, and drops its first copy', async () => {
    const { service, live, state } = withTemplateFiles();
    live();
    const first = await service.createDraft(EVENT, change(), OWNER);
    await expect(service.createDraft(EVENT, change(), OWNER)).rejects.toEqual(
      conflict(),
    );
    const second = await service.createDraft(
      EVENT,
      change({ expectedUpdatedAt: first.updatedAt }),
      OWNER,
    );
    expect(second).toMatchObject({ id: first.id, versionNo: first.versionNo });
    expect(state.versions.map((v) => v.status).sort()).toEqual([
      'ARCHIVED',
      'DRAFT',
      'PUBLISHED',
    ]);
    const draft = state.versions.find((v) => v.status === 'DRAFT')!;
    expect(state.versions.map((v) => v.id)).toContain(draft.originVersionId);
  });

  it('starts from nothing: no origin, no source, no files', async () => {
    const { service, live, state } = setup();
    live();
    await service.createDraft(EVENT, blank(), OWNER);
    expect(state.versions).toHaveLength(2);
    expect(state.versions[1]).toMatchObject({
      versionNo: 4,
      status: 'DRAFT',
      config: VALID_CONFIG,
      assets: [],
      originVersionId: null,
      sourceTemplateId: null,
      sourceTemplateVersionId: null,
    });
    expect(state.versions[1].config).not.toHaveProperty('sampleData');
  });

  it('checks a blank design like any other', async () => {
    const { service, live, state } = setup();
    live();
    await expect(
      service.createDraft(EVENT, blank({ config: { version: 1 } }), OWNER),
    ).rejects.toThrow(BadRequestException);
    expect(state.versions).toHaveLength(1);
  });

  it('goes back to the first copy of the draft, else of the live version', async () => {
    const { service, addVersion, draft, state } = setup();
    addVersion(1, 'ARCHIVED');
    addVersion(2, 'ARCHIVED', { originVersionId: 'v2', publishedAt: null });
    addVersion(3, 'PUBLISHED');
    const reset = await service.createDraft(EVENT, { from: 'origin' }, OWNER);
    expect(reset.config).toMatchObject({ no: 1 });
    state.versions = state.versions.filter((v) => v.status !== 'DRAFT');
    const open = draft({ originVersionId: 'v2' });
    const again = await service.createDraft(
      EVENT,
      { from: 'origin', expectedUpdatedAt: open.updatedAt.toISOString() },
      OWNER,
    );
    expect(again.config).toMatchObject({ no: 2 });
  });

  it('has nothing to go back to for a design started from nothing', async () => {
    const { service, live } = setup();
    live({ originVersionId: null, sourceTemplateId: null });
    await expect(
      service.createDraft(EVENT, { from: 'origin' }, OWNER),
    ).rejects.toThrow(NotFoundException);
  });

  it('works for an event without a template', async () => {
    for (const [body, statuses] of [
      [blank(), ['1:DRAFT']],
      [change(), ['1:ARCHIVED', '2:DRAFT']],
    ] as const) {
      const { service, state } = withTemplateFiles();
      Object.assign(state.events[0], {
        templateId: null,
        templateVersionId: null,
      });
      await service.createDraft(EVENT, body, OWNER);
      expect(state.versions.map((v) => `${v.versionNo}:${v.status}`)).toEqual(
        statuses,
      );
    }
  });

  it('keeps what guests of an older event see by copying it first', async () => {
    const { service, state, locks } = withTemplateFiles();
    await service.createDraft(EVENT, change(), OWNER);
    expect(
      state.versions.map((v) => [v.versionNo, v.status, v.sourceTemplateId]),
    ).toEqual([
      [1, 'PUBLISHED', TEMPLATE],
      [2, 'ARCHIVED', OTHER_TEMPLATE],
      [3, 'DRAFT', OTHER_TEMPLATE],
    ]);
    expect(state.versions[0].config).toMatchObject({ from: 'pinned' });
    expect(locks.slice(0, 3)).toEqual([
      `template:${TEMPLATE}`,
      `template:${OTHER_TEMPLATE}`,
      'event',
    ]);
  });

  it('offers only studio templates that are available', async () => {
    const { service, live, state } = withTemplateFiles();
    live();
    for (const wrong of [
      { renderer: 'CODED' },
      { status: 'HIDDEN' },
      { id: 'gone' },
    ]) {
      const template = state.templates[1];
      const before = { ...template };
      Object.assign(template, wrong);
      await expect(service.createDraft(EVENT, change(), OWNER)).rejects.toThrow(
        'Template ini tidak tersedia.',
      );
      Object.assign(template, before);
    }
    expect(state.versions).toHaveLength(1);
    expect(state.assets).toHaveLength(0);
  });

  it('is refused for a coded template, an archived event and a stranger', async () => {
    const { service, live, state } = withTemplateFiles();
    live();
    for (const body of [change(), blank()]) {
      await expect(service.createDraft(EVENT, body, STRANGER)).rejects.toThrow(
        NotFoundException,
      );
      state.templates[0].renderer = 'CODED';
      await expect(service.createDraft(EVENT, body, OWNER)).rejects.toThrow(
        ConflictException,
      );
      state.templates[0].renderer = 'GENERIC';
      state.events[0].status = 'ARCHIVED';
      await expect(service.createDraft(EVENT, body, OWNER)).rejects.toThrow(
        ConflictException,
      );
      state.events[0].status = 'PUBLISHED';
    }
    expect(state.versions).toHaveLength(1);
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
