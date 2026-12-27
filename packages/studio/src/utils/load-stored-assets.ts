import type { LocalAssetBlob, StudioAssetItem } from '../components/studio/use-studio-assets';
import { templateAssetFile } from './studio-target';

export interface StoredAssetsLoad {
  loaded: LocalAssetBlob[];
  /** Assets that could not be fetched (HTTP error, timeout or network failure). */
  failed: number;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Loads the stored assets of a design as blobs for the studio preview. One failed asset
 * (e.g. a large video on a slow link) does not drop the others.
 */
export async function loadStoredAssets(
  assets: readonly StudioAssetItem[],
  fetchFn: FetchFn,
  signal?: AbortSignal,
  assetFile: (id: string) => string = templateAssetFile,
): Promise<StoredAssetsLoad> {
  const results = await Promise.allSettled(
    assets.map(async (asset): Promise<LocalAssetBlob> => {
      const response = await fetchFn(assetFile(asset.id), { signal });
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

/**
 * Marks assets a save just stored, with the id the server gave each one. Without the id, removing
 * such an asset later in the same session would leave the stored copy behind.
 */
export function markAssetsStored(
  prev: readonly LocalAssetBlob[],
  uploaded: readonly LocalAssetBlob[],
  response: unknown,
): LocalAssetBlob[] {
  const listed: unknown = (response as { assets?: unknown } | null | undefined)?.assets;
  const ids = new Map<string, string>();
  for (const item of Array.isArray(listed) ? (listed as Array<Partial<StudioAssetItem> | null>) : []) {
    if (item && typeof item.id === 'string' && item.slot && typeof item.order === 'number') {
      ids.set(assetKey(item.slot, item.order), item.id);
    }
  }
  return prev.map((a) =>
    uploaded.includes(a) ? { ...a, id: ids.get(assetKey(a.slot, a.order)) ?? a.id, dirty: false } : a,
  );
}

/**
 * Which server asset to delete when the user removes a slot. An entry in the preview decides on
 * its own: a saved one by its id, an unsaved local replacement deletes nothing (the stored copy
 * stays until save replaces it). Only when the slot is not in the preview yet (a stored asset
 * still loading) is the stored list used.
 */
export function storedAssetIdToDelete(
  previewAssets: readonly LocalAssetBlob[],
  initialAssets: readonly StudioAssetItem[] | undefined,
  slot: string,
  order: number,
): string | undefined {
  const inPreview = previewAssets.find((a) => a.slot === slot && a.order === order);
  if (inPreview) return inPreview.dirty ? undefined : inPreview.id;
  return initialAssets?.find((a) => a.slot === slot && a.order === order)?.id;
}

/**
 * Removal marks to keep when a stored-asset list (re)loads: a mark stays while the server still
 * lists that slot (its DELETE may be pending), and goes once the slot is gone from the list.
 */
export function pruneRemovedKeys(removed: ReadonlySet<string>, stored: readonly StudioAssetItem[]): Set<string> {
  const listed = new Set(stored.map((a) => assetKey(a.slot, a.order)));
  return new Set([...removed].filter((key) => listed.has(key)));
}
