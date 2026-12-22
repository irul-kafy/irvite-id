import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import { put, del, head, copy, BlobNotFoundError } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';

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

/**
 * Public Blob base URL for a read-write token shaped
 * `vercel_blob_rw_<storeId>_<secret>`, parsed the way @vercel/blob does
 * (`token.split('_')[3]`). Undefined when the token has another shape.
 */
export function blobBaseUrlFromToken(
  token: string | undefined,
): string | undefined {
  if (!token?.startsWith('vercel_blob_rw_')) return undefined;
  const storeId = token.split('_')[3];
  if (!storeId || !/^[A-Za-z0-9]+$/.test(storeId)) return undefined;
  return `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com`;
}

const READ_FIRST_BYTES_TIMEOUT_MS = 15_000;
const BLOB_HEAD_TIMEOUT_MS = 5_000;
const BLOB_FETCH_TIMEOUT_MS = 10_000;
const PUBLIC_BLOB_HOST_SUFFIX = '.public.blob.vercel-storage.com';
const STORAGE_UNAVAILABLE_MESSAGE = 'Storage is temporarily unavailable';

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
  private readonly publicBaseUrl?: string;

  constructor() {
    this.blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
    this.isBlobConfigured = Boolean(this.blobToken);
    const rawBaseUrl = process.env.BLOB_PUBLIC_BASE_URL?.trim();
    this.publicBaseUrl = rawBaseUrl
      ? rawBaseUrl.replace(/\/+$/, '')
      : blobBaseUrlFromToken(this.blobToken);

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

  get blobEnabled(): boolean {
    return this.isBlobConfigured;
  }

  async publicUrl(key: string): Promise<string> {
    this.resolvePath(key);
    const baseUrl =
      process.env.BLOB_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') ||
      this.publicBaseUrl;
    if (baseUrl) {
      return `${baseUrl}/${key.replace(/^\/+/, '')}`;
    }

    // No cache: a key deleted elsewhere must not keep resolving here.
    let blobMeta: Awaited<ReturnType<typeof head>>;
    try {
      blobMeta = await head(key, { token: this.blobToken });
    } catch (error) {
      if (error instanceof BlobNotFoundError) {
        throw new StoredObjectNotFoundError(key);
      }
      throw error;
    }
    if (!blobMeta?.url) {
      throw new StoredObjectNotFoundError(key);
    }
    return blobMeta.url;
  }

  /**
   * Public Blob URL a guest request may be redirected to, or null when the caller must use
   * the local/DB fallback (Blob off, or no such object). Only answers with a URL when Blob
   * itself confirms the object exists under exactly this key and is served from a public
   * host, so a private object or a different key is never exposed. Throws a neutral 503
   * when Blob cannot be reached.
   */
  async resolvePublicBlobUrl(key: string): Promise<string | null> {
    this.resolvePath(key);
    if (!this.isBlobConfigured) return null;

    let blobMeta: Awaited<ReturnType<typeof head>>;
    try {
      blobMeta = await head(key, {
        token: this.blobToken,
        abortSignal: AbortSignal.timeout(BLOB_HEAD_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof BlobNotFoundError) return null;
      this.logger.warn(
        `Blob head failed while resolving a public URL for ${key}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE_MESSAGE);
    }

    const expectedPath = key.replace(/^\/+/, '');
    const actualPath = (blobMeta?.pathname ?? '').replace(/^\/+/, '');
    if (!blobMeta?.url || actualPath !== expectedPath) return null;
    return this.isPublicBlobUrl(blobMeta.url) ? blobMeta.url : null;
  }

  private isPublicBlobUrl(rawUrl: string): boolean {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return false;
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    if (parsed.hostname.toLowerCase().endsWith(PUBLIC_BLOB_HOST_SUFFIX)) {
      return true;
    }
    const base = process.env.BLOB_PUBLIC_BASE_URL?.trim();
    if (!base) return false;
    try {
      return parsed.origin === new URL(base).origin;
    } catch {
      return false;
    }
  }

  async readFirstBytes(key: string, count: number): Promise<Buffer> {
    const target = this.resolvePath(key);
    if (!this.isBlobConfigured) {
      let handle: fs.promises.FileHandle | undefined;
      try {
        handle = await fs.promises.open(target, 'r');
        const buf = Buffer.alloc(count);
        const { bytesRead } = await handle.read(buf, 0, count, 0);
        return buf.subarray(0, bytesRead);
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
          throw new StoredObjectNotFoundError(key);
        }
        throw error;
      } finally {
        await handle?.close();
      }
    }

    const url = await this.publicUrl(key);
    // A hanging CDN response must not hold a registration until the platform kills it.
    const signal = AbortSignal.timeout(READ_FIRST_BYTES_TIMEOUT_MS);
    try {
      return await this.readBlobHeader(url, key, count, signal);
    } catch (error) {
      if (signal.aborted) {
        this.logger.warn(
          `Timed out after ${READ_FIRST_BYTES_TIMEOUT_MS} ms reading the header of ${key}`,
        );
        throw new ServiceUnavailableException(STORAGE_UNAVAILABLE_MESSAGE);
      }
      throw error;
    }
  }

  private async readBlobHeader(
    url: string,
    key: string,
    count: number,
    signal: AbortSignal,
  ): Promise<Buffer> {
    const resp = await fetch(url, {
      headers: { Range: `bytes=0-${Math.max(0, count - 1)}` },
      signal,
    });
    if (resp.status === 404) {
      throw new StoredObjectNotFoundError(key);
    }
    if (!resp.ok) {
      throw new Error(
        `Failed to read object header for ${key}: HTTP ${resp.status}`,
      );
    }
    if (!resp.body) {
      return Buffer.from(await resp.arrayBuffer()).subarray(0, count);
    }
    // Read only what is needed: a server that ignores Range would otherwise send the
    // whole object (up to 30 MB) into memory.
    const reader = resp.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      while (total < count) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        total += value.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    return Buffer.concat(chunks).subarray(0, count);
  }

  async copyObject(fromKey: string, toKey: string): Promise<void> {
    const fromTarget = this.resolvePath(fromKey);
    const toTarget = this.resolvePath(toKey);
    if (this.isBlobConfigured) {
      try {
        await copy(fromKey, toKey, {
          access: 'public',
          addRandomSuffix: false,
          token: this.blobToken,
        });
        return;
      } catch (error) {
        if (error instanceof BlobNotFoundError) {
          throw new StoredObjectNotFoundError(fromKey);
        }
        throw error;
      }
    }

    try {
      const dir = path.dirname(toTarget);
      if (!fs.existsSync(dir)) {
        await fs.promises.mkdir(dir, { recursive: true });
      }
      await fs.promises.copyFile(fromTarget, toTarget);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new StoredObjectNotFoundError(fromKey);
      }
      throw error;
    }
  }

  async createClientUploadToken(
    key: string,
    contentType: string,
    maxBytes: number,
  ): Promise<string> {
    this.resolvePath(key);
    return generateClientTokenFromReadWriteToken({
      token: this.blobToken,
      pathname: key,
      allowedContentTypes: [contentType],
      maximumSizeInBytes: maxBytes,
      addRandomSuffix: false,
      validUntil: Date.now() + 60 * 60 * 1000,
    });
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
        const blobMeta = await head(key, {
          token: this.blobToken,
          abortSignal: AbortSignal.timeout(BLOB_HEAD_TIMEOUT_MS),
        });
        if (blobMeta?.downloadUrl) {
          const resp = await fetch(blobMeta.downloadUrl, {
            signal: AbortSignal.timeout(BLOB_FETCH_TIMEOUT_MS),
          });
          if (resp.ok && resp.body) {
            await this.streamToFile(resp.body, target);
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

  /**
   * Streams a download to disk through a temp file, so a concurrent reader never sees a
   * half-written file and a failed download leaves nothing behind.
   */
  private async streamToFile(
    body: ReadableStream<Uint8Array>,
    target: string,
  ): Promise<void> {
    const dir = path.dirname(target);
    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
    }
    const partial = `${target}.${crypto.randomUUID()}.part`;
    try {
      await pipeline(
        Readable.fromWeb(body as NodeWebReadableStream<Uint8Array>),
        fs.createWriteStream(partial),
      );
      await fs.promises.rename(partial, target);
    } catch (error) {
      await fs.promises.rm(partial, { force: true }).catch(() => undefined);
      throw error;
    }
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
