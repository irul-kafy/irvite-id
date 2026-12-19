export interface PreviewAssetInput<S extends string = string> {
  slot: S;
  order: number;
  blob: Blob;
  /** Studio's revision of this file; changes whenever the file is replaced. */
  rev?: string;
}

export interface PreviewAssetWithUrl<S extends string = string> {
  id: string;
  slot: S;
  order: number;
  mimeType: string;
  src: string;
}

/** Object URLs from the previous studio message, keyed by asset identity. */
export type PreviewAssetUrlCache = Map<string, string>;

/**
 * Every studio message carries fresh Blob copies of the same assets. Reusing the object URL of
 * an unchanged asset keeps its `src` stable, so a playing video is not reloaded on each click
 * or drag. An asset is unchanged when slot, order, type and the studio's revision (`rev`) match;
 * without a revision the size stands in for it. Changed and removed assets get their old URL
 * revoked.
 */
export function reusePreviewAssetUrls<S extends string>(
  cache: PreviewAssetUrlCache,
  inputs: readonly PreviewAssetInput<S>[],
  createUrl: (blob: Blob) => string,
  revokeUrl: (url: string) => void,
): { assets: PreviewAssetWithUrl<S>[]; cache: PreviewAssetUrlCache } {
  const next: PreviewAssetUrlCache = new Map();
  const created: string[] = [];
  let assets: PreviewAssetWithUrl<S>[];
  try {
    assets = inputs.map((asset, index) => {
      const identity = asset.rev ?? String(asset.blob.size);
      const key = `${asset.slot}:${asset.order}:${identity}:${asset.blob.type}`;
      let src = next.get(key) ?? cache.get(key);
      if (!src) {
        src = createUrl(asset.blob);
        created.push(src);
      }
      next.set(key, src);
      return { id: `preview-asset-${index}`, slot: asset.slot, order: asset.order, mimeType: asset.blob.type, src };
    });
  } catch (error) {
    // The cache stays as it was; only the URLs made in this call are released.
    for (const url of created) revokeUrl(url);
    throw error;
  }
  for (const [key, url] of cache) if (next.get(key) !== url) revokeUrl(url);
  return { assets, cache: next };
}
