import type { LocalAssetBlob, StudioAssetItem } from '../components/studio/use-studio-persistence';

export interface StoredAssetsLoad {
  loaded: LocalAssetBlob[];
  /** Assets that could not be fetched (HTTP error, timeout or network failure). */
  failed: number;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Loads a template's stored assets as blobs for the studio preview. One failed asset
 * (e.g. a large video on a slow link) does not drop the others.
 */
export async function loadStoredAssets(
  assets: readonly StudioAssetItem[],
  fetchFn: FetchFn,
  signal?: AbortSignal,
): Promise<StoredAssetsLoad> {
  const results = await Promise.allSettled(
    assets.map(async (asset): Promise<LocalAssetBlob> => {
      const response = await fetchFn(`/api/template-assets/${encodeURIComponent(asset.id)}`, { signal });
      if (!response.ok) throw new Error(`asset ${asset.id} answered ${response.status}`);
      return { id: asset.id, slot: asset.slot, order: asset.order, blob: await response.blob(), dirty: false };
    }),
  );
  const loaded: LocalAssetBlob[] = [];
  let failed = 0;
  for (const result of results) {
    if (result.status === 'fulfilled') loaded.push(result.value);
    else failed += 1;
  }
  return { loaded, failed };
}
