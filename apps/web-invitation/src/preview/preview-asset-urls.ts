export interface PreviewAssetInput<S extends string = string> {
  slot: S;
  order: number;
  blob: Blob;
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
 * an unchanged asset (same slot, order, size and type) keeps its `src` stable, so a playing
 * video is not reloaded on each click or drag. Changed and removed assets get their old URL
 * revoked. A replacement with the exact same size and type would keep the old URL until the
 * studio reloads; acceptable for a preview.
 */
export function reusePreviewAssetUrls<S extends string>(
  cache: PreviewAssetUrlCache,
  inputs: readonly PreviewAssetInput<S>[],
  createUrl: (blob: Blob) => string,
  revokeUrl: (url: string) => void,
): { assets: PreviewAssetWithUrl<S>[]; cache: PreviewAssetUrlCache } {
  const next: PreviewAssetUrlCache = new Map();
  const assets = inputs.map((asset, index) => {
    const key = `${asset.slot}:${asset.order}:${asset.blob.size}:${asset.blob.type}`;
    const src = next.get(key) ?? cache.get(key) ?? createUrl(asset.blob);
    next.set(key, src);
    return { id: `preview-asset-${index}`, slot: asset.slot, order: asset.order, mimeType: asset.blob.type, src };
  });
  for (const [key, url] of cache) if (next.get(key) !== url) revokeUrl(url);
  return { assets, cache: next };
}
