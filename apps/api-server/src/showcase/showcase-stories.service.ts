import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma, Role } from 'database';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import { detectSignature } from '../media/media-signature';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  SHOWCASE_ASSET_ENTITY_TYPE,
  SHOWCASE_ASSET_FALLBACK_ACTION,
} from './showcase.service';

export const MAX_STORY_MEDIA_BYTES = 4 * 1024 * 1024; // 4 MB (under Vercel 4.5 MB body limit)
export const MAX_PORTAL_REVIEW_PHOTO_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_SHOWCASE_TESTIMONIALS = 30;

export const TESTIMONIAL_ENTITY_TYPE = 'SHOWCASE_TESTIMONIALS';
export const TESTIMONIAL_ENTITY_ID = 'GLOBAL';
export const TESTIMONIAL_FALLBACK_ACTION = 'SHOWCASE_TESTIMONIALS_CONFIG';

export const CLIENT_REVIEW_ENTITY_TYPE = 'CLIENT_REVIEW';
export const CLIENT_REVIEW_UPSERT_ACTION = 'CLIENT_REVIEW_UPSERT';
export const CLIENT_REVIEW_DELETED_ACTION = 'CLIENT_REVIEW_DELETED';

export type StoryMediaType = 'none' | 'image' | 'video';

export interface ShowcaseTestimonialItem {
  id: string;
  isActive: boolean;
  order: number;
  coupleNames: string;
  subtitle: string;
  quote: string;
  mediaType: StoryMediaType;
  imageUrl?: string;
  videoUrl?: string;
  posterUrl?: string;
}

export interface ShowcaseTestimonialsConfigData {
  version: number;
  items: ShowcaseTestimonialItem[];
  updatedAt?: string;
}

