/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BlobNotFoundError } from '@vercel/blob';
import { parseStagedAssetRefs } from './staged-assets';
import { signUploadTicket } from './upload-tickets';
import { prepareStagedAssets } from './staged-asset-upload';
import { TemplatesService } from './templates.service';
import { TemplatesController } from './templates.controller';
import { UploadSizeGuard } from './guards/upload-size.guard';
import { StoredObjectNotFoundError } from '../media/media-storage.service';
import { Prisma } from '@prisma/client';

const TEST_SECRET = 'test-upload-ticket-secret-at-least-32-chars!!';
const MB = 1024 * 1024;
const MP4 = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73]);
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const TEMPLATE_ID = '11111111-2222-4333-8444-555555555555';
const OTHER_TEMPLATE_ID = '99999999-8888-4777-8666-555555555555';

function makeManifest(assets?: Record<string, unknown>) {
  return JSON.stringify({
    schemaVersion: 1,
    name: 'Staged Demo',
    themeCode: 'STAGED_DEMO_01',
    renderer: 'GENERIC',
    config: {
      version: 1,
      theme: {
        primaryColor: '#19382C',
        secondaryColor: '#C5A365',
        backgroundColor: '#F3F6F4',
        textColor: '#1E293B',
      },
      typography: {
        headingFont: 'PLAYFAIR_DISPLAY',
        bodyFont: 'INTER',
      },
      sections: [
        { id: 'hero', enabled: true, order: 0, variant: 'default' },
        { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
        { id: 'rsvp', enabled: true, order: 2, variant: 'default' },
        { id: 'closing', enabled: true, order: 3, variant: 'default' },
      ],
    },
    ...(assets ? { assets } : {}),
  });
}

function makeTicket(
  overrides: Partial<Parameters<typeof signUploadTicket>[0]>,
) {
  return signUploadTicket(
    {
      storageKey: 'media/11111111-1111-4111-8111-111111111111.mp4',
      slot: 'video',
      order: 0,
      templateId: null,
      contentType: 'video/mp4',
      exp: Date.now() + 60 * 60 * 1000,
      ...overrides,
    },
    TEST_SECRET,
  );
}

function makeHarness() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    template: {
      findUnique: jest.fn().mockResolvedValue({ renderer: 'CODED' }),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: 'new-tpl-1',
        name: 'Staged Demo',
        themeCode: 'STAGED_DEMO_01',
      }),
      update: jest.fn().mockResolvedValue({ id: TEMPLATE_ID, assets: [] }),
    },
    templateAsset: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
  };
  const prisma: any = {
    template: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue({
        id: TEMPLATE_ID,
        name: 'Existing Template',
        themeCode: 'EXISTING_TPL',
        _count: { events: 0 },
      }),
    },
    templateAsset: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    eventDesignAsset: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn().mockImplementation((cb) => cb(tx)),
  };
  let keyCounter = 0;
  const storage: any = {
    blobEnabled: true,
    generateKey: jest.fn(
      (ext: string) => `media/copied-${++keyCounter}.${ext}`,
    ),
    writeFile: jest.fn().mockResolvedValue(undefined),
    deleteFile: jest.fn().mockResolvedValue(undefined),
    getStoredSize: jest.fn().mockResolvedValue(2 * MB),
    readFirstBytes: jest.fn().mockResolvedValue(MP4),
    copyObject: jest.fn().mockResolvedValue(undefined),
  };
  const service = new TemplatesService(prisma, storage);
  return { tx, prisma, storage, service };
}

