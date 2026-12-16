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

function inferContentType(item: UploadItem): string {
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
    cache?: Map<Blob, StagedRefJson>;
    deps?: StageDeps;
  } = {},
): Promise<StagedResult> {
  const fetchFn = opts.deps?.fetch ?? globalThis.fetch;
  const putFn = opts.deps?.put ?? vercelBlobPut;

  const toUpload: Array<{ index: number; item: UploadItem; contentType: string }> = [];
  const cachedRefs = new Map<number, StagedRefJson>();

  items.forEach((item, index) => {
    if (item.sourceAssetId) {
      cachedRefs.set(index, {
        fieldName: item.fieldName,
        slot: item.slot,
        order: item.order,
        sourceAssetId: item.sourceAssetId,
      });
      return;
    }
    const cached = opts.cache?.get(item.blob);
    if (cached && 'ticket' in cached) {
      cachedRefs.set(index, {
        fieldName: item.fieldName,
        slot: item.slot,
        order: item.order,
        ticket: cached.ticket,
      });
      return;
    }
    toUpload.push({ index, item, contentType: inferContentType(item) });
  });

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
        opts.cache?.set(item.blob, ref);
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
