/** Pure helpers for the gallery slide layouts (swipe, drag, autoplay). */

/** A mouse move farther than this counts as a drag, so its release is not a tap. */
export const DRAG_THRESHOLD_PX = 5;

/** Autoplay pauses this long after the pointer or finger is released. */
export const AUTOPLAY_RESUME_MS = 3000;

/**
 * The page autoplay moves to next, or null when it must not advance
 * (paused, off screen, reduced motion, or a single page). Wraps to 0 after the last page.
 */
export function nextAutoplayPage({
  page,
  pageCount,
  paused,
  visible,
  reducedMotion,
}: {
  page: number;
  pageCount: number;
  paused: boolean;
  visible: boolean;
  reducedMotion: boolean;
}): number | null {
  if (paused || !visible || reducedMotion || pageCount <= 1) return null;
  const next = page + 1;
  return next >= pageCount ? 0 : next;
}

/** The page nearest to a scroll offset, clamped to `0 … pageCount - 1`. */
export function pageFromScroll(scrollPos: number, pageSize: number, pageCount: number): number {
  if (pageSize <= 0 || pageCount <= 0) return 0;
  const page = Math.round(scrollPos / pageSize);
  return Math.min(pageCount - 1, Math.max(0, page));
}

/** How far to scroll the track for a mouse drag: dragging left/up scrolls forward. */
export function dragDelta(startX: number, x: number): number {
  return startX - x;
}

export function isDrag(delta: number): boolean {
  return Math.abs(delta) > DRAG_THRESHOLD_PX;
}

/**
 * slideDown4 pages by a sideways swipe or drag: past the threshold and more horizontal than vertical,
 * so a vertical page scroll is never taken over.
 */
export function isSidewaysDrag(dx: number, dy: number): boolean {
  return isDrag(dx) && Math.abs(dx) > Math.abs(dy);
}

/** A sideways swipe at least this long pages slideDown4 by one. */
export const SWIPE_PAGE_PX = 40;

/** slideDown4 after a sideways swipe: swiping left (positive delta) goes to the next page, right to the previous. */
export function swipeTargetPage(startPage: number, delta: number, pageCount: number): number {
  const step = Math.abs(delta) >= SWIPE_PAGE_PX ? Math.sign(delta) : 0;
  return Math.min(pageCount - 1, Math.max(0, startPage + step));
}
