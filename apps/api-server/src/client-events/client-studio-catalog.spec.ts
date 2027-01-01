import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EventsService } from '../events/events.service';
import { maxAssetOrder } from '../templates/template-package';
import { TemplatesService } from '../templates/templates.service';
import { ClientEventEditorService } from './client-event-editor.service';

type Data = Record<string, unknown>;

const STUDIO_ID = '33333333-3333-4333-8333-333333333333';
const STUDIO_ID_2 = '44444444-4444-4444-8444-444444444444';
const DRAFT_ID = '55555555-5555-4555-8555-555555555555';

const sampleBlocksConfig = {
  version: 1,
  layoutMode: 'blocks',
  renderRevision: 2,
  theme: {
    primaryColor: '#1d3e33',
    secondaryColor: '#c59a58',
    backgroundColor: '#f8f4ee',
    textColor: '#211c18',
  },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
  sections: [],
  blocks: [
    {
      id: 'blk_cover',
      kind: 'cover',
      label: 'Sampul',
      height: { mode: 'screen' },
      elements: [
        {
          id: 'el_1',
          kind: 'text',
          placement: 'flow',
          text: 'Undangan Spesial Admin',
        },
      ],
    },
  ],
};

describe('client choosing admin-created Studio templates', () => {
  describe('EventsService.createClientInvitation with templateId', () => {
    const prisma = {
      template: { findFirst: jest.fn(), findUnique: jest.fn() },
      templateVersion: { findFirst: jest.fn(), findMany: jest.fn() },
      user: { findFirst: jest.fn() },
      event: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
      order: { create: jest.fn() },
      media: { create: jest.fn() },
      eventDesignVersion: { findFirst: jest.fn(), create: jest.fn() },
      eventDesignAsset: { createMany: jest.fn() },
      $queryRaw: jest.fn(),
      $transaction: jest.fn(),
    };
    const storage = { generateKey: jest.fn(), writeFile: jest.fn() };
    const service = new EventsService(prisma as never, storage as never);

    beforeEach(() => {
      jest.resetAllMocks();
      prisma.templateVersion.findFirst.mockResolvedValue({ id: 'tv-1' });
      prisma.templateVersion.findMany.mockResolvedValue([
        { id: 'tv-1', config: sampleBlocksConfig },
      ]);
      prisma.user.findFirst.mockResolvedValue({ id: 'admin-1' });
      prisma.event.create.mockImplementation(({ data }: { data: Data }) =>
        Promise.resolve({ id: 'ev-new', slug: data.slug, title: data.title }),
      );
      prisma.eventDesignVersion.findFirst.mockResolvedValue(null);
      prisma.eventDesignVersion.create.mockResolvedValue({ id: 'edv-1' });
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
        run(prisma),
      );
    });

    it('creates an event and copies the published Studio template design to it', async () => {
      prisma.template.findFirst.mockResolvedValue({
        id: STUDIO_ID,
        name: 'Karya Senja',
        themeCode: 'custom-senja',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
      });
      prisma.template.findUnique.mockResolvedValue({
        renderer: 'GENERIC',
        config: sampleBlocksConfig,
      });

      const answer = await service.createClientInvitation(
        {
          templateId: STUDIO_ID,
          partnerOneName: 'Rina',
          partnerTwoName: 'Budi',
          eventDate: '2027-06-15',
        },
        'client-1',
      );

      expect(prisma.template.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: STUDIO_ID, renderer: 'GENERIC', status: 'AVAILABLE' },
        }),
      );
      expect(prisma.eventDesignVersion.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventId: 'ev-new',
            sourceTemplateId: STUDIO_ID,
            status: 'PUBLISHED',
          }) as unknown,
        }),
      );
      expect(answer).toMatchObject({ id: 'ev-new' });
    });

    it('rejects DRAFT, ARCHIVED, or non-GENERIC templateId', async () => {
      prisma.template.findFirst.mockResolvedValue(null);
      await expect(
        service.createClientInvitation(
          {
            templateId: DRAFT_ID,
            partnerOneName: 'Rina',
            partnerTwoName: 'Budi',
            eventDate: '2027-06-15',
          },
          'client-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.event.create).not.toHaveBeenCalled();
    });
  });

  describe('EventsService.resolveOwnerPreview with tryTemplateId', () => {
    const baseEvent = {
      id: 'ev-1',
      title: 'Pernikahan Rina & Budi',
      description: '[PENGAJUAN KLIEN]',
      eventDate: new Date(Date.now() + 1e9),
      activeUntil: null,
      locationDetails: 'Jakarta',
      content: {
        partnerOneName: 'Rina',
        partnerTwoName: 'Budi',
        timeZone: 'Asia/Jakarta',
      },
      status: 'DRAFT',
      slug: 'rina-budi',
      templateVersionId: null,
      templateVersion: null,
      template: { themeCode: 'AETHERIA', renderer: 'AETHERIA', config: null },
      order: null,
    };
    const prisma = {
      event: { findFirst: jest.fn() },
      template: { findFirst: jest.fn() },
      media: { findMany: jest.fn().mockResolvedValue([]) },
      wish: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new EventsService(prisma as never, {} as never);

    beforeEach(() => {
      jest.resetAllMocks();
      prisma.event.findFirst.mockResolvedValue(baseEvent);
      prisma.media.findMany.mockResolvedValue([]);
      prisma.wish.count.mockResolvedValue(0);
      prisma.wish.findMany.mockResolvedValue([]);
    });

    it('previews an AVAILABLE GENERIC Studio template without writing to the database', async () => {
      prisma.template.findFirst.mockResolvedValue({
        id: STUDIO_ID,
        themeCode: 'custom-senja',
        config: sampleBlocksConfig,
        versions: [{ config: sampleBlocksConfig }],
        assets: [
          {
            id: 'asset-thumb',
            slot: 'thumbnail',
            mimeType: 'image/webp',
            order: 0,
          },
          { id: 'asset-img', slot: 'image', mimeType: 'image/webp', order: 0 },
        ],
      });

      const preview = await service.resolveOwnerPreview(
        'ev-1',
        'client-1',
        STUDIO_ID,
      );

      expect(prisma.template.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: STUDIO_ID, renderer: 'GENERIC', status: 'AVAILABLE' },
        }),
      );
      expect(preview.template).toEqual({
        themeCode: 'custom-senja',
        config: sampleBlocksConfig,
        assets: [
          {
            slot: 'image',
            mimeType: 'image/webp',
            order: 0,
            src: '/templates/assets/asset-img/file',
          },
        ],
      });
    });

    it('returns 404 when tryTemplateId is missing or DRAFT', async () => {
      prisma.template.findFirst.mockResolvedValue(null);
      await expect(
        service.resolveOwnerPreview('ev-1', 'client-1', DRAFT_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns 404 when event belongs to another client', async () => {
      prisma.event.findFirst.mockResolvedValue(null);
      await expect(
        service.resolveOwnerPreview('ev-1', 'client-2', STUDIO_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('ClientEventEditorService switching to a Studio template', () => {
    let row: Data;
    const eventUpdate = jest.fn();
    const versionCreate = jest.fn();
    const versionDeleteMany = jest.fn();
    const assetDeleteMany = jest.fn();
    const assetCreateMany = jest.fn();
    const record = jest.fn();
    const deleteFile = jest.fn();
    const templates: Record<string, Data> = {
      t_coded: {
        id: 't_coded',
        name: 'Sekar Kedaton',
        themeCode: 'SEKAR_KEDATON',
        renderer: 'SEKAR_KEDATON',
        status: 'AVAILABLE',
      },
      [STUDIO_ID]: {
        id: STUDIO_ID,
        name: 'Karya Senja',
        themeCode: 'custom-senja',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
        config: sampleBlocksConfig,
      },
      [STUDIO_ID_2]: {
        id: STUDIO_ID_2,
        name: 'Karya Pagi',
        themeCode: 'custom-pagi',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
        config: sampleBlocksConfig,
      },
    };
    const queryRaw = jest.fn();
    const transaction = jest.fn();
    const templateFindUnique = jest.fn();
    const templateFindFirst = jest.fn();
    const templateVersionFindMany = jest.fn();
    const mediaFindMany = jest.fn();
    const eventDesignVersionFindFirst = jest.fn();
    const eventDesignAssetFindMany = jest.fn();
    const eventDesignAssetCount = jest.fn();
    const templateAssetFindMany = jest.fn();
    const templateAssetCount = jest.fn();
    const db = {
      $queryRaw: queryRaw,
      $transaction: transaction,
      event: { update: eventUpdate },
      template: {
        findUnique: templateFindUnique,
        findFirst: templateFindFirst,
      },
      templateVersion: {
        findMany: templateVersionFindMany,
      },
      media: { findMany: mediaFindMany },
      eventDesignVersion: {
        findFirst: eventDesignVersionFindFirst,
        deleteMany: versionDeleteMany,
        create: versionCreate,
      },
      eventDesignAsset: {
        deleteMany: assetDeleteMany,
        createMany: assetCreateMany,
        findMany: eventDesignAssetFindMany,
        count: eventDesignAssetCount,
      },
      templateAsset: {
        findMany: templateAssetFindMany,
        count: templateAssetCount,
      },
    };
    const latestPublishedVersionId = jest.fn();
    const service = new ClientEventEditorService(
      db as never,
      { record } as never,
      { latestPublishedVersionId } as never,
      { deleteFile } as never,
    );

    beforeEach(() => {
      jest.resetAllMocks();
      queryRaw.mockImplementation((sql: TemplateStringsArray) => {
        const text = sql.join('?').replace(/\s+/g, ' ').trim();
        if (text.includes('FROM events')) return Promise.resolve([row]);
        if (text.includes('FROM orders')) return Promise.resolve([]);
        if (text.includes('FROM event_design_assets'))
          return Promise.resolve([{ storage_key: 'design/old.png' }]);
        return Promise.resolve([]);
      });
      transaction.mockImplementation((run: (tx: unknown) => unknown) =>
        run(db),
      );
      templateFindUnique.mockImplementation(
        ({ where }: { where: { id: string } }) =>
          Promise.resolve(templates[where.id] ?? null),
      );
      templateFindFirst.mockImplementation(({ where }: { where: Data }) =>
        Promise.resolve(
          Object.values(templates).find(
            (t) =>
              (where.id ? t.id === where.id : true) &&
              (where.themeCode ? t.themeCode === where.themeCode : true) &&
              (where.renderer ? t.renderer === where.renderer : true) &&
              t.status === where.status,
          ) ?? null,
        ),
      );
      templateVersionFindMany.mockResolvedValue([
        { id: 'tv-1', config: sampleBlocksConfig },
      ]);
      mediaFindMany.mockResolvedValue([]);
      eventDesignVersionFindFirst.mockResolvedValue(null);
      eventDesignAssetFindMany.mockResolvedValue([]);
      eventDesignAssetCount.mockResolvedValue(0);
      templateAssetFindMany.mockResolvedValue([]);
      templateAssetCount.mockResolvedValue(0);
      latestPublishedVersionId.mockResolvedValue('tv-1');
      row = {
        id: 'ev-1',
        title: 'Pernikahan Rina & Budi',
        status: 'DRAFT',
        description: '[PENGAJUAN KLIEN]',
        template_id: 't_coded',
        event_date: new Date('2027-06-15T00:00:00Z'),
        active_until: null,
        content: { partnerOneName: 'Rina', partnerTwoName: 'Budi' },
      };
    });

    it('switches from a coded template to an AVAILABLE Studio template and copies its design', async () => {
      const plan = await service.previewTemplateChange(
        { id: 'client-1', name: 'Rina' },
        'ev-1',
        { templateId: STUDIO_ID },
      );
      expect(plan.removesDesign).toBe(false);

      await service.changeTemplate({ id: 'client-1', name: 'Rina' }, 'ev-1', {
        templateId: STUDIO_ID,
      });
      expect(eventUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            templateId: STUDIO_ID,
            templateVersionId: 'tv-1',
          }) as unknown,
        }),
      );
      expect(versionCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventId: 'ev-1',
            sourceTemplateId: STUDIO_ID,
            status: 'PUBLISHED',
          }) as unknown,
        }),
      );
    });

    it('replaces an existing Studio design when switching to another Studio template', async () => {
      row.template_id = STUDIO_ID;
      const plan = await service.previewTemplateChange(
        { id: 'client-1', name: 'Rina' },
        'ev-1',
        { templateId: STUDIO_ID_2 },
      );
      expect(plan.removesDesign).toBe(true);

      await service.changeTemplate({ id: 'client-1', name: 'Rina' }, 'ev-1', {
        templateId: STUDIO_ID_2,
      });
      expect(versionDeleteMany).toHaveBeenCalledWith({
        where: { eventId: 'ev-1' },
      });
      expect(assetDeleteMany).toHaveBeenCalledWith({
        where: { eventId: 'ev-1' },
      });
      expect(versionCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventId: 'ev-1',
            sourceTemplateId: STUDIO_ID_2,
          }) as unknown,
        }),
      );
    });

    it('rejects switching to a DRAFT or missing Studio templateId', async () => {
      await expect(
        service.changeTemplate({ id: 'client-1', name: 'Rina' }, 'ev-1', {
          templateId: DRAFT_ID,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(eventUpdate).not.toHaveBeenCalled();
    });
  });

  describe('TemplatesService.getPublicPackages 2-phone auto & manual', () => {
    it('allows thumbnail orders 0 and 1 (maxAssetOrder === 1)', () => {
      expect(maxAssetOrder('thumbnail')).toBe(1);
    });

    it('prioritizes manual thumbnail slots (0 and 1) over regular images/backgrounds', async () => {
      const findMany = jest.fn().mockResolvedValue([
        {
          id: STUDIO_ID,
          name: 'Karya Manual',
          themeCode: 'custom-manual',
          previewImageUrl: '/api/v1/templates/assets/old-cover/file',
          assets: [
            { id: 'img-1', slot: 'image', order: 0 },
            { id: 'img-2', slot: 'image', order: 1 },
            { id: 'thumb-0', slot: 'thumbnail', order: 0 },
            { id: 'thumb-1', slot: 'thumbnail', order: 1 },
          ],
        },
      ]);
      const service = new TemplatesService(
        { template: { findMany } } as never,
        {} as never,
      );
      expect(await service.getPublicPackages()).toEqual([
        {
          id: STUDIO_ID,
          name: 'Karya Manual',
          themeCode: 'custom-manual',
          previewImageUrl: '/templates/assets/thumb-0/file',
          innerPreviewImageUrl: '/templates/assets/thumb-1/file',
          category: null,
          tagline: null,
        },
      ]);
    });

    it('auto-picks HP 1 and HP 2 from background/image and normalizes legacy /api/v1 URLs', async () => {
      const findMany = jest.fn().mockResolvedValue([
        {
          id: STUDIO_ID,
          name: 'Karya Otomatis',
          themeCode: 'custom-auto',
          previewImageUrl: null,
          assets: [
            { id: 'bg-0', slot: 'background', order: 0 },
            { id: 'img-0', slot: 'image', order: 0 },
          ],
        },
        {
          id: STUDIO_ID_2,
          name: 'Karya Legacy URL',
          themeCode: 'custom-legacy',
          previewImageUrl: '/api/v1/templates/assets/leg-0/file',
          assets: [{ id: 'leg-1', slot: 'image', order: 0 }],
        },
      ]);
      const service = new TemplatesService(
        { template: { findMany } } as never,
        {} as never,
      );
      expect(await service.getPublicPackages()).toEqual([
        {
          id: STUDIO_ID,
          name: 'Karya Otomatis',
          themeCode: 'custom-auto',
          previewImageUrl: '/templates/assets/bg-0/file',
          innerPreviewImageUrl: '/templates/assets/img-0/file',
          category: null,
          tagline: null,
        },
        {
          id: STUDIO_ID_2,
          name: 'Karya Legacy URL',
          themeCode: 'custom-legacy',
          previewImageUrl: '/templates/assets/leg-0/file',
          innerPreviewImageUrl: '/templates/assets/leg-1/file',
          category: null,
          tagline: null,
        },
      ]);
    });

    it('picks the first image (then background) distinct from previewImageUrl, or null', async () => {
      const findMany = jest.fn().mockResolvedValue([
        {
          id: STUDIO_ID,
          name: 'Karya Senja',
          themeCode: 'custom-senja',
          previewImageUrl: '/templates/assets/a-cover/file',
          assets: [
            { id: 'a-cover', slot: 'image', order: 0 },
            { id: 'a-bg', slot: 'background', order: 0 },
            { id: 'a-img2', slot: 'image', order: 1 },
          ],
        },
        {
          id: STUDIO_ID_2,
          name: 'Karya Polos',
          themeCode: 'custom-polos',
          previewImageUrl: '/templates/assets/only-one/file',
          assets: [{ id: 'only-one', slot: 'image', order: 0 }],
        },
      ]);
      const service = new TemplatesService(
        { template: { findMany } } as never,
        {} as never,
      );

      const packages = await service.getPublicPackages();
      expect(packages).toEqual([
        {
          id: STUDIO_ID,
          name: 'Karya Senja',
          themeCode: 'custom-senja',
          previewImageUrl: '/templates/assets/a-cover/file',
          innerPreviewImageUrl: '/templates/assets/a-img2/file',
          category: null,
          tagline: null,
        },
        {
          id: STUDIO_ID_2,
          name: 'Karya Polos',
          themeCode: 'custom-polos',
          previewImageUrl: '/templates/assets/only-one/file',
          innerPreviewImageUrl: null,
          category: null,
          tagline: null,
        },
      ]);
    });
  });
});
