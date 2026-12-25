/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/unbound-method, @typescript-eslint/require-await */
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { TemplateStudioV2Guard } from '../templates/guards/template-studio-v2.guard';
import {
  ago,
  EVENT,
  makeDesignDb,
  OTHER_TEMPLATE,
  OWNER,
  STRANGER,
  TEMPLATE,
  uuid,
  VALID_CONFIG,
} from './design-db.fake-spec';
import { EventDesignDraftsService } from './event-design-drafts.service';
import { EventDesignPublishService } from './event-design-publish.service';
import { PublicDesignAssetsService } from './public-design-assets.service';
import { EventDesignsController } from './event-designs.controller';

function setup() {
  const db = makeDesignDb();
  const service = new EventDesignPublishService(
    db.prisma,
    db.storage,
    db.activityLogs as never,
  );
  const publish = (
    expectedUpdatedAt = db.state.versions
      .find((v) => v.status === 'DRAFT')
      ?.updatedAt.toISOString() ?? new Date().toISOString(),
    user = OWNER,
  ) => service.publish(EVENT, { expectedUpdatedAt }, user);
  const statuses = () =>
    db.state.versions.map((v) => `${v.versionNo}:${v.status}`);
  return { ...db, service, publish, statuses };
}

describe('publishing an event design', () => {
  it('swaps draft and live version, by the owner', async () => {
    const { publish, addVersion, statuses, state, activityLogs } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    const view = await publish();
    expect(statuses()).toEqual(['3:ARCHIVED', '4:PUBLISHED']);
    expect(view).toMatchObject({
      versionNo: 4,
      eventStatus: 'PUBLISHED',
      publishedAt: expect.any(String),
    });
    expect(state.versions[0].publishedAt).not.toBeNull();
    expect(activityLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EVENT_DESIGN_PUBLISH',
        entityType: 'event_design',
        eventId: EVENT,
        actorUserId: OWNER.id,
      }),
    );
  });

  it('changes nothing for a stale tab, a missing draft or a stranger', async () => {
    const { publish, addVersion, statuses } = setup();
    addVersion(3, 'PUBLISHED');
    await expect(publish()).rejects.toThrow(ConflictException);
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    await expect(publish(new Date(0).toISOString())).rejects.toMatchObject({
      response: { code: 'VERSION_CONFLICT' },
    });
    await expect(publish(undefined, STRANGER)).rejects.toThrow(
      NotFoundException,
    );
    expect(statuses()).toEqual(['3:PUBLISHED', '4:DRAFT']);
  });

  it('leaves the live version alone when a write fails halfway', async () => {
    const { publish, addVersion, statuses, prisma } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    prisma.eventDesignVersion.update = jest
      .fn()
      .mockRejectedValue(new Error('connection lost'));
    await expect(publish()).rejects.toThrow('connection lost');
    expect(statuses()).toEqual(['3:PUBLISHED', '4:DRAFT']);
  });

  it.each([
    [{ kind: 'photoFrame', imageAssetOrder: 2 }, /foto nomor 3/i],
    [{ kind: 'photoFrame', assetOrder: 0 }, /ornamen nomor 1/i],
    [{ kind: 'video', videoAssetOrder: 1 }, /video nomor 2/i],
  ])('names a file that is missing: %j', async (element, message) => {
    const { service, addAsset, addVersion } = setup();
    addAsset(1);
    addVersion(3, 'PUBLISHED');
    const draft = addVersion(4, 'DRAFT', {
      assets: [{ slot: 'image', order: 0, assetId: uuid(1) }],
    });
    // Only the reference check matters here, not the element's other fields.
    expect(() =>
      service.assertFilesPresent({ canvasElements: [element] }, draft.assets),
    ).toThrow(message);
    expect(() =>
      service.assertFilesPresent(
        { canvasElements: [{ kind: 'photoFrame', imageAssetOrder: 0 }] },
        draft.assets,
      ),
    ).not.toThrow();
  });

  it('refuses a stored design the validator no longer accepts', async () => {
    const { publish, addVersion, statuses } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: { version: 1 } });
    await expect(publish()).rejects.toThrow(BadRequestException);
    expect(statuses()).toEqual(['3:PUBLISHED', '4:DRAFT']);
  });

  it('keeps five versions and the first copy', async () => {
    const { publish, addVersion, statuses } = setup();
    for (const n of [1, 2, 3, 4, 5, 6]) addVersion(n, 'ARCHIVED');
    addVersion(7, 'PUBLISHED');
    addVersion(8, 'DRAFT', { config: VALID_CONFIG });
    await publish();
    expect(statuses()).toEqual([
      '1:ARCHIVED',
      '4:ARCHIVED',
      '5:ARCHIVED',
      '6:ARCHIVED',
      '7:ARCHIVED',
      '8:PUBLISHED',
    ]);
  });

  it('deletes unused files after the commit, never one a template uses', async () => {
    const { publish, addAsset, addVersion, state, storage } = setup();
    addAsset(1);
    addAsset(2);
    state.templateAssets.push({
      id: 'ta',
      templateId: TEMPLATE,
      slot: 'image',
      order: 0,
      storageKey: 'media/2',
      mimeType: 'image/png',
    });
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    await publish();
    expect(state.assets).toEqual([]);
    expect(storage.deleteFile.mock.calls).toEqual([['media/1']]);
  });

  it('still succeeds when a file cannot be deleted', async () => {
    const { publish, addAsset, addVersion, storage } = setup();
    addAsset(1);
    storage.deleteFile.mockRejectedValue(new Error('store is down'));
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    await expect(publish()).resolves.toMatchObject({ versionNo: 4 });
  });

  it('is refused for an archived event', async () => {
    const { publish, addVersion, state } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    state.events[0].status = 'ARCHIVED';
    await expect(publish()).rejects.toThrow(ConflictException);
  });

  const change = (sourceTemplateId: string | null) => ({
    config: VALID_CONFIG,
    originVersionId: null,
    sourceTemplateId,
    sourceTemplateVersionId: sourceTemplateId && 'other-2',
  });

  it('moves the event to the template the new design comes from', async () => {
    const { publish, addVersion, state, locks } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', change(OTHER_TEMPLATE));
    await publish();
    expect(state.events[0]).toMatchObject({
      templateId: OTHER_TEMPLATE,
      templateVersionId: 'other-2',
    });
    expect(locks.slice(0, 2)).toEqual([`template:${OTHER_TEMPLATE}`, 'event']);
    expect(state.events[1].templateId).toBe(TEMPLATE);
  });

  it('leaves the event without a template after a design from nothing', async () => {
    const { publish, addVersion, state } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', change(null));
    await publish();
    expect(state.events[0]).toMatchObject({
      templateId: null,
      templateVersionId: null,
    });
  });

  it('publishes a design whose template was deleted meanwhile', async () => {
    const { publish, addVersion, state, statuses } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', change(OTHER_TEMPLATE));
    state.templates.pop();
    await publish();
    expect(statuses()).toEqual(['3:ARCHIVED', '4:PUBLISHED']);
    expect(state.events[0]).toMatchObject({
      templateId: null,
      templateVersionId: null,
    });
  });

  it('does not touch the event when the template stays the same', async () => {
    const { publish, addVersion, state, locks } = setup();
    addVersion(3, 'PUBLISHED');
    addVersion(4, 'DRAFT', { config: VALID_CONFIG });
    const before = { ...state.events[0] };
    await publish();
    expect(state.events[0]).toEqual(before);
    expect(locks.some((lock) => lock.startsWith('template'))).toBe(false);
  });

  it('works for an event that never had a template', async () => {
    const { publish, addVersion, state, statuses } = setup();
    Object.assign(state.events[0], {
      templateId: null,
      templateVersionId: null,
    });
    addVersion(1, 'DRAFT', change(null));
    await publish();
    expect(statuses()).toEqual(['1:PUBLISHED']);
  });

  it('needs the studio switch', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        EventDesignsController.prototype.publish,
      ),
    ).toContain(TemplateStudioV2Guard);
  });
});

