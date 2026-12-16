import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { put, del, head, BlobNotFoundError } from '@vercel/blob';

export function warnIfVercelBlobMissingOnStartup(
  logger: Pick<Logger, 'warn'>,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const isVercelActive =
    Boolean(env.VERCEL && String(env.VERCEL).trim() !== '') &&
    String(env.VERCEL).trim() !== '0' &&
    String(env.VERCEL).trim().toLowerCase() !== 'false';
  const hasBlobToken = Boolean(
    env.BLOB_READ_WRITE_TOKEN && env.BLOB_READ_WRITE_TOKEN.trim() !== '',
  );

  if (isVercelActive && !hasBlobToken) {
    logger.warn(
      'CRITICAL WARNING: VERCEL environment is active but BLOB_READ_WRITE_TOKEN is empty! Media written to /tmp is ephemeral and will be lost in production.',
    );
    return true;
  }
  return false;
}

/** The stored object definitely does not exist (as opposed to storage being unreachable). */
export class StoredObjectNotFoundError extends Error {
  constructor(key: string) {
    super(`Stored size unavailable: no stored object for key ${key}`);
    this.name = 'StoredObjectNotFoundError';
  }
}

@Injectable()
export class MediaStorageService {
  private readonly logger = new Logger(MediaStorageService.name);
  private readonly storageRoot: string;
  private readonly isBlobConfigured: boolean;
  private readonly blobToken?: string;

  constructor() {
    this.blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
    this.isBlobConfigured = Boolean(this.blobToken);

    warnIfVercelBlobMissingOnStartup(this.logger, process.env);

    // Read at construction, after ConfigModule has loaded .env.
    const storagePath = process.env.MEDIA_STORAGE_PATH;
    const defaultDir = process.env.VERCEL
      ? path.resolve('/tmp', 'storage/media')
      : path.resolve(process.cwd(), 'storage/media');
    this.storageRoot = storagePath ? path.resolve(storagePath) : defaultDir;

    // Ensure directory exists (ignore read-only FS errors in serverless environments)
    try {
      if (!fs.existsSync(this.storageRoot)) {
        fs.mkdirSync(this.storageRoot, { recursive: true });
      }
    } catch {
      // Handled gracefully at write/read time with DB fallback
    }

    if (this.isBlobConfigured) {
      this.logger.log(
        'Vercel Blob storage driver initialized for persistent media.',
      );
    } else {
      this.logger.log(
        `Local disk storage driver initialized at: ${this.storageRoot}`,
      );
    }
  }

  isBlob(): boolean {
    return this.isBlobConfigured;
  }

  async getPublicBlobUrl(key: string): Promise<string | null> {
    if (!this.isBlobConfigured) return null;
    try {
      const blobMeta = await head(key, { token: this.blobToken });
      return blobMeta?.url || null;
    } catch {
      return null;
    }
  }

  generateKey(ext: string): string {
    const uuid = crypto.randomUUID();
    return `media/${uuid}.${ext}`;
  }

  resolvePath(key: string): string {
    // Normalize and resolve the absolute target path
    const target = path.resolve(this.storageRoot, key);
    const relative = path.relative(this.storageRoot, target);

    // Path containment check (security critical)
    if (
      relative.startsWith('..') ||
      path.isAbsolute(relative) ||
      relative === ''
    ) {
      throw new InternalServerErrorException(
        'Invalid storage key or path containment failure',
      );
    }

    return target;
  }

  async writeFile(key: string, buffer: Buffer): Promise<void> {
    await this.writeFileWithResult(key, buffer);
  }

