import { put as vercelBlobPut } from '@vercel/blob/client';
import type { PackageAssetSlot } from './template-package';
import { friendlyPackageError } from './package-assets';

const MULTIPART_THRESHOLD_BYTES = 5 * 1024 * 1024;
const MAX_CONCURRENT_UPLOADS = 3;

export type UploadItem = {
  fieldName: string;
  slot: PackageAssetSlot;
  order: number;
  blob: Blob;
  name?: string;
  sourceAssetId?: string;
};

export type StagedRefJson = {
  fieldName: string;
  slot: PackageAssetSlot;
  order: number;
} & ({ ticket: string } | { sourceAssetId: string });

export type StagedResult =
  | { mode: 'direct' }
  | { mode: 'blob'; refs: StagedRefJson[] };

export type StageDeps = {
  fetch?: typeof fetch;
  put?: typeof vercelBlobPut;
};

export class AssetUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssetUploadError';
  }
}

/** The tickets route answered 401: callers log the user out like any other 401. */
export class AssetUploadUnauthorizedError extends AssetUploadError {
  constructor() {
    super('Sesi login berakhir. Silakan masuk lagi.');
    this.name = 'AssetUploadUnauthorizedError';
  }
}

/**
 * Tickets of files already put to Blob in this save session, so a retry after a network
 * failure does not upload them again. A ticket is bound to (templateId, slot, order), so
 * the cache is scoped by those too: a package upload (duplicate, templateId null) never
 * reuses a ticket bound to the edited template, and a renumbered image uploads again.
 */
export class StagedUploadCache {
  private readonly byScope = new Map<string, Map<Blob, string>>();

  private static scope(templateId: string | undefined, slot: PackageAssetSlot, order: number): string {
    return `${templateId ?? 'package'}|${slot}|${order}`;
  }

  get(templateId: string | undefined, slot: PackageAssetSlot, order: number, blob: Blob): string | undefined {
    return this.byScope.get(StagedUploadCache.scope(templateId, slot, order))?.get(blob);
  }

  set(templateId: string | undefined, slot: PackageAssetSlot, order: number, blob: Blob, ticket: string): void {
    const key = StagedUploadCache.scope(templateId, slot, order);
    let entries = this.byScope.get(key);
    if (!entries) {
      entries = new Map();
      this.byScope.set(key, entries);
    }
    entries.set(blob, ticket);
  }

  clear(): void {
    this.byScope.clear();
  }
}

/**
 * Sends the registration request. Any HTTP answer clears the cache: on failure the server
 * deletes the staged keys (or refuses them as already registered), on success they are
 * stored, so a cached ticket would point at a deleted or already-used file. Only a network
 * failure (no answer) keeps the cache, so the retry can skip the upload.
 */
export async function registerStaged(
  cache: StagedUploadCache | undefined,
  send: () => Promise<Response>,
): Promise<Response> {
  const res = await send();
  cache?.clear();
  return res;
}

export function buildStagedPackageBody(
  manifestJson: string,
  refs: readonly StagedRefJson[],
): { manifest: string; assets: string } {
  return {
    manifest: manifestJson,
    assets: JSON.stringify(refs),
  };
}

type TicketResponseBody =
  | { mode: 'direct' }
  | {
      mode: 'blob';
      files: Array<{
        storageKey: string;
        clientToken: string;
        ticket: string;
      }>;
    };

/**
 * Content type from the file's first bytes, with the same signatures the API checks
 * (apps/api-server/src/media/media-signature.ts). Null when the bytes are not recognised.
 */
