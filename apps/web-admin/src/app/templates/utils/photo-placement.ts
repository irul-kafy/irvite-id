import type { CanvasElement } from './template-studio-model';

/** Width in design px of a photo dragged in from Aset. */
export const PHOTO_PLACE_WIDTH = 240;
const FALLBACK_HEIGHT = 300;
const MIN_HEIGHT = 8;
const MAX_HEIGHT = 2400;

/** Box size for a photo of the given natural size: fixed width, height follows the aspect ratio. */
export function photoSizeForAspect(naturalW: number, naturalH: number): { width: number; heightPx: number } {
  if (!Number.isFinite(naturalW) || !Number.isFinite(naturalH) || naturalW <= 0 || naturalH <= 0) {
    return { width: PHOTO_PLACE_WIDTH, heightPx: FALLBACK_HEIGHT };
  }
  const raw = Math.round((PHOTO_PLACE_WIDTH * naturalH) / naturalW);
  return { width: PHOTO_PLACE_WIDTH, heightPx: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, raw)) };
}

/** Natural size of an image blob, or null when it cannot be read. */
export async function readImageSize(blob: Blob): Promise<{ w: number; h: number } | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { w: bitmap.width, h: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Element fields for a photo placed from an Aset image. */
export function photoElementFromAsset(order: number, size: { w: number; h: number } | null): Partial<CanvasElement> {
  const box = size ? photoSizeForAspect(size.w, size.h) : { width: PHOTO_PLACE_WIDTH, heightPx: FALLBACK_HEIGHT };
  return { imageAssetOrder: order, label: `Foto ${order + 1}`, ...box };
}

/** Centre of a rect, used as the hit-test point for upload-and-place. */
export function stageCenterPoint(rect: { left: number; top: number; width: number; height: number }): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Overflow (px) below which an axis counts as not pannable. Mirrors web-invitation photo-focal `panAxes`. */
const PAN_EPSILON_PX = 0.5;

/** Which axes of a cover-fitted photo overflow its box (and so can be panned by the focal point). */
export function photoPanAxes(args: {
  boxW: number;
  boxH: number;
  naturalW: number;
  naturalH: number;
  fit: 'cover' | 'contain';
}): { x: boolean; y: boolean } {
  const { boxW, boxH, naturalW, naturalH, fit } = args;
  if (fit !== 'cover' || !(boxW > 0 && boxH > 0 && naturalW > 0 && naturalH > 0)) return { x: false, y: false };
  const scale = Math.max(boxW / naturalW, boxH / naturalH);
  return { x: naturalW * scale - boxW > PAN_EPSILON_PX, y: naturalH * scale - boxH > PAN_EPSILON_PX };
}
