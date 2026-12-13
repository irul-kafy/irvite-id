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