describe('files for guests', () => {
  it('opens a new file only once it is live, and keeps the previous ones', async () => {
    const { publish, prisma, storage, state, addAsset, addVersion } = setup();
    addAsset(1);
    addAsset(2);
    const uses = (n: number) => [{ slot: 'image', order: 0, assetId: uuid(n) }];
    addVersion(3, 'PUBLISHED', { assets: uses(1) });
    addVersion(4, 'DRAFT', { config: VALID_CONFIG, assets: uses(2) });
    const guests = new PublicDesignAssetsService(
      {
        eventDesignAsset: {
          findUnique: async ({ where }: { where: { id: string } }) => ({
            ...(await prisma.eventDesignAsset.findUnique({ where })),
            event: {
              status: 'PUBLISHED',
              eventDate: new Date(Date.now() + 86_400_000),
              activeUntil: null,
              designVersions: state.versions.filter((v) => v.publishedAt),
            },
          }),
        },
      } as never,
      storage,
    );
    await expect(guests.open(uuid(2))).rejects.toThrow(NotFoundException);
    await publish();
    await expect(guests.open(uuid(2))).resolves.toBeDefined();
    await expect(guests.open(uuid(1))).resolves.toBeDefined();
  });
});

describe('cleaning up when a draft starts', () => {
  it('removes files unused for a day and keeps recent ones', async () => {
    const { prisma, storage, activityLogs, addAsset, addVersion, state } =
      setup();
    addAsset(1);
    addAsset(2, 'image', { createdAt: ago(0.1) });
    addVersion(3, 'PUBLISHED');
    await new EventDesignDraftsService(
      prisma,
      storage,
      activityLogs as never,
    ).createDraft(EVENT, { from: 'current' }, OWNER);
    expect(state.assets.map((a) => a.id)).toEqual([uuid(2)]);
    expect(storage.deleteFile.mock.calls).toEqual([['media/1']]);
  });
});
