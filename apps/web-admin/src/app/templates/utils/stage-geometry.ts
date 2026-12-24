/**
 * Pure geometry between the admin page, the scaled stage and the preview iframe.
 */

export interface FrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Admin page point → point in the iframe's own viewport.
 * `iframeRect` is the iframe's getBoundingClientRect (already scaled by the stage).
 */
export function clientToFramePoint(
  client: { x: number; y: number },
  iframeRect: { left: number; top: number },
  scale: number,
): { x: number; y: number } | null {
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const x = (client.x - iframeRect.left) / scale;
  const y = (client.y - iframeRect.top) / scale;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

export interface ToolbarPlacementOptions {
  scale: number;
  /** Offset of the iframe inside the toolbar's positioning box (already scaled). */
  offsetX: number;
  offsetY: number;
  /** Iframe viewport size (unscaled). */
  frameW: number;
  frameH: number;
  toolbarH: number;
  gap: number;
  /** How far the selection handles (the rotate knob) stick out above the element, in iframe px. */
  reachAbove?: number;
}

/**
 * Where the floating toolbar goes for an element rect (iframe viewport px).
 * `left` is the horizontal center; null when the element is missing or out of view.
 */
export function toolbarPlacement(
  rect: FrameRect | null,
  o: ToolbarPlacementOptions,
): { left: number; top: number; below: boolean; pinned?: boolean } | null {
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  if (rect.y + rect.height <= 0 || rect.y >= o.frameH) return null;
  if (rect.x + rect.width <= 0 || rect.x >= o.frameW) return null;
  const left = o.offsetX + (rect.x + rect.width / 2) * o.scale;
  const topEdge = o.offsetY + rect.y * o.scale;
  const above = topEdge - Math.max(o.gap, o.reachAbove ? o.reachAbove * o.scale + 2 : 0) - o.toolbarH;
  if (above >= o.offsetY) return { left, top: above, below: false };
  const belowTop = o.offsetY + (rect.y + rect.height) * o.scale + o.gap;
  if (belowTop + o.toolbarH <= o.offsetY + o.frameH * o.scale) return { left, top: belowTop, below: true };
  // Neither side has room (tall element): pin to the frame top so it never covers the element's lower part.
  return { left, top: o.offsetY + o.gap, below: false, pinned: true };
}
