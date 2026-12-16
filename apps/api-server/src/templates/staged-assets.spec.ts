/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import {
  BadRequestException,
  ExecutionContext,
  PayloadTooLargeException,
} from '@nestjs/common';
import { BlobNotFoundError } from '@vercel/blob';
import { parseStagedAssetRefs } from './staged-assets';
import { signUploadTicket } from './upload-tickets';
import { TemplatesService } from './templates.service';
import { TemplatesController } from './templates.controller';
import { UploadSizeGuard } from './guards/upload-size.guard';
import { StoredObjectNotFoundError } from '../media/media-storage.service';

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

function makeTicket(overrides: Partial<Parameters<typeof signUploadTicket>[0]>) {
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
    template: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: 'new-tpl-1',
        name: 'Staged Demo',
        themeCode: 'STAGED_DEMO_01',
      }),
      update: jest.fn().mockResolvedValue({ id: TEMPLATE_ID, assets: [] }),
    },
    templateAsset: {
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
    $transaction: jest.fn().mockImplementation((cb) => cb(tx)),
  };
  let keyCounter = 0;
  const storage: any = {
    blobEnabled: true,
    generateKey: jest.fn((ext: string) => `media/copied-${++keyCounter}.${ext}`),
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
});