export function sniffContentType(bytes: Uint8Array): string | null {
  const b = bytes;
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'video/mp4';
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  if (b.length >= 3 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return 'audio/mpeg';
  if (b.length >= 4 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) {
    const version = (b[1] & 0x18) >> 3;
    const layer = (b[1] & 0x06) >> 1;
    const bitrateIdx = (b[2] & 0xf0) >> 4;
    const sampleRateIdx = (b[2] & 0x0c) >> 2;
    if (version !== 0x01 && layer !== 0x00 && bitrateIdx !== 0x0f && sampleRateIdx !== 0x03) {
      return 'audio/mpeg';
    }
  }
  return null;
}

const SNIFF_BYTES = 12;

async function inferContentType(item: UploadItem): Promise<string> {
  try {
    const head = new Uint8Array(await item.blob.slice(0, SNIFF_BYTES).arrayBuffer());
    const sniffed = sniffContentType(head);
    if (sniffed) return sniffed;
  } catch {
    // Unreadable here: fall back to what the browser reports.
  }
  if (item.blob.type && item.blob.type.trim().length > 0) {
    return item.blob.type.trim().toLowerCase();
  }
  const lower = (item.name ?? '').toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

export async function stageAssets(
  items: readonly UploadItem[],
  opts: {
    templateId?: string;
    onProgress?: (done: number, total: number) => void;
    onByteProgress?: (percent: number) => void;
    cache?: StagedUploadCache;
    deps?: StageDeps;
  } = {},
): Promise<StagedResult> {
  const fetchFn = opts.deps?.fetch ?? globalThis.fetch;
  const putFn = opts.deps?.put ?? vercelBlobPut;

  const toUpload: Array<{ index: number; item: UploadItem; contentType: string }> = [];
  const cachedRefs = new Map<number, StagedRefJson>();

  for (const [index, item] of items.entries()) {
    if (item.sourceAssetId) {
      cachedRefs.set(index, {
        fieldName: item.fieldName,
        slot: item.slot,
        order: item.order,
        sourceAssetId: item.sourceAssetId,
      });
      continue;
    }
    const cachedTicket = opts.cache?.get(opts.templateId, item.slot, item.order, item.blob);
    if (cachedTicket) {
      cachedRefs.set(index, {
        fieldName: item.fieldName,
        slot: item.slot,
        order: item.order,
        ticket: cachedTicket,
      });
      continue;
    }
    toUpload.push({ index, item, contentType: await inferContentType(item) });
  }

  let ticketRes: Response;
  try {
    ticketRes = await fetchFn('/api/templates/uploads/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(opts.templateId ? { templateId: opts.templateId } : {}),
        files: toUpload.map(({ item, contentType }) => ({
          slot: item.slot,
          order: item.order,
          contentType,
          size: item.blob.size,
        })),
      }),
    });
  } catch {
    throw new AssetUploadError(
      'Unggahan ke penyimpanan gagal. Periksa koneksi lalu simpan lagi.',
    );
  }

  const ticketData = (await ticketRes.json().catch(() => ({}))) as
    | TicketResponseBody
    | { message?: unknown };

  if (ticketRes.status === 401) {
    throw new AssetUploadUnauthorizedError();
  }

  if (!ticketRes.ok) {
    const rawMsg = 'message' in ticketData ? ticketData.message : undefined;
    throw new AssetUploadError(
      friendlyPackageError(
        rawMsg,
        'Gagal menyiapkan unggahan aset. Coba simpan lagi.',
      ),
    );
  }

  if (!('mode' in ticketData) || ticketData.mode === 'direct') {
    return { mode: 'direct' };
  }

  if (ticketData.files.length !== toUpload.length) {
    throw new AssetUploadError(
      'Gagal menyiapkan unggahan aset. Coba simpan lagi.',
    );
  }

  const refs: Array<StagedRefJson | undefined> = new Array(items.length);
  for (const [index, ref] of cachedRefs.entries()) {
    refs[index] = ref;
  }

  const totalToUpload = toUpload.length;
  if (totalToUpload > 0) {
    let completed = 0;
    let nextCursor = 0;
    const totalBytes = toUpload.reduce((sum, entry) => sum + entry.item.blob.size, 0);
    const loadedByTask = new Array<number>(totalToUpload).fill(0);

    const emitByteProgress = () => {
      if (!opts.onByteProgress || totalBytes <= 0) return;
      const loaded = loadedByTask.reduce((sum, n) => sum + n, 0);
      const pct = Math.min(100, Math.max(0, Math.round((loaded / totalBytes) * 100)));
      opts.onByteProgress(pct);
    };

    const worker = async () => {
      while (nextCursor < totalToUpload) {
        const taskIndex = nextCursor;
        nextCursor += 1;
        const { index, item, contentType } = toUpload[taskIndex];
        const ticketInfo = ticketData.files[taskIndex];

        try {
          await putFn(ticketInfo.storageKey, item.blob, {
            access: 'public',
            token: ticketInfo.clientToken,
            contentType,
            multipart: item.blob.size > MULTIPART_THRESHOLD_BYTES,
            onUploadProgress: (evt) => {
              loadedByTask[taskIndex] = evt.loaded;
              emitByteProgress();
            },
          });
        } catch {
          throw new AssetUploadError(
            'Unggahan ke penyimpanan gagal. Periksa koneksi lalu simpan lagi.',
          );
        }

        loadedByTask[taskIndex] = item.blob.size;
        emitByteProgress();

        const ref: StagedRefJson = {
          fieldName: item.fieldName,
          slot: item.slot,
          order: item.order,
          ticket: ticketInfo.ticket,
        };
        refs[index] = ref;
        opts.cache?.set(opts.templateId, item.slot, item.order, item.blob, ticketInfo.ticket);
        completed += 1;
        opts.onProgress?.(completed, totalToUpload);
      }
    };

    const concurrency = Math.min(MAX_CONCURRENT_UPLOADS, totalToUpload);
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  return {
    mode: 'blob',
    refs: refs as StagedRefJson[],
  };
}
