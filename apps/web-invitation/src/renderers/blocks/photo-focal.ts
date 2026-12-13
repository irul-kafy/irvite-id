export interface FocalDragInput {
  focalX: number;
  focalY: number;
  /** Pointer travel in design px. */
  dxPx: number;
  dyPx: number;
  boxW: number;
  boxH: number;
  naturalW: number;
  naturalH: number;
  fit: 'cover' | 'contain';
}

const clampPercent = (v: number): number => Math.min(100, Math.max(0, v));

function panAxis(focal: number, dragPx: number, overflowPx: number): number {
  if (!(overflowPx > 0) || !Number.isFinite(dragPx)) return focal;
  return clampPercent(focal - (dragPx / overflowPx) * 100);
}

/**
 * New focal point (percent) after dragging the photo by (dxPx, dyPx).
 * Dragging the photo right reveals its left side, so the focal moves the opposite way.
 * Returns the input focal unchanged when nothing can be panned (contain, unknown size, no overflow).
 */
export function focalAfterDrag(args: FocalDragInput): { focalX: number; focalY: number } {
  const { focalX, focalY, dxPx, dyPx, boxW, boxH, naturalW, naturalH, fit } = args;
  const unchanged = { focalX, focalY };
  if (fit !== 'cover') return unchanged;
  if (!(boxW > 0 && boxH > 0 && naturalW > 0 && naturalH > 0)) return unchanged;
  const scale = Math.max(boxW / naturalW, boxH / naturalH);
  return {
    focalX: panAxis(focalX, dxPx, naturalW * scale - boxW),
    focalY: panAxis(focalY, dyPx, naturalH * scale - boxH),
  };
}

export interface CropContext {
  canEdit: boolean;
  isSelected: boolean;
  isPhoto: boolean;
  hasImage: boolean;
}
export type CropEvent = 'dblclick' | 'escape' | 'outside' | 'blur' | 'sync';

/** Next crop-mode flag. Crop mode only lives while the element is selected and editable. */
export function nextCropMode(current: boolean, ctx: CropContext, event: CropEvent): boolean {
  if (!ctx.canEdit || !ctx.isSelected) return false;
  if (event === 'sync') return current;
  if (event === 'dblclick') return current ? false : ctx.isPhoto && ctx.hasImage;
  return false;
}

/** What a pointer-down on the element does: pan the photo inside crop mode, otherwise move the element. */
export function pointerActionFor(cropActive: boolean): 'pan' | 'move' {
  return cropActive ? 'pan' : 'move';
}

export function roundFocal(v: number): number {
  return Math.round(v * 10) / 10;
}

type FocalPair = { focalX?: number; focalY?: number };

/** True once the element's focal (default 50) equals the committed value. */
export function focalSettled(committed: FocalPair, element: FocalPair): boolean {
  return (element.focalX ?? 50) === (committed.focalX ?? 50) && (element.focalY ?? 50) === (committed.focalY ?? 50);
}
