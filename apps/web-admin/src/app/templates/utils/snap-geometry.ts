/**
 * Pure geometry helpers for Fase C1.1 (snap guides & 6 px magnet) and C1.7
 * (out-of-bounds detection). Rotation-aware (45°/90°/arbitrary) and flip-invariant.
 * Mirrored in `apps/web-invitation/src/renderers/blocks/snap-math.ts`.
 */

export const SNAP_THRESHOLD_PX = 6;
const MIN_ELEMENT_PX = 8;
const MAX_ELEMENT_WIDTH_PX = 600;
const MAX_ELEMENT_HEIGHT_PX = 2400;
const OOB_EPSILON = 0.5;
const GUIDE_MATCH_EPSILON = 0.6;

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
}

export interface Aabb {
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

export interface SnapGuide {
  axis: 'x' | 'y';
  pos: number;
  start: number;
  end: number;
}

export interface SnapFrame {
  width: number;
  height: number | null;
}

export interface SnapOptions {
  disabled?: boolean;
  threshold?: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  /** Corner resize of a box element without Shift: keep base width/height ratio after snapping. */
  keepRatio?: boolean;
}

interface AxisTarget {
  pos: number;
  spanStart: number;
  spanEnd: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const r1 = (v: number): number => Math.round(v) + 0;

/**
 * Axis-aligned bounding box of a rectangle rotated around its center.
 * Horizontal/vertical flips do not change the box AABB.
 */
export function rotatedBounds(rect: BoxRect): Aabb {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const deg = rect.rotation ?? 0;
  if (deg === 0) {
    return {
      left: rect.x,
      right: rect.x + rect.width,
      top: rect.y,
      bottom: rect.y + rect.height,
      centerX: cx,
      centerY: cy,
      width: rect.width,
      height: rect.height,
    };
  }
  const rad = (deg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const rx = hw * absCos + hh * absSin;
  const ry = hw * absSin + hh * absCos;
  return {
    left: cx - rx,
    right: cx + rx,
    top: cy - ry,
    bottom: cy + ry,
    centerX: cx,
    centerY: cy,
    width: rx * 2,
    height: ry * 2,
  };
}

function buildTargets(
  siblings: readonly BoxRect[],
  frame: SnapFrame,
  fallbackH: number,
): { xTargets: AxisTarget[]; yTargets: AxisTarget[] } {
  const frameSpanY = frame.height ?? Math.max(fallbackH, 400);
  const xTargets: AxisTarget[] = [
    { pos: 0, spanStart: 0, spanEnd: frameSpanY },
    { pos: frame.width / 2, spanStart: 0, spanEnd: frameSpanY },
    { pos: frame.width, spanStart: 0, spanEnd: frameSpanY },
  ];
  const yTargets: AxisTarget[] = [
    { pos: 0, spanStart: 0, spanEnd: frame.width },
  ];
  if (frame.height !== null) {
    yTargets.push(
      { pos: frame.height / 2, spanStart: 0, spanEnd: frame.width },
      { pos: frame.height, spanStart: 0, spanEnd: frame.width },
    );
  }
  for (const s of siblings) {
    const b = rotatedBounds(s);
    xTargets.push(
      { pos: b.left, spanStart: b.top, spanEnd: b.bottom },
      { pos: b.centerX, spanStart: b.top, spanEnd: b.bottom },
      { pos: b.right, spanStart: b.top, spanEnd: b.bottom },
    );
    yTargets.push(
      { pos: b.top, spanStart: b.left, spanEnd: b.right },
      { pos: b.centerY, spanStart: b.left, spanEnd: b.right },
      { pos: b.bottom, spanStart: b.left, spanEnd: b.right },
    );
  }
  return { xTargets, yTargets };
}

function collectGuides(
  axis: 'x' | 'y',
  anchors: readonly number[],
  subjectStart: number,
  subjectEnd: number,
  targets: readonly AxisTarget[],
): SnapGuide[] {
  const merged = new Map<number, SnapGuide>();
  for (const a of anchors) {
    for (const t of targets) {
      if (Math.abs(a - t.pos) <= GUIDE_MATCH_EPSILON) {
        const key = Math.round(t.pos * 2) / 2;
        const start = Math.min(subjectStart, t.spanStart);
        const end = Math.max(subjectEnd, t.spanEnd);
        const prev = merged.get(key);
        if (prev) {
          prev.start = Math.min(prev.start, start);
          prev.end = Math.max(prev.end, end);
        } else {
          merged.set(key, { axis, pos: t.pos, start, end });
        }
      }
    }
  }
  return Array.from(merged.values());
}

/**
 * Snap a moving element's visual AABB (accounting for rotation) to frame and sibling edges/centers.
 */
export function snapMoveRect(
  rect: BoxRect,
  siblings: readonly BoxRect[],
  frame: SnapFrame,
  opts?: SnapOptions,
): { x: number; y: number; guides: SnapGuide[] } {
  if (opts?.disabled) {
    return { x: rect.x, y: rect.y, guides: [] };
  }
  const threshold = opts?.threshold ?? SNAP_THRESHOLD_PX;
  const aabb = rotatedBounds(rect);
  const { xTargets, yTargets } = buildTargets(siblings, frame, aabb.bottom);

  const findBestDelta = (anchors: readonly number[], targets: readonly AxisTarget[]): number | null => {
    let bestDelta: number | null = null;
    let bestDist = threshold + 1e-6;
    for (const anchor of anchors) {
      for (const t of targets) {
        const delta = t.pos - anchor;
        const dist = Math.abs(delta);
        if (dist <= threshold && dist < bestDist) {
          bestDist = dist;
          bestDelta = delta;
        }
      }
    }
    return bestDelta;
  };

  const dx = findBestDelta([aabb.left, aabb.centerX, aabb.right], xTargets);
  const dy = findBestDelta([aabb.top, aabb.centerY, aabb.bottom], yTargets);

  const nextX = dx !== null ? r1(rect.x + dx) : rect.x;
  const nextY = dy !== null ? r1(rect.y + dy) : rect.y;

  const snappedAabb = rotatedBounds({ ...rect, x: nextX, y: nextY });
  const guides: SnapGuide[] = [];
  if (dx !== null) {
    guides.push(
      ...collectGuides(
        'x',
        [snappedAabb.left, snappedAabb.centerX, snappedAabb.right],
        snappedAabb.top,
        snappedAabb.bottom,
        xTargets,
      ),
    );
  }
  if (dy !== null) {
    guides.push(
      ...collectGuides(
        'y',
        [snappedAabb.top, snappedAabb.centerY, snappedAabb.bottom],
        snappedAabb.left,
        snappedAabb.right,
        yTargets,
      ),
    );
  }
  return { x: nextX, y: nextY, guides };
}

/**
 * Snap a resized element's moving visual AABB edges to frame and sibling targets,
 * keeping the opposite anchor fixed in world space even when rotated (45°/90°/etc.).
 */
export function snapResizeRect(
  base: BoxRect,
  next: BoxRect,
  handle: HandleId,
  siblings: readonly BoxRect[],
  frame: SnapFrame,
  opts?: SnapOptions,
): { rect: BoxRect; guides: SnapGuide[] } {
  if (opts?.disabled) {
    return { rect: next, guides: [] };
  }
  const threshold = opts?.threshold ?? SNAP_THRESHOLD_PX;
  const minW = opts?.minW ?? MIN_ELEMENT_PX;
  const minH = opts?.minH ?? MIN_ELEMENT_PX;
  const maxW = opts?.maxW ?? MAX_ELEMENT_WIDTH_PX;
  const maxH = opts?.maxH ?? MAX_ELEMENT_HEIGHT_PX;

  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  const deg = base.rotation ?? 0;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const absCos = Math.abs(cos);
  const absSin = Math.abs(sin);

  const baseAabb = rotatedBounds(base);
  const nextAabb = rotatedBounds(next);
  const { xTargets, yTargets } = buildTargets(siblings, frame, nextAabb.bottom);

  // Determine which AABB edges are actually controlled by this handle in world space.
  const movingXEdges: Array<{ edge: 'left' | 'right'; val: number; sign: 1 | -1 }> = [];
  const movingYEdges: Array<{ edge: 'top' | 'bottom'; val: number; sign: 1 | -1 }> = [];

  if (Math.abs(nextAabb.right - baseAabb.right) > 0.05 || (deg === 0 && sx > 0)) {
    movingXEdges.push({ edge: 'right', val: nextAabb.right, sign: 1 });
  }
  if (Math.abs(nextAabb.left - baseAabb.left) > 0.05 || (deg === 0 && sx < 0)) {
    movingXEdges.push({ edge: 'left', val: nextAabb.left, sign: -1 });
  }
  if (Math.abs(nextAabb.bottom - baseAabb.bottom) > 0.05 || (deg === 0 && sy > 0)) {
    movingYEdges.push({ edge: 'bottom', val: nextAabb.bottom, sign: 1 });
  }
  if (Math.abs(nextAabb.top - baseAabb.top) > 0.05 || (deg === 0 && sy < 0)) {
    movingYEdges.push({ edge: 'top', val: nextAabb.top, sign: -1 });
  }

  const bestEdgeSnap = (
    edges: ReadonlyArray<{ val: number; sign: 1 | -1 }>,
    targets: readonly AxisTarget[],
  ): { delta: number; sign: 1 | -1; targetPos: number; dist: number } | null => {
    let best: { delta: number; sign: 1 | -1; targetPos: number; dist: number } | null = null;
    for (const e of edges) {
      for (const t of targets) {
        const delta = t.pos - e.val;
        const dist = Math.abs(delta);
        if (dist <= threshold && (!best || dist < best.dist)) {
          best = { delta, sign: e.sign, targetPos: t.pos, dist };
        }
      }
    }
    return best;
  };

  let snapX = bestEdgeSnap(movingXEdges, xTargets);
  let snapY = bestEdgeSnap(movingYEdges, yTargets);
  const isCorner = sx !== 0 && sy !== 0;
  const keepRatio = Boolean(opts?.keepRatio) && isCorner && base.width > 0 && base.height > 0;
  // With a locked ratio only one axis can snap: the closer one wins, the other follows the ratio.
  if (keepRatio && snapX && snapY) {
    if (snapX.dist <= snapY.dist) snapY = null;
    else snapX = null;
  }
  if (!snapX && !snapY) {
    return { rect: next, guides: [] };
  }

  let w = next.width;
  let h = next.height;

  // Map world-space AABB edge adjustment back to local width/height change.
  // For single-axis handles, use the dominant projection; for corner handles, apply both.
  if (sx !== 0 && sy === 0) {
    // Only local width changes.
    if (snapX && absCos >= 0.25) {
      w += (snapX.delta * snapX.sign) / absCos;
    } else if (snapY && absSin >= 0.25) {
      w += (snapY.delta * snapY.sign) / absSin;
    }
  } else if (sy !== 0 && sx === 0) {
    // Only local height changes.
    if (snapY && absCos >= 0.25) {
      h += (snapY.delta * snapY.sign) / absCos;
    } else if (snapX && absSin >= 0.25) {
      h += (snapX.delta * snapX.sign) / absSin;
    }
  } else {
    // Corner handle: both width and height can adjust.
    if (absCos >= absSin) {
      if (snapX && absCos >= 0.25) w += (snapX.delta * snapX.sign) / absCos;
      if (snapY && absCos >= 0.25) h += (snapY.delta * snapY.sign) / absCos;
    } else {
      if (snapY && absSin >= 0.25) w += (snapY.delta * snapY.sign) / absSin;
      if (snapX && absSin >= 0.25) h += (snapX.delta * snapX.sign) / absSin;
    }
  }

  if (keepRatio) {
    const ratio = base.width / base.height;
    const widthDriven = absCos >= absSin ? Boolean(snapX) : Boolean(snapY);
    if (widthDriven) h = w / ratio;
    else w = h * ratio;
  }

  w = r1(clamp(w, minW, maxW));
  h = r1(clamp(h, minH, maxH));

  // Re-anchor the opposite corner/edge in world space identically to applyResizeBox.
  const rot = (px: number, py: number) => ({ x: px * cos - py * sin, y: px * sin + py * cos });
  const cx0 = base.x + base.width / 2;
  const cy0 = base.y + base.height / 2;
  const oldA = rot((-sx * base.width) / 2, (-sy * base.height) / 2);
  const newA = rot((-sx * w) / 2, (-sy * h) / 2);
  const cx = cx0 + oldA.x - newA.x;
  const cy = cy0 + oldA.y - newA.y;

  const snappedRect: BoxRect = {
    x: r1(cx - w / 2),
    y: r1(cy - h / 2),
    width: w,
    height: h,
    rotation: next.rotation,
  };
  const snappedAabb = rotatedBounds(snappedRect);
  const guides: SnapGuide[] = [];
  if (snapX) {
    guides.push(
      ...collectGuides('x', [snappedAabb.left, snappedAabb.right], snappedAabb.top, snappedAabb.bottom, xTargets),
    );
  }
  if (snapY) {
    guides.push(
      ...collectGuides('y', [snappedAabb.top, snappedAabb.bottom], snappedAabb.left, snappedAabb.right, yTargets),
    );
  }
  return { rect: snappedRect, guides };
}

/**
 * True when any part of the rotated bounding box overflows the frame width
 * or (for fixed-height blocks) the block height.
 */
export function isOutOfBounds(rect: BoxRect, frameW: number, blockH: number | null): boolean {
  const aabb = rotatedBounds(rect);
  if (aabb.left < -OOB_EPSILON || aabb.right > frameW + OOB_EPSILON || aabb.top < -OOB_EPSILON) {
    return true;
  }
  if (blockH !== null && aabb.bottom > blockH + OOB_EPSILON) {
    return true;
  }
  return false;
}
