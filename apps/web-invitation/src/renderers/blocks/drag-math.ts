import type { AnchorY } from '../../preview/preview-types';

export const MIN_ELEMENT_WIDTH_PX = 8;
export const MAX_ELEMENT_WIDTH_PX = 780;
const ROTATE_SNAP_DEG = 4;
const ROTATE_SNAP_TARGETS = [-180, -90, 0, 90, 180];

/** New top-left (design px) after a client-pixel drag at the given layout scale. */
export function applyMove(
  start: { x: number; y: number },
  deltaClient: { dx: number; dy: number },
  scale: number,
): { x: number; y: number } {
  const s = scale > 0 ? scale : 1;
  return {
    x: Math.round(start.x + deltaClient.dx / s),
    y: Math.round(start.y + deltaClient.dy / s),
  };
}

/** New width (design px); `dx` is the client-pixel delta of the dragged edge, already signed for growth. */
export function applyResize(startWidth: number, dx: number, scale: number): number {
  const s = scale > 0 ? scale : 1;
  const next = Math.round(startWidth + dx / s);
  return Math.min(MAX_ELEMENT_WIDTH_PX, Math.max(MIN_ELEMENT_WIDTH_PX, next));
}

/**
 * Rotation in degrees (-180..180) for a handle that sits straight above the
 * element at 0deg; snaps to 0/±90/±180 within 4deg.
 */
export function applyRotate(center: { x: number; y: number }, pointer: { x: number; y: number }): number {
  const rad = Math.atan2(pointer.y - center.y, pointer.x - center.x);
  let deg = (rad * 180) / Math.PI + 90;
  if (deg > 180) deg -= 360;
  for (const target of ROTATE_SNAP_TARGETS) {
    if (Math.abs(deg - target) <= ROTATE_SNAP_DEG) return target;
  }
  return Math.round(deg);
}

/** Same thirds rule as the studio's `anchorFromDropY`. */
export function anchorAfterDrop(yPx: number, designHeightPx: number): AnchorY {
  if (yPx < designHeightPx / 3) return 'top';
  if (yPx > (designHeightPx * 2) / 3) return 'bottom';
  return 'center';
}
