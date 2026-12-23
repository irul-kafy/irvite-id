import type { CanvasElement, CanvasElementKind } from './template-studio-model';
import { MUSIC_LIMITS } from './nav-music-rules';

/** Mirrors web-invitation drag-math (frame 390, 24 px visible, width 8..600). */
const FRAME_W = 390;
const MIN_VISIBLE_PX = 24;
const WIDTH_MIN = 8;
const WIDTH_MAX = 600;
const HEIGHT_MAX = 2400;
/** Box kinds (photo etc.) disappear below this height. */
const HEIGHT_MIN = 8;
/** API range for element x/y (template-config.dto.ts). */
const POSITION_MIN = -200;
const POSITION_MAX = 2600;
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
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  musicToggle: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  navMenu: 'M3 8h18v8H3zM7 12h.01M12 12h.01M17 12h.01',
};

/**
 * Clamp an element patch before it reaches the reducer: width 8..600, heightPx 8..2400,
 * then x/y keep at least 24 px visible (390 frame / block design height) and stay inside the
 * API range -200..2600. `blockDesignHeight` null (auto-height block) has no block-derived y cap.
 * x is re-emitted when x or width is patched, y when y or heightPx is patched.
 */
export function clampElementPatch(
  el: CanvasElement,
  patch: Partial<CanvasElement>,
  blockDesignHeight: number | null,
): Partial<CanvasElement> {
  const out: Partial<CanvasElement> = { ...patch };
  if (patch.width !== undefined) {
    // A music button is a size, not a free width: 24..96 px (Fase D3).
    out.width =
      el.kind === 'musicToggle'
        ? clamp(patch.width, MUSIC_LIMITS.sizeMin, MUSIC_LIMITS.sizeMax)
        : clamp(patch.width, WIDTH_MIN, WIDTH_MAX);
  }
  if (patch.heightPx !== undefined) out.heightPx = clamp(patch.heightPx, HEIGHT_MIN, HEIGHT_MAX);
  const touched = patch.x !== undefined || patch.y !== undefined || patch.width !== undefined || patch.heightPx !== undefined;
  if (!touched) return out;
  const width = out.width ?? el.width;
  const height = out.heightPx ?? el.heightPx ?? AUTO_HEIGHT_PX;
  const maxY = blockDesignHeight === null ? POSITION_MAX : Math.min(POSITION_MAX, blockDesignHeight - MIN_VISIBLE_PX);
  const x = clamp(patch.x ?? el.x, Math.max(POSITION_MIN, MIN_VISIBLE_PX - width), Math.min(POSITION_MAX, FRAME_W - MIN_VISIBLE_PX));
  const y = clamp(patch.y ?? el.y, Math.max(POSITION_MIN, MIN_VISIBLE_PX - height), maxY);
  if (patch.x !== undefined || patch.width !== undefined) out.x = x;
  if (patch.y !== undefined || patch.heightPx !== undefined) out.y = y;
  return out;
}
