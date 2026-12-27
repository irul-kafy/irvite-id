/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument */
import { Prisma } from 'database';
import { resolvePublicTemplate } from './active-design';

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';

const makeEvent = (renderer: string, pinned = true) => ({
  id: 'event-1',
  templateVersionId: pinned ? 'v1' : null,
  templateVersion: pinned ? { config: { version: 1, from: 'v1' } } : null,
  template: {
    themeCode: 'SENJA_DANAU',
    renderer,
    config: { version: 1, from: 'template' },
    assets: [
      { id: 'tpl-asset', slot: 'image', mimeType: 'image/png', order: 0 },
    ],
  },
});

const LEGACY = {
  themeCode: 'SENJA_DANAU',
  config: { version: 1, from: 'v1' },
  assets: [
    {
      slot: 'image',
      mimeType: 'image/png',
      order: 0,
      src: '/templates/assets/tpl-asset/file',
    },
  ],
};

const makePrisma = (design: unknown): any => ({
  eventDesignVersion: { findFirst: jest.fn().mockResolvedValue(design) },
});
const logger = { warn: jest.fn() };

describe('resolvePublicTemplate', () => {
  beforeEach(() => logger.warn.mockClear());

  it('uses the config and files of the event design', async () => {
    const prisma = makePrisma({
      config: { version: 1, from: 'design' },
      assets: [
        { slot: 'music', order: 0, assetId: A2 },
        { slot: 'image', order: 1, assetId: A1 },
        { slot: 'image', order: 0, assetId: A2 },
        { slot: 'image', order: 2, assetId: 'hilang' },
      ],
      event: {
        designAssets: [
          { id: A1, mimeType: 'image/png' },
          { id: A2, mimeType: 'audio/mpeg' },
        ],
      },
    });
    const result = await resolvePublicTemplate(
      prisma,
      logger,
      makeEvent('GENERIC'),
    );
    expect(result?.config).toEqual({ version: 1, from: 'design' });
    expect(result?.themeCode).toBe('SENJA_DANAU');
    expect(result?.assets?.map((a) => [a.slot, a.order, a.src])).toEqual([
      ['image', 0, `/events/public/design-assets/${A2}/file`],
      ['image', 1, `/events/public/design-assets/${A1}/file`],
      ['music', 0, `/events/public/design-assets/${A2}/file`],
    ]);
    const query = prisma.eventDesignVersion.findFirst.mock.calls[0][0];
    expect(query.where).toEqual({ eventId: 'event-1', status: 'PUBLISHED' });
    expect(query.orderBy).toEqual({ versionNo: 'desc' });
  });

  it('answers as before for a studio event without a design', async () => {
    await expect(
      resolvePublicTemplate(makePrisma(null), logger, makeEvent('GENERIC')),
    ).resolves.toEqual(LEGACY);
    const unpinned = await resolvePublicTemplate(
      makePrisma(null),
      logger,
      makeEvent('GENERIC', false),
    );
    expect(unpinned?.config).toEqual({ version: 1, from: 'template' });
  });

  it('never looks for a design of a coded template', async () => {
    const prisma = makePrisma(null);
    await expect(
      resolvePublicTemplate(prisma, logger, makeEvent('CODED')),
    ).resolves.toEqual(LEGACY);
    expect(prisma.eventDesignVersion.findFirst).not.toHaveBeenCalled();
  });

  it('answers as before while the design tables do not exist yet', async () => {
    const prisma = makePrisma(null);
    prisma.eventDesignVersion.findFirst.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('no table', {
        code: 'P2021',
        clientVersion: 'test',
      }),
    );
    await expect(
      resolvePublicTemplate(prisma, logger, makeEvent('GENERIC')),
    ).resolves.toEqual(LEGACY);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('does not hide other database errors', async () => {
    const prisma = makePrisma(null);
    prisma.eventDesignVersion.findFirst.mockRejectedValue(new Error('down'));
    await expect(
      resolvePublicTemplate(prisma, logger, makeEvent('GENERIC')),
    ).rejects.toThrow('down');
  });

  it('shows the own design of an event without a template', async () => {
    const event = { id: 'event-1', template: null };
    const prisma = makePrisma({
      config: { version: 1, from: 'design' },
      assets: [{ slot: 'image', order: 0, assetId: A1 }],
      event: { designAssets: [{ id: A1, mimeType: 'image/png' }] },
    });
    await expect(resolvePublicTemplate(prisma, logger, event)).resolves.toEqual(
      {
        themeCode: 'GENERIC',
        config: { version: 1, from: 'design' },
        assets: [
          {
            slot: 'image',
            mimeType: 'image/png',
            order: 0,
            src: `/events/public/design-assets/${A1}/file`,
          },
        ],
      },
    );
  });

  it('leaves out empty assets and handles an event without a template', async () => {
    const event = makeEvent('CODED');
    event.template.assets = [];
    const result = await resolvePublicTemplate(makePrisma(null), logger, event);
    expect(result).not.toHaveProperty('assets');
    await expect(
      resolvePublicTemplate(makePrisma(null), logger, {
        id: 'event-1',
        template: null,
      }),
    ).resolves.toBeNull();
  });

  it('falls back to DRAFT with private client asset URLs only when includeDraft is true', async () => {
    const draftDesign = {
      config: { version: 1, from: 'draft' },
      assets: [{ slot: 'image', order: 0, assetId: A1 }],
      event: { designAssets: [{ id: A1, mimeType: 'image/webp' }] },
    };
    const prismaDraftOnly: any = {
      eventDesignVersion: {
        findFirst: jest.fn(({ where }) =>
          Promise.resolve(where.status === 'DRAFT' ? draftDesign : null),
        ),
      },
    };
    const event = { id: 'event-1', template: null };

    // Public guest path ignores drafts.
    await expect(
      resolvePublicTemplate(prismaDraftOnly, logger, event),
    ).resolves.toBeNull();

    // Owner preview falls back to draft and uses private owner asset route.
    await expect(
      resolvePublicTemplate(prismaDraftOnly, logger, event, {
        includeDraft: true,
      }),
    ).resolves.toEqual({
      themeCode: 'GENERIC',
      config: { version: 1, from: 'draft' },
      assets: [
        {
          slot: 'image',
          mimeType: 'image/webp',
          order: 0,
          src: `/client/events/event-1/design/assets/${A1}/file`,
        },
      ],
    });

    // When PUBLISHED exists, PUBLISHED always wins even if includeDraft is true.
    const publishedDesign = {
      config: { version: 1, from: 'published' },
      assets: [{ slot: 'image', order: 0, assetId: A2 }],
      event: { designAssets: [{ id: A2, mimeType: 'image/png' }] },
    };
    const prismaBoth: any = {
      eventDesignVersion: {
        findFirst: jest.fn(({ where }) =>
          Promise.resolve(
            where.status === 'PUBLISHED' ? publishedDesign : draftDesign,
          ),
        ),
      },
    };
    await expect(
      resolvePublicTemplate(prismaBoth, logger, event, { includeDraft: true }),
    ).resolves.toEqual({
      themeCode: 'GENERIC',
      config: { version: 1, from: 'published' },
      assets: [
        {
          slot: 'image',
          mimeType: 'image/png',
          order: 0,
          src: `/events/public/design-assets/${A2}/file`,
        },
      ],
    });
  });
});