export interface AdminClientReviewItem {
  id: string;
  eventId: string | null;
  coupleName: string;
  eventDate: string;
  location: string | null;
  rating: number;
  comment: string;
  photoUrl: string | null;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicStoryItem {
  id: string;
  sourceType: 'TESTIMONIAL' | 'CLIENT_REVIEW';
  coupleNames: string;
  subtitle: string;
  quote: string;
  rating: number | null;
  mediaType: StoryMediaType;
  imageUrl?: string | null;
  videoUrl?: string | null;
  posterUrl?: string | null;
  createdAt?: string;
}

export interface PublicStoriesResponse {
  summary: {
    totalCount: number;
    reviewCount: number;
    averageRating: number | null;
  };
  items: PublicStoryItem[];
}

export interface PortalReviewState {
  isEventCompleted: boolean;
  lockedCoupleName: string;
  lockedEventDate: string;
  lockedLocation: string | null;
  existingReview: {
    id: string;
    rating: number;
    comment: string;
    photoUrl: string | null;
    isVisible: boolean;
    createdAt: string;
  } | null;
}

const INDO_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function cleanEventTitleForCoupleName(rawTitle: string): string {
  const cleaned = (rawTitle || '')
    .replace(/\s*\((?:Draf Klien|PENGAJUAN KLIEN)\s*#[A-Za-z0-9-]+\)/gi, '')
    .trim();
  return cleaned || (rawTitle || '').trim() || 'Pasangan Bahagia';
}

export function extractShortLocation(
  locationDetails?: string | null,
): string | null {
  if (!locationDetails || typeof locationDetails !== 'string') return null;
  const firstLine = locationDetails.split(/\r?\n/)[0]?.trim() || '';
  if (!firstLine) return null;
  const parts = firstLine
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const candidate = parts[parts.length - 1] || parts[0] || '';
  return candidate.slice(0, 60) || null;
}

export function formatIndonesianWeddingSubtitle(
  eventDate: Date | string,
  location?: string | null,
): string {
  const d = eventDate instanceof Date ? eventDate : new Date(eventDate);
  if (isNaN(d.getTime())) {
    return location ? location : 'Pernikahan';
  }
  const day = d.getUTCDate();
  const month = INDO_SHORT_MONTHS[d.getUTCMonth()] || 'Jan';
  const year = d.getUTCFullYear();
  const dateLabel = `${day} ${month} ${year}`;
  if (location && location.trim()) {
    return `${location.trim()} · ${dateLabel}`;
  }
  return dateLabel;
}

export function isSafeStoryAssetOrExternalUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (
    trimmed.startsWith('/showcase/assets/') ||
    trimmed.startsWith('/templates/')
  ) {
    return !trimmed.includes('..') && !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafePortalReviewPhotoUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.startsWith('/showcase/assets/')) {
    return (
      !trimmed.includes('..') &&
      /^\/showcase\/assets\/[0-9a-fA-F-]{36}\/file$/.test(trimmed)
    );
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.blob.vercel-storage.com')
    );
  } catch {
    return false;
  }
}

export function createDefaultTestimonialsConfig(): ShowcaseTestimonialsConfigData {
  return {
    version: 1,
    items: [
      {
        id: 'default-rania-aditya',
        isActive: true,
        order: 0,
        coupleNames: 'Rania & Aditya',
        subtitle: 'Bandung · 2026',
        quote:
          'Yang kami terima bukan hanya undangan yang cantik. Alurnya rapi, respons timnya cepat, dan semua tamu bisa menggunakannya tanpa bingung.',
        mediaType: 'none',
      },
    ],
  };
}

export function normalizeTestimonialsConfig(
  raw: unknown,
): ShowcaseTestimonialsConfigData {
  const defaults = createDefaultTestimonialsConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const version = Number.isFinite(Number(obj.version))
    ? Math.max(1, Math.round(Number(obj.version)))
    : 1;

  if (!Array.isArray(obj.items)) {
    return { ...defaults, version };
  }

  const normalizedItems: ShowcaseTestimonialItem[] = obj.items
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object' && !Array.isArray(item)),
    )
    .slice(0, MAX_SHOWCASE_TESTIMONIALS)
    .map((item, idx) => {
      const rawType = item.mediaType;
      const mediaType: StoryMediaType =
        rawType === 'image' || rawType === 'video' ? rawType : 'none';
      const imageUrl = isSafeStoryAssetOrExternalUrl(item.imageUrl)
        ? item.imageUrl.trim()
        : undefined;
      const videoUrl = isSafeStoryAssetOrExternalUrl(item.videoUrl)
        ? item.videoUrl.trim()
        : undefined;
      const posterUrl = isSafeStoryAssetOrExternalUrl(item.posterUrl)
        ? item.posterUrl.trim()
        : undefined;

      return {
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 80)
            : `t-${idx + 1}`,
        isActive: item.isActive !== false,
        order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx,
        coupleNames:
          typeof item.coupleNames === 'string' && item.coupleNames.trim()
            ? item.coupleNames.trim().slice(0, 120)
            : `Pasangan #${idx + 1}`,
        subtitle:
          typeof item.subtitle === 'string'
            ? item.subtitle.trim().slice(0, 120)
            : '',
        quote:
          typeof item.quote === 'string' && item.quote.trim()
            ? item.quote.trim().slice(0, 800)
            : '',
        mediaType,
        ...(imageUrl ? { imageUrl } : {}),
        ...(videoUrl ? { videoUrl } : {}),
        ...(posterUrl ? { posterUrl } : {}),
      };
    })
    .filter((item) => item.quote.length > 0)
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));

  return {
    version,
    items: normalizedItems,
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt
      ? { updatedAt: obj.updatedAt }
      : {}),
  };
}

