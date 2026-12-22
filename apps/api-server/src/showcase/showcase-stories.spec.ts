import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from 'database';
import { ShowcaseStoriesService } from './showcase-stories.service';
import { ShowcaseService } from './showcase.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import type { PrismaService } from '../database/prisma.service';
import type { MediaStorageService } from '../media/media-storage.service';

const superAdmin: AuthenticatedUser = {
  id: 'sa-1',
  email: 'owner@irvite.id',
  role: Role.SUPER_ADMIN,
};

const regularAdmin: AuthenticatedUser = {
  id: 'adm-1',
  email: 'pic@irvite.id',
  role: Role.ADMIN,
};

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const VALID_MP4 = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32,
]);

describe('ShowcaseStoriesService (Testimonials + Client Portal Reviews)', () => {
  let service: ShowcaseStoriesService;
  let mockPrisma: {
    showcaseTestimonialConfig: {
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    clientReview: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    heroShowcaseAsset: {
      create: jest.Mock;
    };
    activityLog: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
    };
  };
  let mockStorage: {
    isBlob: jest.Mock;
    writeFile: jest.Mock;
    deleteFile: jest.Mock;
  };

  beforeEach(() => {
    mockPrisma = {
      showcaseTestimonialConfig: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'tcfg-1', version: 2 }),
      },
      clientReview: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      heroShowcaseAsset: {
        create: jest.fn().mockResolvedValue({ id: 'asset-1' }),
      },
      activityLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
    };

    mockStorage = {
      isBlob: jest.fn().mockReturnValue(false),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };

    service = new ShowcaseStoriesService(
      mockPrisma as unknown as PrismaService,
      mockStorage as unknown as MediaStorageService,
    );
  });

  it('saves curated testimonials with photo and video (MP4/YouTube) for SUPER_ADMIN and blocks ADMIN', async () => {
    await expect(
      service.saveTestimonialsConfig({ items: [] }, regularAdmin),
    ).rejects.toThrow(ForbiddenException);

    const saved = await service.saveTestimonialsConfig(
      {
        items: [
          {
            id: 't1',
            isActive: true,
            order: 0,
            coupleNames: 'Nadia & Reza',
            subtitle: 'Jakarta · 2026',
            quote: 'Undangan digitalnya sangat elegan dan tamu mudah RSVP!',
            mediaType: 'video',
            videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          },
          {
            id: 't2',
            isActive: true,
            order: 1,
            coupleNames: 'Sinta & Bima',
            subtitle: 'Surabaya · 2026',
            quote: 'Tim Irvite responsif banget dari awal sampai hari-H.',
            mediaType: 'image',
            imageUrl:
              '/showcase/assets/11111111-1111-4111-8111-111111111111/file',
          },
        ],
      },
      superAdmin,
    );

    expect(saved.items).toHaveLength(2);
    expect(saved.items[0]?.mediaType).toBe('video');
    expect(saved.items[1]?.mediaType).toBe('image');
  });

  it('allows SUPER_ADMIN to upload both image and MP4 video for testimonials, while rejecting MP4 in portal review photo upload', async () => {
    const mp4Upload = await service.uploadAdminStoryMedia(
      { buffer: VALID_MP4 } as Express.Multer.File,
      superAdmin,
    );
    expect(mp4Upload.mediaType).toBe('video');
    expect(mp4Upload.mimeType).toBe('video/mp4');

    // Client portal review photo must reject MP4 video
    await expect(
      service.uploadPortalReviewPhoto(
        { buffer: VALID_MP4 } as Express.Multer.File,
        'evt-1',
      ),
    ).rejects.toThrow(BadRequestException);

    // Client portal review photo accepts PNG image
    const pngUpload = await service.uploadPortalReviewPhoto(
      { buffer: VALID_PNG } as Express.Multer.File,
      'evt-1',
    );
    expect(pngUpload.mimeType).toBe('image/png');
  });

  it('locks coupleName and eventDate from Event, auto-publishes (isVisible=true), and enforces 1 review per event', async () => {
    const now = new Date('2026-12-03T06:00:00Z');
    mockPrisma.clientReview.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({
          id: 'rev-1',
          ...data,
          createdAt: now,
          updatedAt: now,
        }),
    );

    const created = await service.submitPortalReview(
      {
        id: 'evt-123',
        title: 'Dinda & Raka (Draf Klien #IRV-99AA11)',
        eventDate: new Date('2026-11-20T09:00:00Z'),
        locationDetails: 'Grand Ballroom, Bandung',
      },
      {
        rating: 5,
        comment: 'Pelayanan mantap dan QR check-in hari-H lancar banget!',
        photoUrl: '/showcase/assets/22222222-2222-4222-8222-222222222222/file',
      },
    );

    expect(created.coupleName).toBe('Dinda & Raka');
    expect(created.eventDate).toBe('2026-11-20T09:00:00.000Z');
    expect(created.location).toBe('Bandung');
    expect(created.isVisible).toBe(true);

    // Second submission for same event is rejected with ConflictException
    mockPrisma.clientReview.findUnique.mockResolvedValue(created);
    await expect(
      service.submitPortalReview(
        {
          id: 'evt-123',
          title: 'Dinda & Raka',
          eventDate: new Date('2026-11-20T09:00:00Z'),
        },
        { rating: 4, comment: 'Coba kirim ulang' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('combines curated testimonials and visible client reviews with averageRating in getPublicStories()', async () => {
    mockPrisma.clientReview.findMany.mockResolvedValue([
      {
        id: 'rev-1',
        eventId: 'evt-1',
        coupleName: 'Alya & Dimas',
        eventDate: new Date('2026-10-12T08:00:00Z'),
        location: 'Jakarta',
        rating: 5,
        comment: 'Sangat puas!',
        photoUrl: null,
        isVisible: true,
        createdAt: new Date('2026-10-13T10:00:00Z'),
        updatedAt: new Date('2026-10-13T10:00:00Z'),
      },
      {
        id: 'rev-2',
        eventId: 'evt-2',
        coupleName: 'Hidden Couple',
        eventDate: new Date('2026-10-15T08:00:00Z'),
        location: 'Bogor',
        rating: 2,
        comment: 'Disembunyikan admin',
        photoUrl: null,
        isVisible: false,
        createdAt: new Date('2026-10-16T10:00:00Z'),
        updatedAt: new Date('2026-10-16T10:00:00Z'),
      },
    ]);

    const feed = await service.getPublicStories();
    expect(feed.summary.reviewCount).toBe(1);
    expect(feed.summary.averageRating).toBe(5);
    // 1 default curated testimonial + 1 visible client review
    expect(feed.items).toHaveLength(2);
    expect(feed.items[0]?.sourceType).toBe('TESTIMONIAL');
    expect(feed.items[1]?.sourceType).toBe('CLIENT_REVIEW');
    expect(feed.items[1]?.subtitle).toContain('Jakarta');
  });

  it('falls back cleanly to activity_logs when hero_showcase_assets table is missing (P2021) and serves asset back via ShowcaseService', async () => {
    mockPrisma.heroShowcaseAsset.create.mockRejectedValueOnce(
      Object.assign(new Error("Table 'hero_showcase_assets' doesn't exist"), {
        code: 'P2021',
      }),
    );

    const uploaded = await service.uploadPortalReviewPhoto(
      { buffer: VALID_PNG } as Express.Multer.File,
      'evt-1',
    );
    expect(uploaded.url).toMatch(/^\/showcase\/assets\/[0-9a-f-]{36}\/file$/);
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SHOWCASE_ASSET_FALLBACK',
          entityType: 'SHOWCASE_ASSET',
          entityId: uploaded.assetId,
        }) as unknown,
      }),
    );

    const showcaseService = new ShowcaseService(
      {
        heroShowcaseAsset: {
          findUnique: jest
            .fn()
            .mockRejectedValueOnce(
              Object.assign(
                new Error("Table 'hero_showcase_assets' doesn't exist"),
                { code: 'P2021' },
              ),
            ),
        },
        activityLog: {
          findFirst: jest.fn().mockResolvedValueOnce({
            metadata: {
              mimeType: 'image/png',
              sizeBytes: VALID_PNG.length,
              base64: VALID_PNG.toString('base64'),
            },
          }),
        },
      } as unknown as PrismaService,
      {} as unknown as MediaStorageService,
    );

    const served = await showcaseService.getShowcaseAssetFile(uploaded.assetId);
    if ('redirectUrl' in served) throw new Error('expected a stream');
    expect(served.mimeType).toBe('image/png');
    expect(served.size).toBe(VALID_PNG.length);
  });
});
