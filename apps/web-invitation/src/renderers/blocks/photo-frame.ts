export interface PhotoFrameSources {
  /** Template asset of slot `image` by order (blob URL in the studio preview). */
  resolveImageAsset: (order: number) => string | undefined;
  /** Template ornament asset by order. */
  resolveOrnament: (order: number) => string | undefined;
  /** Hero photo / template background used when nothing else is set. */
  fallback: () => string | undefined;
}

/**
 * Image of a photoFrame element: the uploaded `image` asset when `imageAssetOrder`
 * is set and exists, otherwise the previous behavior (ornament by `assetOrder`, else hero).
 */
export function resolvePhotoFrameSrc(
  el: { imageAssetOrder?: number; assetOrder?: number },
  sources: PhotoFrameSources,
): string | undefined {
  if (el.imageAssetOrder !== undefined) {
    const src = sources.resolveImageAsset(el.imageAssetOrder);
    if (src) return src;
  }
  return el.assetOrder !== undefined ? sources.resolveOrnament(el.assetOrder) : sources.fallback();
}