  async writeFileWithResult(
    key: string,
    buffer: Buffer,
  ): Promise<{ blobUrl: string | null }> {
    const target = this.resolvePath(key);
    const dir = path.dirname(target);
    let blobUrl: string | null = null;

    try {
      if (!fs.existsSync(dir)) {
        await fs.promises.mkdir(dir, { recursive: true });
      }
      await fs.promises.writeFile(target, buffer);
    } catch (err) {
      // In serverless if disk write fails, throw only if blob is not configured
      if (!this.isBlobConfigured) throw err;
    }

    if (this.isBlobConfigured) {
      try {
        const result = await put(key, buffer, {
          access: 'public',
          addRandomSuffix: false,
          token: this.blobToken,
        });
        blobUrl = result?.url || null;
        this.logger.debug(`File persisted to Vercel Blob: ${key}`);
      } catch (blobErr) {
        this.logger.error(`Vercel Blob put failed for ${key}:`, blobErr);
        if (!fs.existsSync(target)) {
          throw new InternalServerErrorException(
            'Failed to write media to permanent storage',
          );
        }
      }
    }

    return { blobUrl };
  }

  async deleteFile(key: string): Promise<void> {
    const target = this.resolvePath(key);

    try {
      if (fs.existsSync(target)) {
        await fs.promises.unlink(target);
      }
    } catch (error: unknown) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== 'ENOENT') {
        this.logger.warn(
          `Failed to unlink local file ${target}: ${err.message}`,
        );
      }
    }

    if (this.isBlobConfigured) {
      try {
        await del(key, { token: this.blobToken });
      } catch (blobErr) {
        this.logger.warn(`Vercel Blob delete failed for ${key}:`, blobErr);
      }
    }
  }

  async ensureFileLocal(key: string): Promise<string> {
    const target = this.resolvePath(key);
    if (fs.existsSync(target)) {
      return target;
    }

    if (this.isBlobConfigured) {
      try {
        const blobMeta = await head(key, { token: this.blobToken });
        if (blobMeta?.downloadUrl) {
          const resp = await fetch(blobMeta.downloadUrl);
          if (resp.ok) {
            const arrayBuf = await resp.arrayBuffer();
            const buf = Buffer.from(arrayBuf);
            const dir = path.dirname(target);
            if (!fs.existsSync(dir)) {
              await fs.promises.mkdir(dir, { recursive: true });
            }
            await fs.promises.writeFile(target, buf);
            this.logger.debug(
              `Rehydrated missing local file from Vercel Blob: ${key}`,
            );
            return target;
          }
        }
      } catch (blobErr) {
        this.logger.debug(
          `Could not rehydrate from Vercel Blob for key ${key}: ${blobErr}`,
        );
      }
    }

    return target;
  }

  async getFileStat(key: string): Promise<fs.Stats> {
    await this.ensureFileLocal(key);
    const target = this.resolvePath(key);
    return fs.promises.stat(target);
  }

  /**
   * Returns a stored file's size without downloading it: the local file's
   * size when present, otherwise the Blob metadata size. Throws when neither
   * is available.
   */
  /**
   * Byte size of a stored object. Throws StoredObjectNotFoundError only when the object is
   * definitely gone (local ENOENT with Blob off, or Blob reports not found); any other
   * failure throws a generic error so callers can refuse instead of guessing.
   */
  async getStoredSize(key: string): Promise<number> {
    const target = this.resolvePath(key);
    let localMissing = false;
    try {
      return (await fs.promises.stat(target)).size;
    } catch (error) {
      localMissing = (error as NodeJS.ErrnoException)?.code === 'ENOENT';
    }
    if (this.isBlobConfigured) {
      let blobMeta: Awaited<ReturnType<typeof head>>;
      try {
        blobMeta = await head(key, { token: this.blobToken });
      } catch (error) {
        if (error instanceof BlobNotFoundError) {
          throw new StoredObjectNotFoundError(key);
        }
        throw error;
      }
      if (typeof blobMeta?.size === 'number') return blobMeta.size;
    } else if (localMissing) {
      throw new StoredObjectNotFoundError(key);
    }
    throw new Error(`Stored size unavailable for key: ${key}`);
  }

  createReadStream(
    key: string,
    options?: { start?: number; end?: number },
  ): fs.ReadStream {
    const target = this.resolvePath(key);
    return fs.createReadStream(target, options);
  }
}
