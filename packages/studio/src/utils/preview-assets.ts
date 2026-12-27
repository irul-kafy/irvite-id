import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

/** Mirrors the preview's own guard in web-invitation preview-protocol.ts. */
export const PREVIEW_ASSET_LIMITS = {
  totalBytes: 150 * 1024 * 1024,
  imageBytes: 5 * 1024 * 1024,
  videoBytes: 30 * 1024 * 1024,
  /** The legacy template-level `background` slot keeps its old video limit. */
  legacyBackgroundVideoBytes: 8 * 1024 * 1024,
  audioBytes: 10 * 1024 * 1024,
} as const;

export interface PreviewAssetLike {
  slot: 'thumbnail' | 'background' | 'ornament' | 'image' | 'music' | 'video' | 'videoPoster';
  order: number;
  blob: Blob;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function acceptedByPreview(asset: PreviewAssetLike): boolean {
  const { type, size } = asset.blob;
  if (asset.slot === 'music') return type === 'audio/mpeg' && size <= PREVIEW_ASSET_LIMITS.audioBytes;
  if (asset.slot === 'video') {
    return ['video/mp4', 'video/webm'].includes(type) && size <= PREVIEW_ASSET_LIMITS.videoBytes;
  }
  if (asset.slot === 'background' && type.startsWith('video/')) {
    return ['video/mp4', 'video/webm'].includes(type) && size <= PREVIEW_ASSET_LIMITS.legacyBackgroundVideoBytes;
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

/** `video` orders the config actually plays (video elements and video block backgrounds). */
export function referencedVideoOrders(config: TemplateConfigV1): Set<number> {
  const orders = new Set<number>();
  const add = (order: unknown) => {
    if (typeof order === 'number' && Number.isInteger(order)) orders.add(order);
  };
  const addElements = (elements: readonly CanvasElement[] | undefined) => {
    for (const el of elements ?? []) {
      if (el.kind === 'video') add(el.videoAssetOrder);
    }
  };
  addElements(config.canvasElements);
  for (const block of config.blocks ?? []) {
    if (block.background?.type === 'video') add(block.background.videoAssetOrder);
    addElements(block.elements);
  }
  return orders;
}

/**
 * Assets for the preview message. The preview drops the WHOLE message when one asset is
 * invalid or the total passes 150 MB, which froze it silently. So: no catalog thumbnail, only
 * photos the config references, no asset the preview would reject, and when the total is still
 * too large the highest photo orders are left out (shown as placeholders) instead.
 */
export function selectPreviewAssets<T extends PreviewAssetLike>(
  config: TemplateConfigV1,
  assets: readonly T[],
): { assets: T[]; dropped: number } {
  const used = referencedImageOrders(config);
  const usedVideos = referencedVideoOrders(config);
  const candidates = assets.filter((a) => {
    if (a.slot === 'thumbnail') return false;
    if (a.slot === 'image') return used.has(a.order);
    if (a.slot === 'video' || a.slot === 'videoPoster') return usedVideos.has(a.order);
    return true;
  });
  const valid = candidates.filter(acceptedByPreview);
  let dropped = candidates.length - valid.length;
  // Non-photo assets first, then photos by order, then videos: a cut drops videos first, then
  // the highest photo orders.
  const rank = (slot: PreviewAssetLike['slot']) => (slot === 'image' ? 1 : slot === 'video' || slot === 'videoPoster' ? 2 : 0);
  const ranked = [...valid].sort((x, y) => rank(x.slot) - rank(y.slot) || x.order - y.order);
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

const blobRevisions = new WeakMap<Blob, string>();
let nextBlobRevision = 0;

/**
 * Revision tag of a studio file for the preview. The same Blob keeps its tag across messages;
 * a replacement is a new Blob and gets a new tag, even with the same size and type, so the
 * preview knows to show the new file.
 */
export function blobRevision(blob: Blob): string {
  let rev = blobRevisions.get(blob);
  if (!rev) {
    nextBlobRevision += 1;
    rev = `r${nextBlobRevision}`;
    blobRevisions.set(blob, rev);
  }
  return rev;
}
