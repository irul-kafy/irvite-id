import type { LocalAssetBlob } from '../components/studio/use-studio-assets';
import { AssetUploadUnauthorizedError, registerStaged, stageAssets, type StageDeps, type StagedUploadCache } from './asset-upload';
import { friendlyPackageError, planAssetUploads } from './package-assets';
import type { StudioEndpoints } from './studio-target';

export interface UploadStudioAssetsOptions {
  endpoints: StudioEndpoints;
  cache: StagedUploadCache;
  /** Start of the message when the server refuses the files. */
  failure: string;
  /** Called per stored batch with the server's answer (the ids of the stored files). */
  onStored(batch: readonly LocalAssetBlob[], response: unknown): void;
  deps?: StageDeps;
}

const assetName = (a: LocalAssetBlob) => a.name || `${a.slot}_${a.order}`;

/** Stores the studio's unsaved files: through the file store when it is on, else in the request itself. */
export async function uploadStudioAssets(
  assets: readonly LocalAssetBlob[],
  { endpoints, cache, failure, onStored, deps }: UploadStudioAssetsOptions,
): Promise<void> {
  const url = endpoints.assets;
  if (!url) throw new Error('Template tidak ditemukan. Muat ulang halaman.');
  const fetchFn = deps?.fetch ?? globalThis.fetch;

  const store = async (batch: readonly LocalAssetBlob[], send: () => Promise<Response>) => {
    const res = await send();
    if (res.status === 401) throw new AssetUploadUnauthorizedError();
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const message = (body as { message?: unknown } | null)?.message;
      console.error('[studio] asset upload failed', message);
      throw new Error(`${failure} ${friendlyPackageError(message, '')}`.trim());
    }
    onStored(batch, body);
  };

  const staged = await stageAssets(
    assets.map((a, idx) => ({ fieldName: `asset_${idx}`, slot: a.slot, order: a.order, blob: a.blob, name: assetName(a) })),
    { endpoints, cache, deps },
  );
  if (staged.mode === 'blob') {
    await store(assets, () =>
      registerStaged(cache, () =>
        fetchFn(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assets: JSON.stringify(staged.refs) }),
        }),
      ),
    );
    return;
  }
  // Mode direct: one video (with its poster) per request, so each request fits the 36 MB asset route.
  for (const batch of planAssetUploads([...assets])) {
    const form = new FormData();
    const meta = batch.map((a, idx) => {
      const fieldName = `asset_${idx}`;
      form.append(fieldName, a.blob, assetName(a));
      return { fieldName, slot: a.slot, order: a.order };
    });
    form.append('assets', JSON.stringify(meta));
    // Reported per batch: a later failing request must not upload this one again.
    await store(batch, () => fetchFn(url, { method: 'POST', body: form }));
  }
}
