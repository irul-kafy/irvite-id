import type { AnchorY, CanvasElementKind } from '../../preview/preview-types';
import { MUSIC_TOGGLE_LIMITS } from '../../utils/config-normalizer';

export const MIN_ELEMENT_WIDTH_PX = 8;
export const MAX_ELEMENT_WIDTH_PX = 600;
export const MAX_ELEMENT_HEIGHT_PX = 2400;
export const MIN_VISIBLE_PX = 24;
/** API range for element x/y (template-config.dto.ts); the studio never writes outside it. */
export const POSITION_MIN_PX = -200;
export const POSITION_MAX_PX = 2600;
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

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type ResizeMode = 'box' | 'text' | 'widthOnly';
export type Rect = { x: number; y: number; width: number; height: number; rotation: number };

export function resizeModeOf(kind: CanvasElementKind): ResizeMode {
  if (kind === 'text' || kind === 'button') return 'text';
  // A music toggle is square: its height follows the width.
  if (kind === 'divider' || kind === 'widget' || kind === 'musicToggle') return 'widthOnly';
  return 'box';
}

export function handlesFor(mode: ResizeMode): HandleId[] {
  if (mode === 'text') return ['nw', 'ne', 'e', 'se', 'sw', 'w'];
  if (mode === 'widthOnly') return ['e', 'w'];
  return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Width range of a resize while it is dragged; a music button is a button size (24 to 96 px). */
export function widthLimitsOf(kind: CanvasElementKind): { minW: number; maxW: number } {
  if (kind === 'musicToggle') return { minW: MUSIC_TOGGLE_LIMITS.sizeMin, maxW: MUSIC_TOGGLE_LIMITS.sizeMax };
  return { minW: MIN_ELEMENT_WIDTH_PX, maxW: MAX_ELEMENT_WIDTH_PX };
}

/** Round to 1 px and avoid -0 (matters for strict equality). */
const r1 = (v: number) => Math.round(v) + 0;

/**
 * Resize a (possibly rotated) box by dragging `handle`. The opposite edge or
 * corner stays fixed in world space. `deltaClient` is the pointer movement in
 * client px; `scale` is the layout scale (client px per design px).
 */
export function applyResizeBox(
  base: Rect,
  handle: HandleId,
  deltaClient: { dx: number; dy: number },
  scale: number,
  opts: { keepRatio: boolean; minW?: number; minH?: number; maxW?: number; maxH?: number },
): Rect {
  const s = scale > 0 ? scale : 1;
  const minW = opts.minW ?? MIN_ELEMENT_WIDTH_PX;
  const minH = opts.minH ?? MIN_ELEMENT_WIDTH_PX;
  const maxW = opts.maxW ?? MAX_ELEMENT_WIDTH_PX;
  const maxH = opts.maxH ?? MAX_ELEMENT_HEIGHT_PX;
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;

  const rad = (base.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Rotate the client delta into the element's local axes (angle = -rotation).
  const lx = (deltaClient.dx * cos + deltaClient.dy * sin) / s;
  const ly = (-deltaClient.dx * sin + deltaClient.dy * cos) / s;

  let w = base.width + sx * lx;
  let h = base.height + sy * ly;

  if (opts.keepRatio && sx !== 0 && sy !== 0 && base.width > 0 && base.height > 0) {
    const ratio = base.width / base.height;
    const relW = Math.abs(w / base.width - 1);
    const relH = Math.abs(h / base.height - 1);
    // Dragging past the opposite corner makes w/h <= 0: floor the winning side first.
    if (relW >= relH) {
      w = Math.max(w, 1);
      h = w / ratio;
    } else {
      h = Math.max(h, 1);
      w = h * ratio;
    }
    const over = Math.min(maxW / w, maxH / h, 1);
    const under = Math.max(minW / w, minH / h, 1);
    const f = over < 1 ? over : under;
    w *= f;
    h *= f;
  } else {
    w = clamp(w, minW, maxW);
    h = clamp(h, minH, maxH);
  }
  w = r1(w);
  h = r1(h);

  // Keep the opposite anchor fixed in world space.
  const rot = (px: number, py: number) => ({ x: px * cos - py * sin, y: px * sin + py * cos });
  const cx0 = base.x + base.width / 2;
  const cy0 = base.y + base.height / 2;
  const oldA = rot((-sx * base.width) / 2, (-sy * base.height) / 2);
  const newA = rot((-sx * w) / 2, (-sy * h) / 2);
  const cx = cx0 + oldA.x - newA.x;
  const cy = cy0 + oldA.y - newA.y;
  return { x: r1(cx - w / 2), y: r1(cy - h / 2), width: w, height: h, rotation: base.rotation };
}

export function textScaleFactor(base: Rect, next: Rect): number {
  return base.width > 0 ? next.width / base.width : 1;
}

/**
 * Keep at least MIN_VISIBLE_PX of the box inside the frame (x) and block (y), and always
 * inside the API range -200..2600. `blockH` null (auto-height blocks grow with content)
 * means no block-derived upper bound on y.
 */
export function clampIntoFrame(
  r: Pick<Rect, 'x' | 'y' | 'width' | 'height'>,
  frameW: number,
  blockH: number | null,
): { x: number; y: number } {
  const maxX = Math.min(POSITION_MAX_PX, frameW - MIN_VISIBLE_PX);
  const maxY = blockH === null ? POSITION_MAX_PX : Math.min(POSITION_MAX_PX, blockH - MIN_VISIBLE_PX);
  return {
    x: clamp(r.x, Math.max(POSITION_MIN_PX, MIN_VISIBLE_PX - r.width), maxX),
    y: clamp(r.y, Math.max(POSITION_MIN_PX, MIN_VISIBLE_PX - r.height), maxY),
  };
}

/**
 * The box is mirrored with CSS scale(-1), so a DOM handle sits on the opposite
 * side on screen. Map the pressed DOM handle to the side it visually occupies.
 */
export function visualHandle(handle: HandleId, flipX: boolean, flipY: boolean): HandleId {
  let h: string = handle;
  if (flipX) h = h.replace('e', 'E').replace('w', 'e').replace('E', 'w');
  if (flipY) h = h.replace('n', 'N').replace('s', 'n').replace('N', 's');
  return h as HandleId;
}