describe('staged-assets (Task 2)', () => {
  const originalSecret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET;

  beforeEach(() => {
    process.env.TEMPLATE_UPLOAD_TICKET_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
    } else {
      process.env.TEMPLATE_UPLOAD_TICKET_SECRET = originalSecret;
    }
  });

  describe('parseStagedAssetRefs', () => {
    it('accepts the cover and the inner catalog picture (thumbnail 0 and 1)', () => {
      const refs = [
        { fieldName: 'asset_0', slot: 'thumbnail', order: 0, ticket: 't0' },
        { fieldName: 'asset_1', slot: 'thumbnail', order: 1, ticket: 't1' },
      ];
      expect(parseStagedAssetRefs(JSON.stringify(refs))).toEqual(refs);
    });

    it.each([
      ['thumbnail', 2],
      ['background', 1],
      ['music', 1],
    ])('rejects %s with order %i', (slot, order) => {
      expect(() =>
        parseStagedAssetRefs(
          JSON.stringify([{ fieldName: 'asset_0', slot, order, ticket: 't' }]),
        ),
      ).toThrow(BadRequestException);
    });

    it('accepts valid ticket and sourceAssetId refs and enforces unique fieldName and position', () => {
      const parsed = parseStagedAssetRefs(
        JSON.stringify([
          { fieldName: 'asset_0', slot: 'video', order: 0, ticket: 'abc.def' },
          {
            fieldName: 'asset_1',
            slot: 'videoPoster',
            order: 0,
            sourceAssetId: 'src-asset-1',
          },
        ]),
      );
      expect(parsed).toHaveLength(2);
    });

    it('rejects entries with both ticket and sourceAssetId or neither', () => {
      expect(() =>
        parseStagedAssetRefs(
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'image',
              order: 0,
              ticket: 'a.b',
              sourceAssetId: 's1',
            },
          ]),
        ),
      ).toThrow(BadRequestException);

      expect(() =>
        parseStagedAssetRefs(
          JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order: 0 }]),
        ),
      ).toThrow(BadRequestException);
    });

    it('rejects payloads exceeding 64 KB', () => {
      const huge = JSON.stringify([
        {
          fieldName: 'asset_0',
          slot: 'image',
          order: 0,
          ticket: 'x'.repeat(65 * 1024),
        },
      ]);
      expect(() => parseStagedAssetRefs(huge)).toThrow(BadRequestException);
    });
  });

  describe('TemplatesService staged registration & copy', () => {
    it('registers valid video 0 + poster 0 tickets in importPackageStaged without calling writeFile', async () => {
      const { tx, storage, service } = makeHarness();
      const videoKey = 'media/aaaaaaaa-1111-4111-8111-111111111111.mp4';
      const posterKey = 'media/bbbbbbbb-2222-4222-8222-222222222222.png';
      storage.getStoredSize.mockImplementation((key: string) =>
        Promise.resolve(key === videoKey ? 20 * MB : 1 * MB),
      );
      storage.readFirstBytes.mockImplementation((key: string) =>
        Promise.resolve(key === videoKey ? MP4 : PNG),
      );

      const refs = JSON.stringify([
        {
          fieldName: 'asset_0',
          slot: 'video',
          order: 0,
          ticket: makeTicket({
            storageKey: videoKey,
            slot: 'video',
            order: 0,
            contentType: 'video/mp4',
          }),
        },
        {
          fieldName: 'asset_1',
          slot: 'videoPoster',
          order: 0,
          ticket: makeTicket({
            storageKey: posterKey,
            slot: 'videoPoster',
            order: 0,
            contentType: 'image/png',
          }),
        },
      ]);

      await service.importPackageStaged(
        makeManifest({
          videos: ['assets/video-0.mp4'],
          videoPosters: ['assets/poster-0.png'],
        }),
        refs,
      );

      expect(storage.writeFile).not.toHaveBeenCalled();
      expect(tx.templateAsset.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            slot: 'video',
            order: 0,
            storageKey: videoKey,
            mimeType: 'video/mp4',
          }),
          expect.objectContaining({
            slot: 'videoPoster',
            order: 0,
            storageKey: posterKey,
            mimeType: 'image/png',
          }),
        ],
      });
    });

    it('rejects ticket for another template and package ticket (templateId: null) in replaceAssetsStaged', async () => {
      const { service } = makeHarness();

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ templateId: OTHER_TEMPLATE_ID }),
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ templateId: null }),
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects template-scoped ticket in importPackageStaged', async () => {
      const { service } = makeHarness();
      await expect(
        service.importPackageStaged(
          makeManifest({ videos: ['assets/video-0.mp4'] }),
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ templateId: TEMPLATE_ID }),
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects sourceAssetId in replaceAssetsStaged', async () => {
      const { service } = makeHarness();
      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              sourceAssetId: 'src-1',
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects with 413 when head size exceeds slot limit and deletes every staged key in the request', async () => {
      const { storage, service } = makeHarness();
      const key0 = 'media/11111111-0000-4000-8000-000000000001.png';
      const key1 = 'media/22222222-0000-4000-8000-000000000002.mp4';
      storage.getStoredSize.mockImplementation((key: string) =>
        Promise.resolve(key === key1 ? 31 * MB : 1 * MB),
      );
      storage.readFirstBytes.mockImplementation((key: string) =>
        Promise.resolve(key === key1 ? MP4 : PNG),
      );

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'videoPoster',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: key0,
                slot: 'videoPoster',
                order: 0,
                contentType: 'image/png',
              }),
            },
            {
              fieldName: 'asset_1',
              slot: 'video',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: key1,
                slot: 'video',
                order: 0,
                contentType: 'video/mp4',
              }),
            },
          ]),
        ),
      ).rejects.toThrow(PayloadTooLargeException);

      expect(storage.deleteFile).toHaveBeenCalledWith(key0);
      expect(storage.deleteFile).toHaveBeenCalledWith(key1);
    });

    it('rejects with 400 when magic bytes do not match declared contentType and deletes all keys', async () => {
      const { storage, service } = makeHarness();
      const videoKey = 'media/33333333-0000-4000-8000-000000000003.mp4';
      const posterKey = 'media/44444444-0000-4000-8000-000000000004.png';
      // Both return PNG even though videoKey declared video/mp4
      storage.readFirstBytes.mockResolvedValue(PNG);

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'videoPoster',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: posterKey,
                slot: 'videoPoster',
                order: 0,
                contentType: 'image/png',
              }),
            },
            {
              fieldName: 'asset_1',
              slot: 'video',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: videoKey,
                slot: 'video',
                order: 0,
                contentType: 'video/mp4',
              }),
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).toHaveBeenCalledWith(posterKey);
      expect(storage.deleteFile).toHaveBeenCalledWith(videoKey);
    });

    it('returns 400 "uploaded file was not found in storage" when object is missing in Blob', async () => {
      const { storage, service } = makeHarness();
      storage.getStoredSize.mockRejectedValueOnce(new BlobNotFoundError());

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ templateId: TEMPLATE_ID }),
            },
          ]),
        ),
      ).rejects.toThrow('uploaded file was not found in storage');

      storage.getStoredSize.mockRejectedValueOnce(
        new StoredObjectNotFoundError('media/missing.mp4'),
      );
      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ templateId: TEMPLATE_ID }),
            },
          ]),
        ),
      ).rejects.toThrow('uploaded file was not found in storage');
    });

    it('copies sourceAssetId to a fresh key in importPackageStaged and never shares the source key', async () => {
      const { tx, prisma, storage, service } = makeHarness();
      prisma.templateAsset.findUnique.mockResolvedValue({
        id: 'src-video-1',
        storageKey: 'media/original-source.mp4',
        mimeType: 'video/mp4',
      });
      storage.getStoredSize.mockResolvedValue(12 * MB);
      storage.readFirstBytes.mockResolvedValue(MP4);

      await service.importPackageStaged(
        makeManifest({ videos: ['assets/video-0.mp4'] }),
        JSON.stringify([
          {
            fieldName: 'asset_0',
            slot: 'video',
            order: 0,
            sourceAssetId: 'src-video-1',
          },
        ]),
      );

      expect(storage.copyObject).toHaveBeenCalledWith(
        'media/original-source.mp4',
        'media/copied-1.mp4',
      );
      expect(tx.templateAsset.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            storageKey: 'media/copied-1.mp4',
            slot: 'video',
            order: 0,
            mimeType: 'video/mp4',
          }),
        ],
      });
    });

    it('returns 400 "source asset not found" when sourceAssetId is missing and cleans up earlier copies', async () => {
      const { prisma, storage, service } = makeHarness();
      prisma.templateAsset.findUnique
        .mockResolvedValueOnce({
          id: 'src-ok',
          storageKey: 'media/ok.png',
          mimeType: 'image/png',
        })
        .mockResolvedValueOnce(null);
      storage.getStoredSize.mockResolvedValue(1 * MB);
      storage.readFirstBytes.mockResolvedValue(PNG);

      await expect(
        service.importPackageStaged(
          makeManifest({
            images: ['assets/img-0.png', 'assets/img-1.png'],
          }),
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'image',
              order: 0,
              sourceAssetId: 'src-ok',
            },
            {
              fieldName: 'asset_1',
              slot: 'image',
              order: 1,
              sourceAssetId: 'src-missing',
            },
          ]),
        ),
      ).rejects.toThrow('source asset not found');

      expect(storage.deleteFile).toHaveBeenCalledWith('media/copied-1.png');
    });

    it('enforces 150 MB total budget in replaceAssetsStaged and importPackageStaged', async () => {
      const { prisma, storage, service } = makeHarness();
      prisma.templateAsset.findMany.mockResolvedValue([
        { slot: 'video', order: 0, storageKey: 'media/exist-v0.mp4' },
        { slot: 'video', order: 1, storageKey: 'media/exist-v1.mp4' },
      ]);
      storage.getStoredSize.mockImplementation((key: string) => {
        if (key === 'media/exist-v0.mp4') return Promise.resolve(70 * MB);
        if (key === 'media/exist-v1.mp4') return Promise.resolve(70 * MB);
        return Promise.resolve(20 * MB);
      });
      storage.readFirstBytes.mockResolvedValue(MP4);

      const overKey = 'media/55555555-0000-4000-8000-000000000005.mp4';
      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 2,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: overKey,
                slot: 'video',
                order: 2,
                contentType: 'video/mp4',
              }),
            },
          ]),
        ),
      ).rejects.toThrow(PayloadTooLargeException);
      expect(storage.deleteFile).toHaveBeenCalledWith(overKey);
    });
  });

  describe('UploadSizeGuard & TemplatesController JSON vs multipart branching', () => {
    it('UploadSizeGuard lets application/json through without requiring multipart size check', () => {
      const guard = new UploadSizeGuard();
      const ctx = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }),
        }),
      } as unknown as ExecutionContext;
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('TemplatesController routes application/json to staged service methods and multipart to direct methods', async () => {
      const svc = {
        importPackage: jest.fn().mockResolvedValue({ mode: 'direct' }),
        importPackageStaged: jest.fn().mockResolvedValue({ mode: 'staged' }),
        replaceAssets: jest.fn().mockResolvedValue({ mode: 'direct' }),
        replaceAssetsStaged: jest.fn().mockResolvedValue({ mode: 'staged' }),
      };
      const controller = new TemplatesController(svc as never);

      await controller.importPackage('{"m":1}', '[]', [], 'application/json');
      expect(svc.importPackageStaged).toHaveBeenCalledWith('{"m":1}', '[]');
      expect(svc.importPackage).not.toHaveBeenCalled();

      await controller.importPackage(
        '{"m":1}',
        '[]',
        [],
        'multipart/form-data; boundary=---',
      );
      expect(svc.importPackage).toHaveBeenCalledWith('{"m":1}', '[]', []);

      await controller.replaceAssets(
        TEMPLATE_ID,
        '[]',
        [],
        'application/json; charset=utf-8',
      );
      expect(svc.replaceAssetsStaged).toHaveBeenCalledWith(TEMPLATE_ID, '[]');
      expect(svc.replaceAssets).not.toHaveBeenCalled();
    });
  });

  describe('fix wave: replay, early cleanup, concurrency, secret, media type', () => {
    const REG_KEY = 'media/aaaaaaaa-0000-4000-8000-0000000000aa.mp4';
    const NEW_KEY = 'media/bbbbbbbb-0000-4000-8000-0000000000bb.png';

    function registeredKeysMock(registered: string[]) {
      return (args: { where?: { storageKey?: { in?: string[] } } }) => {
        const wanted = args?.where?.storageKey?.in;
        if (!wanted) return Promise.resolve([]);
        return Promise.resolve(
          registered
            .filter((key) => wanted.includes(key))
            .map((storageKey) => ({ storageKey })),
        );
      };
    }

    it('I1: rejects a replayed ticket whose key is already registered (edit) with 400 and never deletes that key', async () => {
      const { prisma, storage, service, tx } = makeHarness();
      prisma.templateAsset.findMany.mockImplementation(
        registeredKeysMock([REG_KEY]),
      );
      storage.readFirstBytes.mockImplementation((key: string) =>
        Promise.resolve(key === REG_KEY ? MP4 : PNG),
      );

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: REG_KEY,
              }),
            },
            {
              fieldName: 'asset_1',
              slot: 'videoPoster',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: NEW_KEY,
                slot: 'videoPoster',
                contentType: 'image/png',
              }),
            },
          ]),
        ),
      ).rejects.toThrow('upload ticket is invalid or expired');

      expect(storage.deleteFile).not.toHaveBeenCalledWith(REG_KEY);
      expect(storage.deleteFile).toHaveBeenCalledWith(NEW_KEY);
      expect(tx.templateAsset.create).not.toHaveBeenCalled();
    });

    it('I1: rejects a replayed package ticket whose key belongs to a stored template and never deletes it', async () => {
      const { prisma, storage, service } = makeHarness();
      prisma.templateAsset.findMany.mockImplementation(
        registeredKeysMock([REG_KEY]),
      );
      // A replay after a committed import also hits the themeCode conflict.
      prisma.template.findFirst.mockResolvedValue({ id: 'already-created' });

      await expect(
        service.importPackageStaged(
          makeManifest({ videos: ['assets/video-0.mp4'] }),
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ storageKey: REG_KEY }),
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('I1: cleanup after a later failure skips a key that another request registered meanwhile', async () => {
      const { prisma, storage, service } = makeHarness();
      // Upfront check: not registered yet. At cleanup time: registered by a concurrent import.
      prisma.templateAsset.findMany
        .mockResolvedValueOnce([])
        .mockImplementation(registeredKeysMock([REG_KEY]));
      prisma.template.findFirst.mockResolvedValue({ id: 'other' });

      await expect(
        service.importPackageStaged(
          makeManifest({ videos: ['assets/video-0.mp4'] }),
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ storageKey: REG_KEY }),
            },
          ]),
        ),
      ).rejects.toThrow('themeCode is already used');

      expect(storage.deleteFile).not.toHaveBeenCalledWith(REG_KEY);
    });

    it('I1: edit persist never deletes an old key that equals a new key', async () => {
      const { tx, storage, service } = makeHarness();
      tx.templateAsset.findUnique.mockResolvedValue({
        id: 'old-row',
        storageKey: REG_KEY,
      });

      await service.replaceAssetsStaged(
        TEMPLATE_ID,
        JSON.stringify([
          {
            fieldName: 'asset_0',
            slot: 'video',
            order: 0,
            ticket: makeTicket({
              templateId: TEMPLATE_ID,
              storageKey: REG_KEY,
            }),
          },
        ]),
      );

      expect(storage.deleteFile).not.toHaveBeenCalledWith(REG_KEY);
    });

    it('I2: an invalid second ticket deletes the staged key of the valid first ticket', async () => {
      const { storage, service } = makeHarness();
      const firstKey = 'media/cccccccc-0000-4000-8000-0000000000cc.mp4';

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: firstKey,
              }),
            },
            {
              fieldName: 'asset_1',
              slot: 'videoPoster',
              order: 0,
              ticket: 'tampered.ticket',
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).toHaveBeenCalledWith(firstKey);
      expect(storage.getStoredSize).not.toHaveBeenCalled();
    });

    it('I2: sourceAssetId on :id/assets still deletes the staged key of a valid ticket', async () => {
      const { storage, service } = makeHarness();
      const firstKey = 'media/dddddddd-0000-4000-8000-0000000000dd.mp4';

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({
                templateId: TEMPLATE_ID,
                storageKey: firstKey,
              }),
            },
            {
              fieldName: 'asset_1',
              slot: 'image',
              order: 0,
              sourceAssetId: 'src-1',
            },
          ]),
        ),
      ).rejects.toThrow('sourceAssetId is only supported');

      expect(storage.deleteFile).toHaveBeenCalledWith(firstKey);
    });

    it('I2: a manifest that does not match the refs deletes the staged keys', async () => {
      const { storage, service } = makeHarness();
      const firstKey = 'media/eeeeeeee-0000-4000-8000-0000000000ee.mp4';

      await expect(
        service.importPackageStaged(
          makeManifest({ images: ['assets/img-0.png'] }),
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({ storageKey: firstKey }),
            },
          ]),
        ),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).toHaveBeenCalledWith(firstKey);
    });

    it('M4: runs per-file registration checks with at most 4 in flight', async () => {
      const { storage, service } = makeHarness();
      let inFlight = 0;
      let maxInFlight = 0;
      storage.getStoredSize.mockImplementation(async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        return 1 * MB;
      });
      storage.readFirstBytes.mockResolvedValue(PNG);

      const refs = Array.from({ length: 8 }, (_, idx) => ({
        fieldName: `asset_${idx}`,
        slot: 'image',
        order: idx,
        ticket: makeTicket({
          templateId: TEMPLATE_ID,
          storageKey: `media/ffffffff-0000-4000-8000-00000000000${idx}.png`,
          slot: 'image',
          order: idx,
          contentType: 'image/png',
        }),
      }));

      await service.replaceAssetsStaged(TEMPLATE_ID, JSON.stringify(refs));

      expect(maxInFlight).toBe(4);
      expect(storage.getStoredSize).toHaveBeenCalledTimes(8);
    });

    it('M7: a short ticket secret gives a neutral 503 at registration and logs on the server', async () => {
      process.env.TEMPLATE_UPLOAD_TICKET_SECRET = 'short-secret';
      const { service } = makeHarness();
      const logSpy = jest
        .spyOn(
          (service as unknown as { logger: { error: () => void } }).logger,
          'error',
        )
        .mockImplementation(() => undefined);

      const attempt = service.replaceAssetsStaged(
        TEMPLATE_ID,
        JSON.stringify([
          {
            fieldName: 'asset_0',
            slot: 'video',
            order: 0,
            ticket: makeTicket({ templateId: TEMPLATE_ID }),
          },
        ]),
      );
      await expect(attempt).rejects.toThrow(ServiceUnavailableException);
      await expect(attempt).rejects.toThrow(
        'Upload is temporarily unavailable',
      );
      await attempt.catch((error: Error) => {
        expect(error.message).not.toContain('TEMPLATE_UPLOAD_TICKET_SECRET');
      });
      expect(logSpy).toHaveBeenCalled();
    });

    it('M1: UploadSizeGuard checks the size of multipart requests whose boundary mentions application/json', () => {
      const guard = new UploadSizeGuard();
      const ctx = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: {
              'content-type': 'multipart/form-data; boundary=application/json',
            },
          }),
        }),
      } as unknown as ExecutionContext;
      expect(() => guard.canActivate(ctx)).toThrow(
        'Content-Length is required',
      );
    });

    it('M1: TemplatesController sends multipart with an application/json boundary to the direct methods', async () => {
      const svc = {
        importPackage: jest.fn().mockResolvedValue({ mode: 'direct' }),
        importPackageStaged: jest.fn().mockResolvedValue({ mode: 'staged' }),
        replaceAssets: jest.fn().mockResolvedValue({ mode: 'direct' }),
        replaceAssetsStaged: jest.fn().mockResolvedValue({ mode: 'staged' }),
      };
      const controller = new TemplatesController(svc as never);
      const ct = 'multipart/form-data; boundary=application/json';

      await controller.importPackage('{"m":1}', '[]', [], ct);
      await controller.replaceAssets(TEMPLATE_ID, '[]', [], ct);
      await controller.importPackage(
        '{"m":1}',
        '[]',
        [],
        ' Application/JSON ; charset=utf-8',
      );

      expect(svc.importPackage).toHaveBeenCalledTimes(1);
      expect(svc.replaceAssets).toHaveBeenCalledTimes(1);
      expect(svc.importPackageStaged).toHaveBeenCalledTimes(1);
      expect(svc.replaceAssetsStaged).not.toHaveBeenCalled();
    });
  });
  describe('concurrent registration of one staged key', () => {
    const RACE_KEY = 'media/eeeeeeee-0000-4000-8000-0000000000ee.mp4';

    function videoRefs(templateId: string | null) {
      return JSON.stringify([
        {
          fieldName: 'asset_0',
          slot: 'video',
          order: 0,
          ticket: makeTicket({ templateId, storageKey: RACE_KEY }),
        },
      ]);
    }

    function serializationFailure() {
      return new Prisma.PrismaClientKnownRequestError(
        'Transaction failed due to a write conflict or a deadlock',
        { code: 'P2034', clientVersion: 'test' },
      );
    }

    const OTHER_KEY = 'media/ffffffff-0000-4000-8000-0000000000ff.mp4';

    /** Two staged videos: RACE_KEY (also claimed by a winner) and OTHER_KEY. */
    function twoVideoRefs(templateId: string | null) {
      return JSON.stringify([
        {
          fieldName: 'asset_0',
          slot: 'video',
          order: 0,
          ticket: makeTicket({ templateId, storageKey: RACE_KEY }),
        },
        {
          fieldName: 'asset_1',
          slot: 'video',
          order: 1,
          ticket: makeTicket({ templateId, order: 1, storageKey: OTHER_KEY }),
        },
      ]);
    }

    function storageKeyUniqueViolation() {
      return new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the constraint: `template_assets_storage_key_key`',
        {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: 'template_assets_storage_key_key' },
        },
      );
    }

    /**
     * The winner registers RACE_KEY and commits first, so this request's insert
     * fails on the unique storage_key index. From then on RACE_KEY reads as registered.
     */
    function winnerCommitsBeforeInsert(
      harness: ReturnType<typeof makeHarness>,
    ) {
      let committed = false;
      const fail = () => {
        committed = true;
        return Promise.reject(storageKeyUniqueViolation());
      };
      harness.tx.templateAsset.createMany.mockImplementation(fail);
      harness.tx.templateAsset.create.mockImplementation(
        (args: { data: { storageKey: string } }) =>
          args.data.storageKey === RACE_KEY ? fail() : Promise.resolve({}),
      );
      harness.prisma.templateAsset.findMany.mockImplementation(
        (args: { where?: { storageKey?: { in?: string[] } } }) =>
          Promise.resolve(
            committed && args?.where?.storageKey?.in?.includes(RACE_KEY)
              ? [{ storageKey: RACE_KEY }]
              : [],
          ),
      );
    }

    it('import: a unique storage_key violation is the 400 replay error, keeps the winner key and deletes the other staged key', async () => {
      const harness = makeHarness();
      winnerCommitsBeforeInsert(harness);

      const attempt = harness.service.importPackageStaged(
        makeManifest({
          videos: ['assets/video-0.mp4', 'assets/video-1.mp4'],
        }),
        twoVideoRefs(null),
      );
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await expect(attempt).rejects.toThrow(
        'upload ticket is invalid or expired',
      );

      expect(harness.tx.templateAsset.findMany).not.toHaveBeenCalled();
      expect(harness.storage.deleteFile).not.toHaveBeenCalledWith(RACE_KEY);
      expect(harness.storage.deleteFile).toHaveBeenCalledWith(OTHER_KEY);
    });

    it('edit: a unique storage_key violation is the 400 replay error, keeps the winner key and deletes the other staged key', async () => {
      const harness = makeHarness();
      winnerCommitsBeforeInsert(harness);

      const attempt = harness.service.replaceAssetsStaged(
        TEMPLATE_ID,
        twoVideoRefs(TEMPLATE_ID),
      );
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await expect(attempt).rejects.toThrow(
        'upload ticket is invalid or expired',
      );

      expect(harness.tx.templateAsset.findMany).not.toHaveBeenCalled();
      expect(harness.storage.deleteFile).not.toHaveBeenCalledWith(RACE_KEY);
      expect(harness.storage.deleteFile).toHaveBeenCalledWith(OTHER_KEY);
    });

    it('edit: a unique violation on another constraint is not turned into the replay error', async () => {
      const harness = makeHarness();
      harness.tx.templateAsset.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: 'template_assets_template_id_slot_order_key' },
        }),
      );

      await expect(
        harness.service.replaceAssetsStaged(
          TEMPLATE_ID,
          videoRefs(TEMPLATE_ID),
        ),
      ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    });

    it('edit: the asset swap no longer asks for Serializable isolation', async () => {
      const harness = makeHarness();
      await harness.service.replaceAssetsStaged(
        TEMPLATE_ID,
        videoRefs(TEMPLATE_ID),
      );
      expect(harness.prisma.$transaction).toHaveBeenCalledTimes(1);
      const options = harness.prisma.$transaction.mock.calls[0][1] as
        { isolationLevel?: unknown } | undefined;
      expect(options?.isolationLevel).toBeUndefined();
      expect(harness.tx.templateAsset.findMany).not.toHaveBeenCalled();
    });

    it('import: a serialization failure is a 409 and never deletes the staged key (winner may not have committed yet)', async () => {
      const harness = makeHarness();
      harness.prisma.$transaction.mockRejectedValue(serializationFailure());

      const attempt = harness.service.importPackageStaged(
        makeManifest({ videos: ['assets/video-0.mp4'] }),
        videoRefs(null),
      );
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      expect(harness.storage.deleteFile).not.toHaveBeenCalledWith(RACE_KEY);
    });

    it('edit: a serialization failure is a 409 and never deletes the staged key', async () => {
      const harness = makeHarness();
      harness.prisma.$transaction.mockRejectedValue(serializationFailure());

      const attempt = harness.service.replaceAssetsStaged(
        TEMPLATE_ID,
        videoRefs(TEMPLATE_ID),
      );
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      expect(harness.storage.deleteFile).not.toHaveBeenCalledWith(RACE_KEY);
    });

    it('edit: a MySQL deadlock reported through meta.code is also a 409', async () => {
      const harness = makeHarness();
      harness.prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Raw query failed', {
          code: 'P2010',
          clientVersion: 'test',
          meta: { code: '1213', message: 'Deadlock found' },
        }),
      );

      await expect(
        harness.service.replaceAssetsStaged(
          TEMPLATE_ID,
          videoRefs(TEMPLATE_ID),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(harness.storage.deleteFile).not.toHaveBeenCalledWith(RACE_KEY);
    });
  });

  describe('independent review I1: rejected registration cleans up staged keys', () => {
    const KEY_A = 'media/a1a1a1a1-0000-4000-8000-0000000000a1.mp4';
    const KEY_B = 'media/b2b2b2b2-0000-4000-8000-0000000000b2.png';

    function packageRefs() {
      return JSON.stringify([
        {
          fieldName: 'asset_0',
          slot: 'video',
          order: 0,
          ticket: makeTicket({ storageKey: KEY_A }),
        },
        {
          fieldName: 'asset_1',
          slot: 'videoPoster',
          order: 0,
          ticket: makeTicket({
            storageKey: KEY_B,
            slot: 'videoPoster',
            order: 0,
            contentType: 'image/png',
          }),
        },
      ]);
    }

    it('import: a manifest that does not parse deletes every valid ticket key', async () => {
      const { storage, service } = makeHarness();

      await expect(
        service.importPackageStaged('{not json', packageRefs()),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).toHaveBeenCalledWith(KEY_A);
      expect(storage.deleteFile).toHaveBeenCalledWith(KEY_B);
    });

    it('import: a manifest that fails schema validation deletes every valid ticket key', async () => {
      const { storage, service } = makeHarness();
      const invalid = JSON.stringify({
        ...JSON.parse(makeManifest()),
        themeCode: '',
      });

      await expect(
        service.importPackageStaged(invalid, packageRefs()),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).toHaveBeenCalledWith(KEY_A);
      expect(storage.deleteFile).toHaveBeenCalledWith(KEY_B);
    });

    it('import: never deletes a ticket key that is already registered when the manifest fails', async () => {
      const { prisma, storage, service } = makeHarness();
      prisma.templateAsset.findMany.mockImplementation(
        (args: { where?: { storageKey?: { in?: string[] } } }) =>
          Promise.resolve(
            (args?.where?.storageKey?.in ?? [])
              .filter((key) => key === KEY_A)
              .map((storageKey) => ({ storageKey })),
          ),
      );

      await expect(
        service.importPackageStaged('{not json', packageRefs()),
      ).rejects.toThrow(BadRequestException);

      expect(storage.deleteFile).not.toHaveBeenCalledWith(KEY_A);
      expect(storage.deleteFile).toHaveBeenCalledWith(KEY_B);
    });

    it('edit: a missing template deletes every valid ticket key and stays a 404', async () => {
      const { prisma, storage, service } = makeHarness();
      prisma.template.findUnique.mockResolvedValue(null);

      await expect(
        service.replaceAssetsStaged(
          TEMPLATE_ID,
          JSON.stringify([
            {
              fieldName: 'asset_0',
              slot: 'video',
              order: 0,
              ticket: makeTicket({
                storageKey: KEY_A,
                templateId: TEMPLATE_ID,
              }),
            },
          ]),
        ),
      ).rejects.toThrow(NotFoundException);

      expect(storage.deleteFile).toHaveBeenCalledWith(KEY_A);
      expect(storage.getStoredSize).not.toHaveBeenCalled();
    });

    it('edit: empty refs is still a 400 and deletes nothing', async () => {
      const { storage, service } = makeHarness();

      await expect(
        service.replaceAssetsStaged(TEMPLATE_ID, '[]'),
      ).rejects.toThrow('No asset files uploaded');

      expect(storage.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('event-bound tickets', () => {
    const EVENT_ID = 'aaaaaaaa-0000-4000-8000-000000000001';

    it('cannot be registered in a template or in a new package', async () => {
      const { service, tx, storage } = makeHarness();
      const refs = JSON.stringify([
        {
          fieldName: 'asset_0',
          slot: 'video',
          order: 0,
          ticket: makeTicket({ eventId: EVENT_ID }),
        },
      ]);
      await expect(
        service.replaceAssetsStaged(TEMPLATE_ID, refs),
      ).rejects.toThrow('upload ticket is invalid or expired');
      await expect(
        service.importPackageStaged(
          makeManifest({ videos: ['assets/video-0.mp4'] }),
          refs,
        ),
      ).rejects.toThrow('upload ticket is invalid or expired');
      expect(tx.templateAsset.create).not.toHaveBeenCalled();
      expect(tx.template.create).not.toHaveBeenCalled();
      expect(storage.copyObject).not.toHaveBeenCalled();
    });

    it('are accepted for their own event and refused for another one', async () => {
      const { prisma, storage } = makeHarness();
      const deps = {
        prisma,
        storage,
        logger: { warn: jest.fn(), error: jest.fn() },
      };
      const refs = parseStagedAssetRefs(
        JSON.stringify([
          {
            fieldName: 'asset_0',
            slot: 'video',
            order: 0,
            ticket: makeTicket({ eventId: EVENT_ID }),
          },
        ]),
      );
      const { prepared } = await prepareStagedAssets(deps, refs, {
        templateId: null,
        eventId: EVENT_ID,
      });
      expect(prepared).toHaveLength(1);
      expect(prepared[0]).toMatchObject({ slot: 'video', fromTicket: true });
      await expect(
        prepareStagedAssets(deps, refs, {
          templateId: null,
          eventId: 'aaaaaaaa-0000-4000-8000-000000000002',
        }),
      ).rejects.toThrow('upload ticket is invalid or expired');
    });
  });
});
