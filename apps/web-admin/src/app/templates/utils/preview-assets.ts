import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

/** Mirrors the preview's own guard in web-invitation preview-protocol.ts. */
export const PREVIEW_ASSET_LIMITS = {
  totalBytes: 30 * 1024 * 1024,
  imageBytes: 5 * 1024 * 1024,
  videoBytes: 8 * 1024 * 1024,
  audioBytes: 10 * 1024 * 1024,
} as const;

export interface PreviewAssetLike {
  slot: 'thumbnail' | 'background' | 'ornament' | 'image' | 'music';
  order: number;
  blob: Blob;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function acceptedByPreview(asset: PreviewAssetLike): boolean {
  const { type, size } = asset.blob;
  if (asset.slot === 'music') return type === 'audio/mpeg' && size <= PREVIEW_ASSET_LIMITS.audioBytes;
  if (asset.slot === 'background' && type.startsWith('video/')) {
    return ['video/mp4', 'video/webm'].includes(type) && size <= PREVIEW_ASSET_LIMITS.videoBytes;
  }
  return IMAGE_TYPES.includes(type) && size <= PREVIEW_ASSET_LIMITS.imageBytes;
}

/** `image` orders the config actually shows (block backgrounds, block and page elements). */
export function referencedImageOrders(config: TemplateConfigV1): Set<number> {
  const orders = new Set<number>();
  const add = (order: unknown) => {
    if (typeof order === 'number' && Number.isInteger(order)) orders.add(order);
  };
  const addElements = (elements: readonly CanvasElement[] | undefined) => {
    for (const el of elements ?? []) {
      add(el.imageAssetOrder);
      for (const order of el.sampleImageOrders ?? []) add(order);
    }
  };
  addElements(config.canvasElements);
  for (const block of config.blocks ?? []) {
    add(block.background?.imageAssetOrder);
    addElements(block.elements);
  }
  return orders;
}

/**
 * Assets for the preview message. The preview drops the WHOLE message when one asset is
 * invalid or the total passes 30 MB, which froze it silently. So: no catalog thumbnail, only
 * photos the config references, no asset the preview would reject, and when the total is still
 * too large the highest photo orders are left out (shown as placeholders) instead.
 */
export function selectPreviewAssets<T extends PreviewAssetLike>(
  config: TemplateConfigV1,
  assets: readonly T[],
): { assets: T[]; dropped: number } {
  const used = referencedImageOrders(config);
  const candidates = assets.filter(
    (a) => a.slot !== 'thumbnail' && (a.slot !== 'image' || used.has(a.order)),
  );
  const valid = candidates.filter(acceptedByPreview);
  let dropped = candidates.length - valid.length;
  // Non-photo assets first, then photos by order: the earliest photos survive a cut.
  const ranked = [...valid].sort((x, y) => {
    const px = x.slot === 'image' ? 1 : 0;
    const py = y.slot === 'image' ? 1 : 0;
    return px - py || x.order - y.order;
  });
  const out: T[] = [];
  let total = 0;
  for (const asset of ranked) {
    if (total + asset.blob.size > PREVIEW_ASSET_LIMITS.totalBytes) {
      dropped += 1;
      continue;
    }
    total += asset.blob.size;
    out.push(asset);
  }
  return { assets: out, dropped };
}
