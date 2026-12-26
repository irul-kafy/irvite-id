import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Readable } from 'stream';
import { Role } from 'database';
import { ShowcaseService, MAX_SHOWCASE_IMAGE_BYTES } from './showcase.service';
import { createDefaultHeroShowcaseConfig } from './showcase.config';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import type { PrismaService } from '../database/prisma.service';
import type { MediaStorageService } from '../media/media-storage.service';

const superAdminUser: AuthenticatedUser = {
  id: 'super-admin-1',
  email: 'super@irvite.id',
  role: Role.SUPER_ADMIN,
};

const regularAdminUser: AuthenticatedUser = {
  id: 'admin-1',
  email: 'admin@irvite.id',
  role: Role.ADMIN,
};

const staffUser: AuthenticatedUser = {
  id: 'staff-1',
  email: 'staff@irvite.id',
  role: Role.STAFF,
};

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

interface MockShowcasePrisma {
  heroShowcaseConfig: {
    findFirst: jest.Mock;
    create: jest.Mock;
  };
  heroShowcaseAsset: {
    create: jest.Mock;
    findUnique: jest.Mock;
  };
  activityLog: {
    findFirst: jest.Mock;
    create: jest.Mock;
  };
}

interface MockShowcaseStorage {
  isBlob: jest.Mock;
  resolvePublicBlobUrl: jest.Mock;
  writeFile: jest.Mock;
  deleteFile: jest.Mock;
  getFileStat: jest.Mock;
  createReadStream: jest.Mock;
}

