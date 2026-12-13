import type { CanvasElement, CanvasElementKind } from './template-studio-model';

/** Mirrors web-invitation drag-math (frame 390, 24 px visible, width 8..600). */
const FRAME_W = 390;
const MIN_VISIBLE_PX = 24;
const WIDTH_MIN = 8;
const WIDTH_MAX = 600;
const HEIGHT_MAX = 2400;
/** Assumed height of an auto-height element when keeping it inside the block. */
const AUTO_HEIGHT_PX = 24;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 24x24 stroke icons (same style as the text "T") for the inspector header. */
export const ELEMENT_KIND_ICON_PATHS: Record<CanvasElementKind, string> = {
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  photoFrame: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01',
  shape: 'M9 6.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM13 11h8v8h-8z',
  button: 'M7 8h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8zM9 12h6',
  divider: 'M4 12h16',
  ornament: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  widget: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  gradientOverlay: 'M4 4h16v16H4zM12 4v16M12 8h8M12 12h8M12 16h8',
};

/**
 * Clamp an element patch before it reaches the reducer: width 8..600, heightPx 0..2400,
 * then x/y keep at least 24 px visible (390 frame / block design height).
 * x is re-emitted when x or width is patched, y when y or heightPx is patched.
 */
export function clampElementPatch(
  el: CanvasElement,
  patch: Partial<CanvasElement>,
  blockDesignHeight: number,
): Partial<CanvasElement> {
  const out: Partial<CanvasElement> = { ...patch };
  if (patch.width !== undefined) out.width = clamp(patch.width, WIDTH_MIN, WIDTH_MAX);
  if (patch.heightPx !== undefined) out.heightPx = clamp(patch.heightPx, 0, HEIGHT_MAX);
  const touched = patch.x !== undefined || patch.y !== undefined || patch.width !== undefined || patch.heightPx !== undefined;
  if (!touched) return out;
  const width = out.width ?? el.width;
  const height = out.heightPx ?? el.heightPx ?? AUTO_HEIGHT_PX;
  const x = clamp(patch.x ?? el.x, MIN_VISIBLE_PX - width, FRAME_W - MIN_VISIBLE_PX);
  const y = clamp(patch.y ?? el.y, MIN_VISIBLE_PX - height, blockDesignHeight - MIN_VISIBLE_PX);
  if (patch.x !== undefined || patch.width !== undefined) out.x = x;
  if (patch.y !== undefined || patch.heightPx !== undefined) out.y = y;
  return out;
}
