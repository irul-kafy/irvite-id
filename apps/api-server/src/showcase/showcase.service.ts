import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { Prisma, Role } from 'database';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import { detectSignature } from '../media/media-signature';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  createDefaultHeroShowcaseConfig,
  normalizeHeroShowcaseConfig,
  toPublicHeroShowcaseResponse,
  validateAndNormalizeHeroShowcaseConfig,
  type HeroShowcaseConfigData,
  type PublicHeroShowcaseResponse,
} from './showcase.config';

export const MAX_SHOWCASE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const SHOWCASE_ENTITY_TYPE = 'HERO_SHOWCASE';
export const SHOWCASE_ENTITY_ID = 'GLOBAL';
export const SHOWCASE_FALLBACK_LOG_ACTION = 'HERO_SHOWCASE_CONFIG';
export const SHOWCASE_ASSET_ENTITY_TYPE = 'SHOWCASE_ASSET';
export const SHOWCASE_ASSET_FALLBACK_ACTION = 'SHOWCASE_ASSET_FALLBACK';

export type ShowcaseLoadSource = 'database' | 'cache' | 'default';

@Injectable()
export class ShowcaseService {
  private readonly logger = new Logger(ShowcaseService.name);
  private cache: {
    config: HeroShowcaseConfigData;
    fetchedAt: number;
  } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  resetCache(): void {
    this.cache = null;
  }

