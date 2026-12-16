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

/** Identity of an asset position in the template: one asset per slot and order. */
export function assetKey(slot: string, order: number): string {
  return `${slot}:${order}`;
}

/**
 * Adds the stored assets that finished loading to the preview. Assets added while loading (an
 * upload) win over the stored copy of the same slot and order, and an asset the user removed
 * while it was still loading stays removed.
 */
export function mergeLoadedAssets(
  prev: readonly LocalAssetBlob[],
  loaded: readonly LocalAssetBlob[],
  removed: ReadonlySet<string>,
): LocalAssetBlob[] {
  return [
    ...loaded.filter(
      (a) => !removed.has(assetKey(a.slot, a.order)) && !prev.some((p) => p.slot === a.slot && p.order === a.order),
    ),
    ...prev,
  ];
}