describe('ShowcaseService', () => {
  let mockPrisma: MockShowcasePrisma;
  let mockStorage: MockShowcaseStorage;
  let service: ShowcaseService;

  beforeEach(() => {
    mockPrisma = {
      heroShowcaseConfig: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
            Promise.resolve({
              id: 'cfg-1',
              ...data,
              createdAt: new Date('2026-12-01T10:00:00Z'),
            }),
          ),
      },
      heroShowcaseAsset: {
        create: jest.fn().mockResolvedValue({ id: 'asset-1' }),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      activityLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
    };

    mockStorage = {
      isBlob: jest.fn().mockReturnValue(false),
      resolvePublicBlobUrl: jest.fn().mockResolvedValue(null),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
      getFileStat: jest.fn().mockRejectedValue(new Error('ENOENT')),
      createReadStream: jest.fn(),
    };

    service = new ShowcaseService(
      mockPrisma as unknown as PrismaService,
      mockStorage as unknown as MediaStorageService,
    );
  });

  /** Row lookups answer by the selected columns, as Prisma does. */
  function mockShowcaseAssetRow(assetId: string): void {
    mockPrisma.heroShowcaseAsset.findUnique.mockImplementation(
      ({
        where,
        select,
      }: {
        where: { id: string };
        select: Record<string, boolean>;
      }) =>
        Promise.resolve(
          where.id !== assetId
            ? null
            : select.data
              ? { data: VALID_PNG_BUFFER }
              : {
                  storageKey: `showcase/${assetId}.png`,
                  mimeType: 'image/png',
                  sizeBytes: VALID_PNG_BUFFER.length,
                },
        ),
    );
  }

  it('returns default 4 active slides when database is empty', async () => {
    const res = await service.getPublicHeroShowcase();
    expect(res.source).toBe('default');
    expect(res.data.slides).toHaveLength(4);
    expect(res.data.slides.map((s) => s.id)).toEqual([
      'aetheria',
      'sekar-kedaton',
      'ranah-cinta',
      'opaline-nocturne',
    ]);
  });

  it('enforces strict SUPER_ADMIN RBAC on admin read, save, reset, and upload', async () => {
    const defaults = createDefaultHeroShowcaseConfig();

    await expect(
      service.getAdminHeroShowcase(regularAdminUser),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.getAdminHeroShowcase(staffUser)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.saveHeroShowcase(defaults, regularAdminUser),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.resetHeroShowcase(regularAdminUser)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.uploadShowcaseImage(
        { buffer: VALID_PNG_BUFFER } as Express.Multer.File,
        regularAdminUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('saves valid showcase config, increments version, logs audit, and filters inactive slides in public output', async () => {
    mockPrisma.heroShowcaseConfig.findFirst.mockResolvedValueOnce({
      version: 3,
    });

    const draft = createDefaultHeroShowcaseConfig();
    draft.autoSlideMs = 4500;
    draft.slides[0].isActive = false;
    draft.slides[1].coupleNames = 'Rama & Shinta';

    const saved = await service.saveHeroShowcase(draft, superAdminUser);
    expect(saved.version).toBe(4);
    expect(saved.autoSlideMs).toBe(4500);
    expect(mockPrisma.heroShowcaseConfig.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorUserId: 'super-admin-1',
          action: 'HERO_SHOWCASE_UPDATED',
          entityType: 'HERO_SHOWCASE',
        }) as unknown,
      }),
    );

    const publicView = await service.getPublicHeroShowcase();
    expect(publicView.data.slides).toHaveLength(3);
    expect(publicView.data.slides[0].coupleNames).toBe('Rama & Shinta');
    expect(publicView.data.slides.some((s) => s.id === 'aetheria')).toBe(false);
  });

  it('rejects saving when all slides are inactive or URLs/colors are unsafe', async () => {
    const allInactive = createDefaultHeroShowcaseConfig();
    allInactive.slides.forEach((s) => {
      s.isActive = false;
    });

    await expect(
      service.saveHeroShowcase(allInactive, superAdminUser),
    ).rejects.toThrow(BadRequestException);

    const unsafeUrl = createDefaultHeroShowcaseConfig();
    unsafeUrl.slides[0].demoUrl = 'javascript:alert(1)';
    await expect(
      service.saveHeroShowcase(unsafeUrl, superAdminUser),
    ).rejects.toThrow(BadRequestException);

    const unsafeBg = createDefaultHeroShowcaseConfig();
    unsafeBg.slides[0].bgImage = '//evil.example.com/steal.webp';
    await expect(
      service.saveHeroShowcase(unsafeBg, superAdminUser),
    ).rejects.toThrow(BadRequestException);

    const badHex = createDefaultHeroShowcaseConfig();
    badHex.slides[0].accentColor = 'not-a-hex';
    await expect(
      service.saveHeroShowcase(badHex, superAdminUser),
    ).rejects.toThrow(BadRequestException);
  });

  it('resets showcase back to 4 default slides', async () => {
    const resetResult = await service.resetHeroShowcase(superAdminUser);
    expect(resetResult.slides).toHaveLength(4);
    expect(resetResult.slides.every((s) => s.isActive)).toBe(true);
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'HERO_SHOWCASE_RESET',
        }) as unknown,
      }),
    );
  });

  it('validates magic bytes and size limit on image upload, and serves from DB fallback when disk file is missing', async () => {
    await expect(
      service.uploadShowcaseImage(
        { buffer: Buffer.from('hello world') } as Express.Multer.File,
        superAdminUser,
      ),
    ).rejects.toThrow(BadRequestException);

    const huge = Buffer.alloc(MAX_SHOWCASE_IMAGE_BYTES + 10, 0x89);
    await expect(
      service.uploadShowcaseImage(
        { buffer: huge } as Express.Multer.File,
        superAdminUser,
      ),
    ).rejects.toThrow(PayloadTooLargeException);

    const uploaded = await service.uploadShowcaseImage(
      { buffer: VALID_PNG_BUFFER } as Express.Multer.File,
      superAdminUser,
    );
    expect(uploaded.mimeType).toBe('image/png');
    expect(uploaded.url).toMatch(/^\/showcase\/assets\/[0-9a-f-]{36}\/file$/);

    mockShowcaseAssetRow(uploaded.assetId);

    const fileRes = await service.getShowcaseAssetFile(uploaded.assetId);
    if ('redirectUrl' in fileRes) throw new Error('expected a stream');
    expect(fileRes.mimeType).toBe('image/png');
    expect(fileRes.size).toBe(VALID_PNG_BUFFER.length);
    expect(fileRes.stream).toBeInstanceOf(Readable);

    await expect(
      service.getShowcaseAssetFile('00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(NotFoundException);
  });

  it('gracefully falls back to activity_logs when showcase table is not yet synced (P2021), and returns 503 if activity_logs is also unavailable', async () => {
    mockPrisma.heroShowcaseConfig.create.mockRejectedValueOnce(
      Object.assign(
        new Error('The table hero_showcase_configs does not exist'),
        { code: 'P2021' },
      ),
    );

    const savedFallback = await service.saveHeroShowcase(
      createDefaultHeroShowcaseConfig(),
      superAdminUser,
    );
    expect(savedFallback.slides).toHaveLength(4);
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'HERO_SHOWCASE_CONFIG',
          entityType: 'HERO_SHOWCASE',
        }) as unknown,
      }),
    );

    // If activityLog is also unavailable on P2021, surfaces clear 503 ServiceUnavailableException
    mockPrisma.activityLog = undefined as never;
    mockPrisma.heroShowcaseConfig.create.mockRejectedValueOnce(
      Object.assign(
        new Error('The table hero_showcase_configs does not exist'),
        { code: 'P2021' },
      ),
    );
    await expect(
      service.saveHeroShowcase(
        createDefaultHeroShowcaseConfig(),
        superAdminUser,
      ),
    ).rejects.toThrow(ServiceUnavailableException);
  });
  describe('getShowcaseAssetFile delivery (P1/P17)', () => {
    const assetId = '11111111-2222-4333-8444-555555555555';
    const blobUrl =
      'https://store123.public.blob.vercel-storage.com/showcase/hero.png';

    function selectedColumns(): string[][] {
      return mockPrisma.heroShowcaseAsset.findUnique.mock.calls.map(
        ([arg]: [{ select: Record<string, boolean> }]) =>
          Object.keys(arg.select),
      );
    }

    it('redirects to the public Blob URL without selecting the data column or touching the file', async () => {
      mockStorage.isBlob.mockReturnValue(true);
      mockStorage.resolvePublicBlobUrl.mockResolvedValue(blobUrl);
      mockShowcaseAssetRow(assetId);

      const res = await service.getShowcaseAssetFile(assetId);

      expect(res).toEqual({ redirectUrl: blobUrl, mimeType: 'image/png' });
      expect(mockStorage.resolvePublicBlobUrl).toHaveBeenCalledWith(
        `showcase/${assetId}.png`,
      );
      expect(mockStorage.getFileStat).not.toHaveBeenCalled();
      expect(mockStorage.createReadStream).not.toHaveBeenCalled();
      expect(selectedColumns()).toEqual([
        ['storageKey', 'mimeType', 'sizeBytes'],
      ]);
    });

    it('streams the local file without selecting data when Blob is off', async () => {
      mockShowcaseAssetRow(assetId);
      mockStorage.getFileStat.mockResolvedValue({ size: 123 });
      const stream = Readable.from(Buffer.from('x'));
      mockStorage.createReadStream.mockReturnValue(stream);

      const res = await service.getShowcaseAssetFile(assetId);

      expect(res).toEqual({ stream, size: 123, mimeType: 'image/png' });
      expect(mockStorage.resolvePublicBlobUrl).not.toHaveBeenCalled();
      expect(selectedColumns()).toEqual([
        ['storageKey', 'mimeType', 'sizeBytes'],
      ]);
    });

    it('selects the data column only on the DB fallback path', async () => {
      mockStorage.isBlob.mockReturnValue(true);
      mockStorage.resolvePublicBlobUrl.mockResolvedValue(null);
      mockShowcaseAssetRow(assetId);

      const res = await service.getShowcaseAssetFile(assetId);

      if ('redirectUrl' in res) throw new Error('expected the DB fallback');
      expect(res.size).toBe(VALID_PNG_BUFFER.length);
      expect(res.stream).toBeInstanceOf(Readable);
      expect(selectedColumns()).toEqual([
        ['storageKey', 'mimeType', 'sizeBytes'],
        ['data'],
      ]);
    });

    it('serves the DB copy instead of a 503 when Blob is unreachable or times out', async () => {
      mockStorage.isBlob.mockReturnValue(true);
      mockStorage.resolvePublicBlobUrl.mockRejectedValue(
        new ServiceUnavailableException('Storage is temporarily unavailable'),
      );
      mockShowcaseAssetRow(assetId);

      const res = await service.getShowcaseAssetFile(assetId);

      if ('redirectUrl' in res) throw new Error('expected the DB fallback');
      expect(res.size).toBe(VALID_PNG_BUFFER.length);
      expect(selectedColumns()).toEqual([
        ['storageKey', 'mimeType', 'sizeBytes'],
        ['data'],
      ]);
    });

    it('answers 404 when Blob is unreachable and no fallback copy exists', async () => {
      mockStorage.isBlob.mockReturnValue(true);
      mockStorage.resolvePublicBlobUrl.mockRejectedValue(
        new ServiceUnavailableException('Storage is temporarily unavailable'),
      );
      mockPrisma.heroShowcaseAsset.findUnique.mockImplementation(
        ({ select }: { select: Record<string, boolean> }) =>
          Promise.resolve(
            select.data
              ? { data: null }
              : {
                  storageKey: `showcase/${assetId}.png`,
                  mimeType: 'image/png',
                  sizeBytes: 5,
                },
          ),
      );
      await expect(service.getShowcaseAssetFile(assetId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('still answers 404 when the row is missing', async () => {
      mockStorage.isBlob.mockReturnValue(true);
      await expect(service.getShowcaseAssetFile(assetId)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockStorage.resolvePublicBlobUrl).not.toHaveBeenCalled();
    });

    it('answers 404 when neither Blob, disk nor DB data hold the file', async () => {
      mockStorage.isBlob.mockReturnValue(true);
      mockPrisma.heroShowcaseAsset.findUnique.mockImplementation(
        ({ select }: { select: Record<string, boolean> }) =>
          Promise.resolve(
            select.data
              ? { data: null }
              : {
                  storageKey: `showcase/${assetId}.png`,
                  mimeType: 'image/png',
                  sizeBytes: 5,
                },
          ),
      );
      await expect(service.getShowcaseAssetFile(assetId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('3-phone hero configuration (phones)', () => {
    it('defaults phones to the first 3 active slides with rotate=true when legacy config has no phones field', async () => {
      const legacyConfig = createDefaultHeroShowcaseConfig();
      delete (legacyConfig as unknown as Record<string, unknown>).phones;

      mockPrisma.heroShowcaseConfig.findFirst.mockResolvedValueOnce({
        version: 2,
        config: legacyConfig,
        createdAt: new Date('2026-12-01T10:00:00Z'),
      });

      const res = await service.getPublicHeroShowcase();
      expect(res.data.phones).toEqual({
        front: 'aetheria',
        left: 'sekar-kedaton',
        right: 'ranah-cinta',
        rotate: true,
      });
    });

    it('rejects saving when the same slide is assigned to more than one phone slot', async () => {
      const dup = createDefaultHeroShowcaseConfig() as unknown as Record<
        string,
        unknown
      >;
      dup.phones = {
        front: 'aetheria',
        left: 'aetheria',
        right: 'ranah-cinta',
        rotate: true,
      };

      await expect(
        service.saveHeroShowcase(dup, superAdminUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('replaces an inactive or missing slide in phones with the next unused active slide', async () => {
      const draft = createDefaultHeroShowcaseConfig() as unknown as Record<
        string,
        unknown
      > & {
        slides: Array<{ id: string; isActive: boolean }>;
      };
      draft.slides[1].isActive = false; // disable sekar-kedaton
      draft.phones = {
        front: 'aetheria',
        left: 'sekar-kedaton',
        right: 'missing-id',
        rotate: false,
      };

      const saved = await service.saveHeroShowcase(draft, superAdminUser);
      expect(saved.phones).toEqual({
        front: 'aetheria',
        left: 'ranah-cinta',
        right: 'opaline-nocturne',
        rotate: false,
      });
    });

    it('leaves back phone slots empty string when fewer than 3 active slides exist', async () => {
      const draft = createDefaultHeroShowcaseConfig() as unknown as Record<
        string,
        unknown
      > & {
        slides: Array<{ id: string; isActive: boolean }>;
      };
      draft.slides[2].isActive = false;
      draft.slides[3].isActive = false;
      draft.phones = {
        front: 'aetheria',
        left: 'sekar-kedaton',
        right: 'ranah-cinta',
        rotate: true,
      };

      const saved = await service.saveHeroShowcase(draft, superAdminUser);
      expect(saved.phones).toEqual({
        front: 'aetheria',
        left: 'sekar-kedaton',
        right: '',
        rotate: true,
      });

      const pub = await service.getPublicHeroShowcase();
      expect(pub.data.phones).toEqual({
        front: 'aetheria',
        left: 'sekar-kedaton',
        right: '',
        rotate: true,
      });
    });
  });
});