export function validateAndNormalizeTestimonialsConfig(
  raw: unknown,
): ShowcaseTestimonialsConfigData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('Format konfigurasi testimoni tidak valid.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new BadRequestException('Daftar items testimoni harus berupa array.');
  }
  if (obj.items.length > MAX_SHOWCASE_TESTIMONIALS) {
    throw new BadRequestException(
      `Maksimal jumlah testimoni adalah ${MAX_SHOWCASE_TESTIMONIALS} item.`,
    );
  }

  for (let i = 0; i < obj.items.length; i++) {
    const entry: unknown = obj.items[i];
    const label = `Testimoni #${i + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new BadRequestException(`${label}: Format item tidak valid.`);
    }
    const it = entry as Record<string, unknown>;
    if (typeof it.coupleNames !== 'string' || !it.coupleNames.trim()) {
      throw new BadRequestException(`${label}: Nama pasangan wajib diisi.`);
    }
    if (typeof it.quote !== 'string' || it.quote.trim().length < 5) {
      throw new BadRequestException(
        `${label}: Kutipan testimoni minimal 5 karakter.`,
      );
    }
    if (it.mediaType === 'image') {
      if (!isSafeStoryAssetOrExternalUrl(it.imageUrl)) {
        throw new BadRequestException(
          `${label}: Foto testimoni wajib diunggah atau diisi URL yang valid.`,
        );
      }
    } else if (it.mediaType === 'video') {
      if (!isSafeStoryAssetOrExternalUrl(it.videoUrl)) {
        throw new BadRequestException(
          `${label}: Video testimoni wajib diunggah (MP4) atau diisi link YouTube/URL video yang valid.`,
        );
      }
      if (
        typeof it.posterUrl === 'string' &&
        it.posterUrl.trim() !== '' &&
        !isSafeStoryAssetOrExternalUrl(it.posterUrl)
      ) {
        throw new BadRequestException(
          `${label}: URL cover/poster video tidak valid.`,
        );
      }
    }
  }

  return normalizeTestimonialsConfig(raw);
}

@Injectable()
export class ShowcaseStoriesService {
  private readonly logger = new Logger(ShowcaseStoriesService.name);
  private publicCache: {
    data: PublicStoriesResponse;
    fetchedAt: number;
  } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  invalidateCache(): void {
    this.publicCache = null;
  }

  private assertSuperAdmin(user?: AuthenticatedUser | null): void {
    if (!user || user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang memiliki izin mengelola Testimoni & Ulasan.',
      );
    }
  }

  private isMissingTableError(err: unknown): boolean {
    const code =
      err && typeof err === 'object' ? (err as { code?: string }).code : '';
    const msg = err instanceof Error ? err.message : String(err);
    return (
      code === 'P2021' ||
      code === 'P2010' ||
      /doesn'?t exist|does not exist|no such table|ER_NO_SUCH_TABLE/i.test(msg)
    );
  }

  private toIsoString(val: Date | string | null | undefined): string {
    if (val instanceof Date && !isNaN(val.getTime())) {
      return val.toISOString();
    }
    if (typeof val === 'string' && val.trim()) {
      const parsed = new Date(val);
      return isNaN(parsed.getTime()) ? val : parsed.toISOString();
    }
    return new Date().toISOString();
  }

  // ── 1. Curated Testimonials Persistence ──────────────────────────────────────

  async loadTestimonialsConfig(): Promise<ShowcaseTestimonialsConfigData> {
    if (
      typeof this.prisma?.showcaseTestimonialConfig?.findFirst === 'function'
    ) {
      try {
        const latest = await this.prisma.showcaseTestimonialConfig.findFirst({
          orderBy: [{ version: 'desc' }, { createdAt: 'desc' }],
        });
        if (latest?.config) {
          const normalized = normalizeTestimonialsConfig(latest.config);
          return {
            ...normalized,
            version:
              typeof latest.version === 'number'
                ? latest.version
                : normalized.version,
            updatedAt:
              latest.createdAt instanceof Date
                ? latest.createdAt.toISOString()
                : normalized.updatedAt,
          };
        }
      } catch (err: unknown) {
        if (!this.isMissingTableError(err)) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `[ShowcaseStories] Gagal membaca showcase_testimonial_configs: ${msg}`,
          );
        }
      }
    }

    if (typeof this.prisma?.activityLog?.findFirst === 'function') {
      try {
        const fallback = await this.prisma.activityLog.findFirst({
          where: {
            action: TESTIMONIAL_FALLBACK_ACTION,
            entityType: TESTIMONIAL_ENTITY_TYPE,
            entityId: TESTIMONIAL_ENTITY_ID,
          },
          orderBy: { createdAt: 'desc' },
        });
        if (fallback?.metadata) {
          return normalizeTestimonialsConfig(fallback.metadata);
        }
      } catch {
        // Fallback to defaults
      }
    }

    return createDefaultTestimonialsConfig();
  }

  async saveTestimonialsConfig(
    rawConfig: unknown,
    user: AuthenticatedUser,
  ): Promise<ShowcaseTestimonialsConfigData> {
    this.assertSuperAdmin(user);
    const validated = validateAndNormalizeTestimonialsConfig(rawConfig);
    const current = await this.loadTestimonialsConfig();
    const nextVersion = current.version + 1;

    const savedConfig: ShowcaseTestimonialsConfigData = {
      ...validated,
      version: nextVersion,
      updatedAt: new Date().toISOString(),
    };

    let savedInPrimary = false;
    if (typeof this.prisma?.showcaseTestimonialConfig?.create === 'function') {
      try {
        await this.prisma.showcaseTestimonialConfig.create({
          data: {
            version: nextVersion,
            config: savedConfig as unknown as Prisma.InputJsonValue,
            createdBy: user.id ?? null,
          },
        });
        savedInPrimary = true;
      } catch (err: unknown) {
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }

    if (
      !savedInPrimary &&
      typeof this.prisma?.activityLog?.create === 'function'
    ) {
      await this.prisma.activityLog.create({
        data: {
          actorUserId: user.id ?? null,
          actorRole: user.role ?? Role.SUPER_ADMIN,
          action: TESTIMONIAL_FALLBACK_ACTION,
          entityType: TESTIMONIAL_ENTITY_TYPE,
          entityId: TESTIMONIAL_ENTITY_ID,
          metadata: savedConfig as unknown as Prisma.InputJsonValue,
        },
      });
    }

    this.invalidateCache();
    await this.recordAudit(
      user.id,
      user.role,
      'SHOWCASE_TESTIMONIALS_UPDATED',
      {
        version: nextVersion,
        totalItems: savedConfig.items.length,
        activeItems: savedConfig.items.filter((t) => t.isActive).length,
      },
    );

    return savedConfig;
  }

  // ── 2. Media Upload (Admin Photo/Video & Portal Review Photo) ────────────────

  private async persistAssetBuffer(
    buffer: Buffer,
    mimeType: string,
    extension: string,
    createdBy: string | null,
  ): Promise<{
    assetId: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
  }> {
    const assetId = randomUUID();
    const storageKey = `showcase/${assetId}.${extension}`;
    const isBlobActive =
      typeof this.storage?.isBlob === 'function' && this.storage.isBlob();

    let wroteToStorage = false;
    let directBlobUrl: string | null = null;
    if (typeof this.storage?.writeFileWithResult === 'function') {
      try {
        const res = await this.storage.writeFileWithResult(storageKey, buffer);
        wroteToStorage = true;
        directBlobUrl = res?.blobUrl ?? null;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[ShowcaseStories] Penyimpanan eksternal dilewati (${storageKey}): ${msg}`,
        );
      }
    } else if (typeof this.storage?.writeFile === 'function') {
      try {
        await this.storage.writeFile(storageKey, buffer);
        wroteToStorage = true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[ShowcaseStories] Local storage write dilewati (${storageKey}): ${msg}`,
        );
      }
    }

    if (typeof this.prisma?.heroShowcaseAsset?.create === 'function') {
      try {
        await this.prisma.heroShowcaseAsset.create({
          data: {
            id: assetId,
            storageKey,
            mimeType,
            sizeBytes: buffer.length,
            data: directBlobUrl ? null : buffer,
            createdBy,
          },
        });
        return {
          assetId,
          url: directBlobUrl || `/showcase/assets/${assetId}/file`,
          mimeType,
          sizeBytes: buffer.length,
        };
      } catch (dbErr: unknown) {
        if (directBlobUrl) {
          return {
            assetId,
            url: directBlobUrl,
            mimeType,
            sizeBytes: buffer.length,
          };
        }
        if (
          this.isMissingTableError(dbErr) &&
          wroteToStorage &&
          isBlobActive &&
          typeof this.storage?.getPublicBlobUrl === 'function'
        ) {
          const blobUrl = await this.storage.getPublicBlobUrl(storageKey);
          if (blobUrl) {
            return {
              assetId,
              url: blobUrl,
              mimeType,
              sizeBytes: buffer.length,
            };
          }
        }
        if (!this.isMissingTableError(dbErr)) {
          if (
            wroteToStorage &&
            typeof this.storage?.deleteFile === 'function'
          ) {
            await this.storage.deleteFile(storageKey).catch(() => undefined);
          }
          const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
          this.logger.error(
            `[ShowcaseStories] Gagal menyimpan hero_showcase_assets (${assetId}): ${msg}`,
          );
          throw new ServiceUnavailableException(
            'Gagal menyimpan file ke database media.',
          );
        }
      }
    }

    if (directBlobUrl) {
      return {
        assetId,
        url: directBlobUrl,
        mimeType,
        sizeBytes: buffer.length,
      };
    }

    if (typeof this.prisma?.activityLog?.create === 'function') {
      try {
        await this.prisma.activityLog.create({
          data: {
            actorUserId: createdBy,
            actorRole: createdBy ? Role.SUPER_ADMIN : null,
            action: SHOWCASE_ASSET_FALLBACK_ACTION,
            entityType: SHOWCASE_ASSET_ENTITY_TYPE,
            entityId: assetId,
            metadata: {
              storageKey,
              mimeType,
              sizeBytes: buffer.length,
              base64: buffer.toString('base64'),
            },
          },
        });
        return {
          assetId,
          url: `/showcase/assets/${assetId}/file`,
          mimeType,
          sizeBytes: buffer.length,
        };
      } catch (fallbackErr: unknown) {
        if (wroteToStorage && typeof this.storage?.deleteFile === 'function') {
          await this.storage.deleteFile(storageKey).catch(() => undefined);
        }
        const msg =
          fallbackErr instanceof Error
            ? fallbackErr.message
            : String(fallbackErr);
        this.logger.error(
          `[ShowcaseStories] Fallback activity_logs aset gagal (${assetId}): ${msg}`,
        );
        throw new PayloadTooLargeException(
          'Ukuran file terlalu besar untuk penyimpanan sementara. Kompres file di bawah 1,5 MB atau aktifkan Vercel Blob.',
        );
      }
    }

    if (wroteToStorage && typeof this.storage?.deleteFile === 'function') {
      await this.storage.deleteFile(storageKey).catch(() => undefined);
    }
    throw new InternalServerErrorException(
      'Penyimpanan aset showcase belum tersedia.',
    );
  }

  async uploadAdminStoryMedia(
    file: Express.Multer.File | undefined,
    user: AuthenticatedUser,
  ): Promise<{
    assetId: string;
    url: string;
    mimeType: string;
    mediaType: 'image' | 'video';
    sizeBytes: number;
  }> {
    this.assertSuperAdmin(user);

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File foto atau video wajib diunggah.');
    }

    if (file.buffer.length > MAX_STORY_MEDIA_BYTES) {
      throw new PayloadTooLargeException(
        'Ukuran file melebihi batas maksimal 4 MB. Untuk video berukuran besar, gunakan opsi Link YouTube/Video.',
      );
    }

    const detected = detectSignature(file.buffer);
    if (!detected || !['PNG', 'JPEG', 'WEBP', 'MP4'].includes(detected.kind)) {
      throw new BadRequestException(
        'Format file tidak didukung. Gunakan foto (JPG, PNG, WebP) atau video MP4.',
      );
    }

    const stored = await this.persistAssetBuffer(
      file.buffer,
      detected.mime,
      detected.extension,
      user.id ?? null,
    );

    const mediaType: 'image' | 'video' =
      detected.kind === 'MP4' ? 'video' : 'image';

    await this.recordAudit(
      user.id,
      user.role,
      'SHOWCASE_STORY_MEDIA_UPLOADED',
      {
        assetId: stored.assetId,
        mimeType: stored.mimeType,
        mediaType,
        sizeBytes: stored.sizeBytes,
      },
    );

    return {
      ...stored,
      mediaType,
    };
  }

  async uploadPortalReviewPhoto(
    file: Express.Multer.File | undefined,
    eventId: string,
  ): Promise<{
    assetId: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
  }> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File foto wajib dipilih.');
    }

    if (file.buffer.length > MAX_PORTAL_REVIEW_PHOTO_BYTES) {
      throw new PayloadTooLargeException('Ukuran foto ulasan maksimal 3 MB.');
    }

    const detected = detectSignature(file.buffer);
    if (!detected || !['PNG', 'JPEG', 'WEBP'].includes(detected.kind)) {
      throw new BadRequestException(
        'Ulasan klien hanya mendukung foto berformat JPG, PNG, atau WebP (video tidak didukung).',
      );
    }

    const stored = await this.persistAssetBuffer(
      file.buffer,
      detected.mime,
      detected.extension,
      null,
    );

    await this.recordAudit(null, null, 'PORTAL_REVIEW_PHOTO_UPLOADED', {
      eventId,
      assetId: stored.assetId,
      sizeBytes: stored.sizeBytes,
    });

    return stored;
  }

  // ── 3. Client Portal Reviews (Primary DB + Zero-Downtime Fallback) ───────────

  private async loadFallbackClientReviews(): Promise<AdminClientReviewItem[]> {
    if (typeof this.prisma?.activityLog?.findMany !== 'function') {
      return [];
    }
    try {
      const logs = await this.prisma.activityLog.findMany({
        where: {
          entityType: CLIENT_REVIEW_ENTITY_TYPE,
          action: {
            in: [CLIENT_REVIEW_UPSERT_ACTION, CLIENT_REVIEW_DELETED_ACTION],
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      const byId = new Map<string, AdminClientReviewItem>();
      for (const log of logs) {
        const id = log.entityId;
        if (!id) continue;
        if (log.action === CLIENT_REVIEW_DELETED_ACTION) {
          byId.delete(id);
          continue;
        }
        if (log.metadata && typeof log.metadata === 'object') {
          const meta = log.metadata as Record<string, unknown>;
          byId.set(id, {
            id,
            eventId:
              typeof meta.eventId === 'string'
                ? meta.eventId
                : (log.eventId ?? null),
            coupleName:
              typeof meta.coupleName === 'string'
                ? meta.coupleName
                : 'Pasangan Bahagia',
            eventDate: this.toIsoString(meta.eventDate as string | undefined),
            location: typeof meta.location === 'string' ? meta.location : null,
            rating: Math.max(
              1,
              Math.min(5, Math.round(Number(meta.rating) || 5)),
            ),
            comment: typeof meta.comment === 'string' ? meta.comment : '',
            photoUrl: typeof meta.photoUrl === 'string' ? meta.photoUrl : null,
            isVisible: meta.isVisible !== false,
            createdAt: this.toIsoString(
              (meta.createdAt as string | undefined) ?? log.createdAt,
            ),
            updatedAt: this.toIsoString(log.createdAt),
          });
        }
      }

      return Array.from(byId.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    } catch {
      return [];
    }
  }

  async listAllClientReviews(): Promise<AdminClientReviewItem[]> {
    if (typeof this.prisma?.clientReview?.findMany === 'function') {
      try {
        const rows = await this.prisma.clientReview.findMany({
          orderBy: { createdAt: 'desc' },
        });
        return rows.map((r) => ({
          id: r.id,
          eventId: r.eventId ?? null,
          coupleName: r.coupleName,
          eventDate: this.toIsoString(r.eventDate),
          location: r.location ?? null,
          rating: r.rating,
          comment: r.comment,
          photoUrl: r.photoUrl ?? null,
          isVisible: r.isVisible,
          createdAt: this.toIsoString(r.createdAt),
          updatedAt: this.toIsoString(r.updatedAt),
        }));
      } catch (err: unknown) {
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }
    return this.loadFallbackClientReviews();
  }

  async findClientReviewByEventId(
    eventId: string,
  ): Promise<AdminClientReviewItem | null> {
    if (typeof this.prisma?.clientReview?.findUnique === 'function') {
      try {
        const r = await this.prisma.clientReview.findUnique({
          where: { eventId },
        });
        if (!r) return null;
        return {
          id: r.id,
          eventId: r.eventId ?? null,
          coupleName: r.coupleName,
          eventDate: this.toIsoString(r.eventDate),
          location: r.location ?? null,
          rating: r.rating,
          comment: r.comment,
          photoUrl: r.photoUrl ?? null,
          isVisible: r.isVisible,
          createdAt: this.toIsoString(r.createdAt),
          updatedAt: this.toIsoString(r.updatedAt),
        };
      } catch (err: unknown) {
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }

    const fallbackList = await this.loadFallbackClientReviews();
    return fallbackList.find((r) => r.eventId === eventId) ?? null;
  }

  async getEventReviewState(event: {
    id: string;
    title: string;
    eventDate: Date | string;
    locationDetails?: string | null;
  }): Promise<PortalReviewState> {
    const existing = await this.findClientReviewByEventId(event.id);
    const eventDateObj =
      event.eventDate instanceof Date
        ? event.eventDate
        : new Date(event.eventDate);
    const isEventCompleted =
      !isNaN(eventDateObj.getTime()) && eventDateObj.getTime() <= Date.now();

    return {
      isEventCompleted,
      lockedCoupleName: cleanEventTitleForCoupleName(event.title),
      lockedEventDate: this.toIsoString(event.eventDate),
      lockedLocation: extractShortLocation(event.locationDetails),
      existingReview: existing
        ? {
            id: existing.id,
            rating: existing.rating,
            comment: existing.comment,
            photoUrl: existing.photoUrl,
            isVisible: existing.isVisible,
            createdAt: existing.createdAt,
          }
        : null,
    };
  }

  async submitPortalReview(
    event: {
      id: string;
      title: string;
      eventDate: Date | string;
      locationDetails?: string | null;
    },
    input: {
      rating: number;
      comment: string;
      photoUrl?: string | null;
    },
  ): Promise<AdminClientReviewItem> {
    const rating = Math.round(Number(input.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException(
        'Rating bintang harus bernilai 1 sampai 5.',
      );
    }

    const comment = (input.comment || '').trim();
    if (comment.length < 5) {
      throw new BadRequestException('Teks ulasan minimal 5 karakter.');
    }
    if (comment.length > 800) {
      throw new BadRequestException('Teks ulasan maksimal 800 karakter.');
    }

    let safePhotoUrl: string | null = null;
    if (input.photoUrl && input.photoUrl.trim() !== '') {
      if (!isSafePortalReviewPhotoUrl(input.photoUrl)) {
        throw new BadRequestException(
          'URL foto ulasan tidak valid. Unggah foto melalui formulir ulasan.',
        );
      }
      safePhotoUrl = input.photoUrl.trim();
    }

    const existing = await this.findClientReviewByEventId(event.id);
    if (existing) {
      throw new ConflictException(
        'Ulasan untuk acara ini sudah pernah dikirim sebelumnya.',
      );
    }

    const coupleName = cleanEventTitleForCoupleName(event.title);
    const eventDateObj =
      event.eventDate instanceof Date
        ? event.eventDate
        : new Date(event.eventDate);
    const safeEventDate = isNaN(eventDateObj.getTime())
      ? new Date()
      : eventDateObj;
    const location = extractShortLocation(event.locationDetails);

    if (typeof this.prisma?.clientReview?.create === 'function') {
      try {
        const created = await this.prisma.clientReview.create({
          data: {
            eventId: event.id,
            coupleName,
            eventDate: safeEventDate,
            location,
            rating,
            comment,
            photoUrl: safePhotoUrl,
            isVisible: true,
          },
        });
        this.invalidateCache();
        return {
          id: created.id,
          eventId: created.eventId ?? null,
          coupleName: created.coupleName,
          eventDate: this.toIsoString(created.eventDate),
          location: created.location ?? null,
          rating: created.rating,
          comment: created.comment,
          photoUrl: created.photoUrl ?? null,
          isVisible: created.isVisible,
          createdAt: this.toIsoString(created.createdAt),
          updatedAt: this.toIsoString(created.updatedAt),
        };
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          (err as { code?: string }).code === 'P2002'
        ) {
          throw new ConflictException(
            'Ulasan untuk acara ini sudah pernah dikirim sebelumnya.',
          );
        }
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }

    // Fallback to activity_logs if client_reviews table not yet migrated
    const fallbackId = randomUUID();
    const nowIso = new Date().toISOString();
    const item: AdminClientReviewItem = {
      id: fallbackId,
      eventId: event.id,
      coupleName,
      eventDate: safeEventDate.toISOString(),
      location,
      rating,
      comment,
      photoUrl: safePhotoUrl,
      isVisible: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (typeof this.prisma?.activityLog?.create === 'function') {
      await this.prisma.activityLog.create({
        data: {
          action: CLIENT_REVIEW_UPSERT_ACTION,
          entityType: CLIENT_REVIEW_ENTITY_TYPE,
          entityId: fallbackId,
          eventId: event.id,
          metadata: item as unknown as Prisma.InputJsonValue,
        },
      });
    }

    this.invalidateCache();
    return item;
  }

  async setClientReviewVisibility(
    reviewId: string,
    isVisible: boolean,
    user: AuthenticatedUser,
  ): Promise<AdminClientReviewItem> {
    this.assertSuperAdmin(user);

    if (typeof this.prisma?.clientReview?.update === 'function') {
      try {
        const updated = await this.prisma.clientReview.update({
          where: { id: reviewId },
          data: { isVisible },
        });
        this.invalidateCache();
        await this.recordAudit(
          user.id,
          user.role,
          'CLIENT_REVIEW_VISIBILITY_UPDATED',
          { reviewId, isVisible },
        );
        return {
          id: updated.id,
          eventId: updated.eventId ?? null,
          coupleName: updated.coupleName,
          eventDate: this.toIsoString(updated.eventDate),
          location: updated.location ?? null,
          rating: updated.rating,
          comment: updated.comment,
          photoUrl: updated.photoUrl ?? null,
          isVisible: updated.isVisible,
          createdAt: this.toIsoString(updated.createdAt),
          updatedAt: this.toIsoString(updated.updatedAt),
        };
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          (err as { code?: string }).code === 'P2025'
        ) {
          throw new NotFoundException('Ulasan klien tidak ditemukan.');
        }
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }

    const fallbackList = await this.loadFallbackClientReviews();
    const target = fallbackList.find((r) => r.id === reviewId);
    if (!target) {
      throw new NotFoundException('Ulasan klien tidak ditemukan.');
    }
    const updatedItem: AdminClientReviewItem = {
      ...target,
      isVisible,
      updatedAt: new Date().toISOString(),
    };
    if (typeof this.prisma?.activityLog?.create === 'function') {
      await this.prisma.activityLog.create({
        data: {
          actorUserId: user.id ?? null,
          actorRole: user.role ?? Role.SUPER_ADMIN,
          action: CLIENT_REVIEW_UPSERT_ACTION,
          entityType: CLIENT_REVIEW_ENTITY_TYPE,
          entityId: reviewId,
          eventId: target.eventId,
          metadata: updatedItem as unknown as Prisma.InputJsonValue,
        },
      });
    }
    this.invalidateCache();
    return updatedItem;
  }

  async deleteClientReview(
    reviewId: string,
    user: AuthenticatedUser,
  ): Promise<{ deleted: boolean }> {
    this.assertSuperAdmin(user);

    if (typeof this.prisma?.clientReview?.delete === 'function') {
      try {
        await this.prisma.clientReview.delete({
          where: { id: reviewId },
        });
        this.invalidateCache();
        await this.recordAudit(user.id, user.role, 'CLIENT_REVIEW_DELETED', {
          reviewId,
        });
        return { deleted: true };
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          (err as { code?: string }).code === 'P2025'
        ) {
          throw new NotFoundException('Ulasan klien tidak ditemukan.');
        }
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }

    const fallbackList = await this.loadFallbackClientReviews();
    const target = fallbackList.find((r) => r.id === reviewId);
    if (!target) {
      throw new NotFoundException('Ulasan klien tidak ditemukan.');
    }
    if (typeof this.prisma?.activityLog?.create === 'function') {
      await this.prisma.activityLog.create({
        data: {
          actorUserId: user.id ?? null,
          actorRole: user.role ?? Role.SUPER_ADMIN,
          action: CLIENT_REVIEW_DELETED_ACTION,
          entityType: CLIENT_REVIEW_ENTITY_TYPE,
          entityId: reviewId,
        },
      });
    }
    this.invalidateCache();
    return { deleted: true };
  }

  // ── 4. Admin & Public Combined Feed ──────────────────────────────────────────

  async getAdminStories(user: AuthenticatedUser): Promise<{
    testimonialsConfig: ShowcaseTestimonialsConfigData;
    clientReviews: AdminClientReviewItem[];
  }> {
    this.assertSuperAdmin(user);
    const [testimonialsConfig, clientReviews] = await Promise.all([
      this.loadTestimonialsConfig(),
      this.listAllClientReviews(),
    ]);
    return { testimonialsConfig, clientReviews };
  }

  async getPublicStories(): Promise<PublicStoriesResponse> {
    const now = Date.now();
    if (this.publicCache && now - this.publicCache.fetchedAt < 5_000) {
      return this.publicCache.data;
    }

    const [testimonialsConfig, allReviews] = await Promise.all([
      this.loadTestimonialsConfig(),
      this.listAllClientReviews(),
    ]);

    const activeTestimonials: PublicStoryItem[] = testimonialsConfig.items
      .filter((t) => t.isActive)
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
        id: `testimonial-${t.id}`,
        sourceType: 'TESTIMONIAL' as const,
        coupleNames: t.coupleNames,
        subtitle: t.subtitle,
        quote: t.quote,
        rating: null,
        mediaType: t.mediaType,
        imageUrl: t.mediaType === 'image' ? (t.imageUrl ?? null) : null,
        videoUrl: t.mediaType === 'video' ? (t.videoUrl ?? null) : null,
        posterUrl: t.mediaType === 'video' ? (t.posterUrl ?? null) : null,
      }));

    const visibleReviews = allReviews.filter((r) => r.isVisible);
    const reviewItems: PublicStoryItem[] = visibleReviews.map((r) => ({
      id: `review-${r.id}`,
      sourceType: 'CLIENT_REVIEW' as const,
      coupleNames: r.coupleName,
      subtitle: formatIndonesianWeddingSubtitle(r.eventDate, r.location),
      quote: r.comment,
      rating: r.rating,
      mediaType: r.photoUrl ? ('image' as const) : ('none' as const),
      imageUrl: r.photoUrl ?? null,
      videoUrl: null,
      posterUrl: null,
      createdAt: r.createdAt,
    }));

    const reviewCount = visibleReviews.length;
    const averageRating =
      reviewCount > 0
        ? Math.round(
            (visibleReviews.reduce((acc, r) => acc + r.rating, 0) /
              reviewCount) *
              10,
          ) / 10
        : null;

    const items = [...activeTestimonials, ...reviewItems];
    const response: PublicStoriesResponse = {
      summary: {
        totalCount: items.length,
        reviewCount,
        averageRating,
      },
      items,
    };

    this.publicCache = {
      data: response,
      fetchedAt: now,
    };

    return response;
  }

  private async recordAudit(
    actorUserId: string | null | undefined,
    actorRole: Role | null | undefined,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    if (typeof this.prisma?.activityLog?.create !== 'function') return;
    try {
      await this.prisma.activityLog.create({
        data: {
          actorUserId: actorUserId ?? null,
          actorRole: actorRole ?? null,
          action,
          entityType: TESTIMONIAL_ENTITY_TYPE,
          entityId: TESTIMONIAL_ENTITY_ID,
          metadata: metadata as Prisma.InputJsonValue,
        },
      });
    } catch {
      // Non-blocking audit
    }
  }
}
