/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { NotFoundException } from '@nestjs/common';
import { Role } from 'database';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import {
  EVENT,
  makeDesignDb,
  OTHER_TEMPLATE,
  OWNER,
  STRANGER,
  SUPER,
  TEMPLATE,
  uuid,
} from './design-db.fake-spec';
import { sameDesign } from './design-view';
import { EventDesignsController } from './event-designs.controller';
import { EventDesignsService } from './event-designs.service';

function setup() {
  const db = makeDesignDb();
  const service = new EventDesignsService(db.prisma, db.storage);
  return { ...db, service };
}

describe('reading an event design', () => {
  it('is for the owner and super admins only', async () => {
    const { service, addVersion } = setup();
    addVersion(1, 'PUBLISHED');
    await expect(service.getDesign(EVENT, STRANGER)).rejects.toThrow(
      new NotFoundException('Event not found'),
    );
    await expect(service.listVersions(EVENT, STRANGER)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.openAsset(EVENT, uuid(1), STRANGER)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.getDesign(EVENT, OWNER)).resolves.toBeDefined();
    await expect(service.getDesign(EVENT, SUPER)).resolves.toBeDefined();
  });

  it('is refused to staff and template editors on every route', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, EventDesignsController);
    expect(roles).toEqual([Role.SUPER_ADMIN, Role.ADMIN]);
  });

  it('shows origin, live version and draft', async () => {
    const { service, addVersion, addAsset } = setup();
    addAsset(1);
    addVersion(3, 'PUBLISHED', {
      assets: [{ slot: 'image', order: 0, assetId: uuid(1) }],
    });
    addVersion(4, 'DRAFT', { config: { version: 1, changed: true } });
    const view = await service.getDesign(EVENT, OWNER);
    expect(view).toMatchObject({
      eventStatus: 'PUBLISHED',
      lock: null,
      origin: { templateName: 'Senja Danau' },
      published: {
        versionNo: 3,
        assets: [
          { id: uuid(1), slot: 'image', order: 0, mimeType: 'image/png' },
        ],
      },
      draft: { versionNo: 4, changed: true },
      legacy: null,
    });
  });

  it('says why a design cannot be edited', async () => {
    const { service, state } = setup();
    state.templates[0].renderer = 'CODED';
    expect((await service.getDesign(EVENT, OWNER)).lock).toBe('CODED_TEMPLATE');
    state.events[0].status = 'ARCHIVED';
    expect((await service.getDesign(EVENT, OWNER)).lock).toBe('ARCHIVED');
    state.events[0].status = 'DRAFT';
    state.events[0].templateId = null;
    // Can start from nothing or pick a studio template.
    expect((await service.getDesign(EVENT, OWNER)).lock).toBeNull();
  });

  it('keeps an archived event readable', async () => {
    const { service, state, addVersion } = setup();
    addVersion(1, 'PUBLISHED');
    state.events[0].status = 'ARCHIVED';
    expect((await service.getDesign(EVENT, OWNER)).published?.versionNo).toBe(
      1,
    );
  });

  it('shows the pinned template design of an older event without writing', async () => {
    const { service, state } = setup();
    state.templateAssets.push(
      {
        id: 'ta1',
        templateId: state.templates[0].id,
        slot: 'image',
        order: 0,
        mimeType: 'image/png',
      },
      {
        id: 'ta2',
        templateId: state.templates[0].id,
        slot: 'thumbnail',
        order: 0,
        mimeType: 'image/png',
      },
    );
    const view = await service.getDesign(EVENT, OWNER);
    expect(view.published).toBeNull();
    expect(view.legacy).toMatchObject({ config: { from: 'pinned' } });
    expect(view.legacy?.assets.map((a) => a.id)).toEqual(['ta1']);
    expect(state.versions).toHaveLength(0);
  });

  it('names where the live design and the draft come from', async () => {
    const { service, state, addVersion } = setup();
    const from = (sourceTemplateId: string | null) => ({ sourceTemplateId });
    const kinds = async () => {
      const { origin, draft } = await service.getDesign(EVENT, OWNER);
      return [origin, draft?.source];
    };
    const senja = {
      kind: 'template',
      templateId: TEMPLATE,
      templateName: 'Senja Danau',
    };
    const blank = { kind: 'blank', templateId: null, templateName: null };
    expect(await kinds()).toEqual([senja, undefined]);

    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', from(OTHER_TEMPLATE));
    expect(await kinds()).toEqual([
      senja,
      {
        kind: 'template',
        templateId: OTHER_TEMPLATE,
        templateName: 'Kebun Pagi',
      },
    ]);

    state.templates.pop();
    Object.assign(state.versions[0], from(null));
    state.events[0].templateId = null;
    expect(await kinds()).toEqual([
      blank,
      { kind: 'template', templateId: OTHER_TEMPLATE, templateName: null },
    ]);

    state.versions = [];
    expect(await kinds()).toEqual([{ ...blank, kind: 'none' }, undefined]);
  });

  it('sends the first copy to compare with: of the draft, else of the live version', async () => {
    const { service, addVersion, addAsset, state } = setup();
    addAsset(1);
    const assets = [{ slot: 'image', order: 0, assetId: uuid(1) }];
    addVersion(1, 'ARCHIVED', { assets });
    addVersion(2, 'ARCHIVED', { publishedAt: null, originVersionId: 'v2' });
    addVersion(3, 'PUBLISHED');
    const live = await service.getDesign(EVENT, OWNER);
    expect(live.originDesign).toEqual({
      config: { version: 1, no: 1 },
      assets: [{ id: uuid(1), slot: 'image', order: 0, mimeType: 'image/png' }],
    });

    addVersion(4, 'DRAFT', { originVersionId: 'v2' });
    const draft = await service.getDesign(EVENT, OWNER);
    expect(draft.originDesign?.config).toEqual({ version: 1, no: 2 });

    state.versions[3].originVersionId = null;
    expect((await service.getDesign(EVENT, OWNER)).originDesign).toBeNull();
  });

  it('gives the content fields of the design the event uses', async () => {
    const { service, state, addVersion } = setup();
    await expect(service.getDefinition(EVENT, STRANGER)).rejects.toThrow(
      NotFoundException,
    );
    const studio = await service.getDefinition(EVENT, OWNER);
    expect(studio).toMatchObject({ templateId: TEMPLATE });
    expect(studio.contentFields.map((f) => f.key)).toContain('partnerOneName');

    state.events[0].templateId = null;
    await expect(service.getDefinition(EVENT, OWNER)).rejects.toThrow(
      NotFoundException,
    );
    addVersion(1, 'DRAFT');
    expect(await service.getDefinition(EVENT, OWNER)).toEqual({
      ...studio,
      templateId: null,
    });
  });

  it('compares designs by content, not by key or list order', () => {
    const a = {
      config: { a: 1, b: { c: [1, 2], d: 2 } },
      assets: [
        { slot: 'image', order: 0, assetId: 'x' },
        { slot: 'image', order: 1, assetId: 'y' },
      ],
    };
    const b = {
      config: { b: { d: 2, c: [1, 2] }, a: 1 },
      assets: [...a.assets].reverse(),
    };
    expect(sameDesign(a, b)).toBe(true);
    expect(
      sameDesign(a, {
        ...b,
        assets: [a.assets[0], { slot: 'image', order: 1, assetId: 'z' }],
      }),
    ).toBe(false);
    expect(
      sameDesign(a, { ...b, config: { a: 1, b: { c: [2, 1], d: 2 } } }),
    ).toBe(false);
  });

  it('lists only versions that were live, newest first', async () => {
    const { service, addVersion } = setup();
    addVersion(1, 'ARCHIVED');
    addVersion(2, 'ARCHIVED', { publishedAt: null });
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT');
    const list = await service.listVersions(EVENT, OWNER);
    expect(list.map((v) => v.versionNo)).toEqual([3, 1]);
  });

  it("opens a draft file for the owner, never another event's file", async () => {
    const { service, addAsset } = setup();
    addAsset(1);
    addAsset(2, 'image', { eventId: 'someone-else' });
    await expect(
      service.openAsset(EVENT, uuid(1), OWNER),
    ).resolves.toMatchObject({ storageKey: 'media/1', size: 100 });
    await expect(service.openAsset(EVENT, uuid(2), OWNER)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('does not rate limit files: one design can hold dozens', () => {
    const handler = Object.getOwnPropertyDescriptor(
      EventDesignsController.prototype,
      'getAssetFile',
    )!.value as object;
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', handler)).toBe(true);
  });

  it('sends files with a private cache and honours Range', async () => {
    const { service, addAsset } = setup();
    addAsset(1);
    const headers: Record<string, string> = {};
    const response: any = {
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
      status: jest.fn(),
      type: jest.fn(),
      end: jest.fn(),
      req: { method: 'HEAD' },
    };
    const controller = new EventDesignsController(
      service,
      {} as never,
      {} as never,
      {} as never,
    );
    await controller.getAssetFile(EVENT, uuid(1), OWNER, 'bytes=0-9', response);
    expect(headers['cache-control']).toMatch(/^private/);
    expect(headers['content-range']).toBe('bytes 0-9/100');
    expect(response.status).toHaveBeenCalledWith(206);
  });
});