  private assertSuperAdmin(user?: AuthenticatedUser | null): void {
    if (!user || user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang memiliki izin mengelola Showcase Landing Page.',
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

  private rethrowFriendlyDbError(err: unknown): never {
    if (this.isMissingTableError(err)) {
      throw new ServiceUnavailableException(
        'Tabel database Showcase belum disinkronisasi. Jalankan: node scripts/schema-sync.cjs --apply',
      );
    }
    throw err;
  }

  async loadHeroShowcaseWithSource(options?: {
    bypassCache?: boolean;
  }): Promise<{
    config: HeroShowcaseConfigData;
    source: ShowcaseLoadSource;
  }> {
    const now = Date.now();
    if (
      !options?.bypassCache &&
      this.cache &&
      now - this.cache.fetchedAt < 5_000
    ) {
      return { config: this.cache.config, source: 'cache' };
    }

    if (typeof this.prisma?.heroShowcaseConfig?.findFirst === 'function') {
      try {
        const latest = await this.prisma.heroShowcaseConfig.findFirst({
          orderBy: [{ version: 'desc' }, { createdAt: 'desc' }],
        });
        if (latest?.config) {
          const normalized = normalizeHeroShowcaseConfig(latest.config);
          const hydrated: HeroShowcaseConfigData = {
            ...normalized,
            version:
              typeof latest.version === 'number'
                ? latest.version
                : normalized.version,
            updatedAt:
              normalized.updatedAt ||
              (latest.createdAt instanceof Date
                ? latest.createdAt.toISOString()
                : undefined),
          };
          this.cache = { config: hydrated, fetchedAt: now };
          return { config: hydrated, source: 'database' };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[Showcase] Gagal membaca hero_showcase_configs dari database: ${msg}`,
        );
      }
    }

    // Fallback storage: activity_logs (ensures zero-downtime operation before schema-sync --apply)
    if (typeof this.prisma?.activityLog?.findFirst === 'function') {
      try {
        const latestLog = await this.prisma.activityLog.findFirst({
          where: {
            action: SHOWCASE_FALLBACK_LOG_ACTION,
            entityType: SHOWCASE_ENTITY_TYPE,
            entityId: SHOWCASE_ENTITY_ID,
          },
          orderBy: { createdAt: 'desc' },
        });
        if (latestLog?.metadata) {
          const normalized = normalizeHeroShowcaseConfig(latestLog.metadata);
          const hydrated: HeroShowcaseConfigData = {
            ...normalized,
            updatedAt:
              normalized.updatedAt ||
              (latestLog.createdAt instanceof Date
                ? latestLog.createdAt.toISOString()
                : undefined),
          };
          this.cache = { config: hydrated, fetchedAt: now };
          return { config: hydrated, source: 'database' };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[Showcase] Gagal membaca fallback showcase dari activity_logs: ${msg}`,
        );
      }
    }

    if (this.cache?.config) {
      return { config: this.cache.config, source: 'cache' };
    }

    return { config: createDefaultHeroShowcaseConfig(), source: 'default' };
  }

  async getPublicHeroShowcase(): Promise<{
    data: PublicHeroShowcaseResponse;
    source: ShowcaseLoadSource;
  }> {
    const { config, source } = await this.loadHeroShowcaseWithSource();
    return {
      data: toPublicHeroShowcaseResponse(config),
      source,
    };
  }

  async getAdminHeroShowcase(user: AuthenticatedUser): Promise<{
    config: HeroShowcaseConfigData;
    source: ShowcaseLoadSource;
  }> {
    this.assertSuperAdmin(user);
    return this.loadHeroShowcaseWithSource({ bypassCache: true });
  }

  async saveHeroShowcase(
    rawConfig: unknown,
    user: AuthenticatedUser,
  ): Promise<HeroShowcaseConfigData> {
    this.assertSuperAdmin(user);

    if (typeof this.prisma?.heroShowcaseConfig?.create !== 'function') {
      throw new InternalServerErrorException(
        'Model database hero_showcase_configs tidak tersedia.',
      );
    }

    const validated = validateAndNormalizeHeroShowcaseConfig(rawConfig);

    let nextVersion = 1;
    if (typeof this.prisma.heroShowcaseConfig.findFirst === 'function') {
      try {
        const latest = await this.prisma.heroShowcaseConfig.findFirst({
          orderBy: [{ version: 'desc' }, { createdAt: 'desc' }],
          select: { version: true },
        });
        if (typeof latest?.version === 'number') {
          nextVersion = latest.version + 1;
        }
      } catch {
        if (typeof this.prisma.activityLog?.findFirst === 'function') {
          const prevLog = await this.prisma.activityLog
            .findFirst({
              where: {
                action: SHOWCASE_FALLBACK_LOG_ACTION,
                entityType: SHOWCASE_ENTITY_TYPE,
                entityId: SHOWCASE_ENTITY_ID,
              },
              orderBy: { createdAt: 'desc' },
            })
            .catch(() => null);
          const prevVer =
            prevLog?.metadata && typeof prevLog.metadata === 'object'
              ? Number((prevLog.metadata as { version?: unknown }).version)
              : NaN;
          nextVersion = Number.isFinite(prevVer) ? prevVer + 1 : 1;
        }
      }
    }

    const savedConfig: HeroShowcaseConfigData = {
      ...validated,
      version: nextVersion,
      updatedAt: new Date().toISOString(),
    };

    try {
      await this.prisma.heroShowcaseConfig.create({
        data: {
          version: nextVersion,
          config: savedConfig as unknown as Prisma.InputJsonValue,
          createdBy: user.id ?? null,
        },
      });
    } catch (err: unknown) {
      if (
        this.isMissingTableError(err) &&
        typeof this.prisma.activityLog?.create === 'function'
      ) {
        this.logger.warn(
          '[Showcase] Tabel hero_showcase_configs belum disinkronisasi, menyimpan ke fallback activity_logs.',
        );
        await this.prisma.activityLog.create({
          data: {
            actorUserId: user.id ?? null,
            actorRole: user.role ?? Role.SUPER_ADMIN,
            action: SHOWCASE_FALLBACK_LOG_ACTION,
            entityType: SHOWCASE_ENTITY_TYPE,
            entityId: SHOWCASE_ENTITY_ID,
            metadata: savedConfig as unknown as Prisma.InputJsonValue,
          },
        });
      } else {
        this.rethrowFriendlyDbError(err);
      }
    }

    this.cache = {
      config: savedConfig,
      fetchedAt: Date.now(),
    };

    await this.recordAuditLog(user, 'HERO_SHOWCASE_UPDATED', {
      version: nextVersion,
      totalSlides: savedConfig.slides.length,
      activeSlides: savedConfig.slides.filter((s) => s.isActive).length,
      autoSlideMs: savedConfig.autoSlideMs,
    });

    return savedConfig;
  }

  async resetHeroShowcase(
    user: AuthenticatedUser,
  ): Promise<HeroShowcaseConfigData> {
    this.assertSuperAdmin(user);
    const defaults = createDefaultHeroShowcaseConfig();
    const saved = await this.saveHeroShowcase(defaults, user);
    await this.recordAuditLog(user, 'HERO_SHOWCASE_RESET', {
      version: saved.version,
    });
    return saved;
  }

  async uploadShowcaseImage(
    file: Express.Multer.File | undefined,
    user: AuthenticatedUser,
  ): Promise<{
    assetId: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
  }> {
    this.assertSuperAdmin(user);

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File gambar wajib diunggah.');
    }

    if (file.buffer.length > MAX_SHOWCASE_IMAGE_BYTES) {
      throw new PayloadTooLargeException(
        'Ukuran gambar melebihi batas maksimal 2 MB.',
      );
    }

    const detected = detectSignature(file.buffer);
    if (!detected || !['PNG', 'JPEG', 'WEBP'].includes(detected.kind)) {
      throw new BadRequestException(
        'Format file tidak didukung. Gunakan gambar PNG, JPG, atau WebP.',
      );
    }

    if (typeof this.prisma?.heroShowcaseAsset?.create !== 'function') {
      throw new InternalServerErrorException(
        'Model database hero_showcase_assets tidak tersedia.',
      );
    }

    const assetId = randomUUID();
    const storageKey = `showcase/${assetId}.${detected.extension}`;
    const isBlobActive =
      typeof this.storage?.isBlob === 'function' && this.storage.isBlob();

    let wroteToStorage = false;
    let directBlobUrl: string | null = null;
    if (typeof this.storage?.writeFileWithResult === 'function') {
      try {
        const res = await this.storage.writeFileWithResult(
          storageKey,
          file.buffer,
        );
        wroteToStorage = true;
        directBlobUrl = res?.blobUrl ?? null;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[Showcase] Penyimpanan eksternal dilewati untuk ${storageKey}, menggunakan fallback DB: ${msg}`,
        );
      }
    } else if (typeof this.storage?.writeFile === 'function') {
      try {
        await this.storage.writeFile(storageKey, file.buffer);
        wroteToStorage = true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[Showcase] Penyimpanan lokal dilewati untuk ${storageKey}, menggunakan fallback DB: ${msg}`,
        );
      }
    }

    try {
      await this.prisma.heroShowcaseAsset.create({
        data: {
          id: assetId,
          storageKey,
          mimeType: detected.mime,
          sizeBytes: file.buffer.length,
          data: directBlobUrl ? null : file.buffer,
          createdBy: user.id ?? null,
        },
      });
    } catch (dbErr) {
      if (directBlobUrl) {
        await this.recordAuditLog(user, 'HERO_SHOWCASE_ASSET_UPLOADED', {
          assetId,
          mimeType: detected.mime,
          sizeBytes: file.buffer.length,
          storage: 'vercel-blob-fallback',
        });
        return {
          assetId,
          url: directBlobUrl,
          mimeType: detected.mime,
          sizeBytes: file.buffer.length,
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
          await this.recordAuditLog(user, 'HERO_SHOWCASE_ASSET_UPLOADED', {
            assetId,
            mimeType: detected.mime,
            sizeBytes: file.buffer.length,
            storage: 'vercel-blob-fallback',
          });
          return {
            assetId,
            url: blobUrl,
            mimeType: detected.mime,
            sizeBytes: file.buffer.length,
          };
        }
      }
      if (
        this.isMissingTableError(dbErr) &&
        typeof this.prisma?.activityLog?.create === 'function'
      ) {
        try {
          await this.prisma.activityLog.create({
            data: {
              actorUserId: user.id ?? null,
              actorRole: user.role ?? Role.SUPER_ADMIN,
              action: SHOWCASE_ASSET_FALLBACK_ACTION,
              entityType: SHOWCASE_ASSET_ENTITY_TYPE,
              entityId: assetId,
              metadata: {
                storageKey,
                mimeType: detected.mime,
                sizeBytes: file.buffer.length,
                base64: file.buffer.toString('base64'),
              },
            },
          });
          return {
            assetId,
            url: `/showcase/assets/${assetId}/file`,
            mimeType: detected.mime,
            sizeBytes: file.buffer.length,
          };
        } catch (fallbackErr: unknown) {
          const fallbackMsg =
            fallbackErr instanceof Error
              ? fallbackErr.message
              : String(fallbackErr);
          this.logger.warn(
            `[Showcase] Fallback activity_logs aset gagal: ${fallbackMsg}`,
          );
        }
      }
      if (wroteToStorage && typeof this.storage?.deleteFile === 'function') {
        await this.storage.deleteFile(storageKey).catch(() => undefined);
      }
      this.rethrowFriendlyDbError(dbErr);
    }

    const url = `/showcase/assets/${assetId}/file`;
    await this.recordAuditLog(user, 'HERO_SHOWCASE_ASSET_UPLOADED', {
      assetId,
      mimeType: detected.mime,
      sizeBytes: file.buffer.length,
    });

    return {
      assetId,
      url,
      mimeType: detected.mime,
      sizeBytes: file.buffer.length,
    };
  }

  /**
   * Hero asset delivery. With Blob active the guest is redirected to the public Blob
   * object, so neither the DB data column nor the file passes through the function. The
   * MediumBlob `data` column is read only on the DB fallback path.
   */
  async getShowcaseAssetFile(
    assetId: string,
  ): Promise<
    | { stream: Readable; size: number; mimeType: string }
    | { redirectUrl: string; mimeType: string }
  > {
    let asset: {
      storageKey: string;
      mimeType: string;
      sizeBytes: number;
    } | null = null;

    if (typeof this.prisma?.heroShowcaseAsset?.findUnique === 'function') {
      try {
        asset = await this.prisma.heroShowcaseAsset.findUnique({
          where: { id: assetId },
          select: {
            storageKey: true,
            mimeType: true,
            sizeBytes: true,
          },
        });
      } catch (err: unknown) {
        if (!this.isMissingTableError(err)) {
          throw err;
        }
      }
    }

    if (asset) {
      if (
        typeof this.storage?.isBlob === 'function' &&
        this.storage.isBlob() &&
        typeof this.storage.resolvePublicBlobUrl === 'function'
      ) {
        let redirectUrl: string | null = null;
        try {
          redirectUrl = await this.storage.resolvePublicBlobUrl(
            asset.storageKey,
          );
        } catch (err: unknown) {
          // Blob unreachable or timed out: fall through to the local file / DB copy.
          if (!(err instanceof ServiceUnavailableException)) throw err;
        }
        if (redirectUrl) {
          return { redirectUrl, mimeType: asset.mimeType };
        }
      }

      if (
        typeof this.storage?.getFileStat === 'function' &&
        typeof this.storage?.createReadStream === 'function'
      ) {
        const stat = await this.storage
          .getFileStat(asset.storageKey)
          .catch(() => null);
        if (stat) {
          return {
            stream: this.storage.createReadStream(asset.storageKey),
            size: stat.size,
            mimeType: asset.mimeType,
          };
        }
      }

      const withData = await this.prisma.heroShowcaseAsset.findUnique({
        where: { id: assetId },
        select: { data: true },
      });
      if (withData?.data && withData.data.length > 0) {
        const buf = Buffer.from(withData.data);
        return {
          stream: Readable.from(buf),
          size: buf.length,
          mimeType: asset.mimeType,
        };
      }
    }

    if (typeof this.prisma?.activityLog?.findFirst === 'function') {
      const fallback = await this.prisma.activityLog
        .findFirst({
          where: {
            action: SHOWCASE_ASSET_FALLBACK_ACTION,
            entityType: SHOWCASE_ASSET_ENTITY_TYPE,
            entityId: assetId,
          },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => null);
      if (fallback?.metadata && typeof fallback.metadata === 'object') {
        const meta = fallback.metadata as Record<string, unknown>;
        const base64 = typeof meta.base64 === 'string' ? meta.base64 : '';
        const mimeType =
          typeof meta.mimeType === 'string'
            ? meta.mimeType
            : 'application/octet-stream';
        if (base64) {
          const buf = Buffer.from(base64, 'base64');
          if (buf.length > 0) {
            return {
              stream: Readable.from(buf),
              size: buf.length,
              mimeType,
            };
          }
        }
      }
    }

    throw new NotFoundException('Showcase asset not found');
  }

  private async recordAuditLog(
    user: AuthenticatedUser,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    if (typeof this.prisma?.activityLog?.create !== 'function') return;
    try {
      await this.prisma.activityLog.create({
        data: {
          actorUserId: user.id ?? null,
          actorRole: user.role ?? Role.SUPER_ADMIN,
          action,
          entityType: SHOWCASE_ENTITY_TYPE,
          entityId: SHOWCASE_ENTITY_ID,
          metadata: metadata as Prisma.InputJsonValue,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[Showcase] Gagal mencatat audit log (${action}): ${msg}`,
      );
    }
  }
}
