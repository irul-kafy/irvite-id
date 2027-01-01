/**
 * Panggung 3D: camera maths and data cleaning. Pure, no DOM and no studio imports, because the guest
 * page bundles this file too. Scroll positions are percent of the journey (0..100).
 */

export interface SceneHold {
  from: number;
  to: number;
}

/** A block whose stage sticks to the screen while the guest scrolls `screens` screens. */
export interface BlockScene {
  /** 2..12 */
  screens: number;
  /** 20..80: height of the vanishing point on the 390×844 frame. */
  horizonPct: number;
  /** 0..100, 0 = off */
  tilt: number;
  /** The camera stands still inside these ranges. */
  holds?: SceneHold[];
}

export interface ElementSceneOpen {
  side: 'left' | 'right' | 'up';
  from: number;
  to: number;
}

export interface ElementScene {
  /** The element looks exactly as laid out here. */
  at: number;
  /** The camera flies past it here; missing = stuck to the screen (no depth). */
  passAt?: number;
  from?: number;
  to?: number;
  open?: ElementSceneOpen;
}

export const SCENE_LIMITS = {
  maxScenes: 3,
  screensMin: 2,
  screensMax: 12,
  screensDefault: 5,
  horizonMin: 20,
  horizonMax: 80,
  horizonDefault: 50,
  tiltDefault: 40,
  maxHolds: 6,
  passMax: 1000,
  /** Smallest camera distance between `at` and `passAt`. */
  minGap: 1,
} as const;

/** The studio frame the elements are laid out in. */
const REF_HEIGHT = 844;
/** Percent of the journey used to brake before a stop and to speed up after it. */
const BRAKE = 2;
/** Percent of the journey an element takes to fade in or out. */
const FADE = 2;
/** Camera distance over which a layer fades right before it is passed. */
const PASS_FADE = 3;
const CAMERA_STEPS = 2000;

export type Camera = (s: number) => number;

/** Camera position for a scroll position: straight on, easing into and out of every stop. */
export function createCamera(holds: readonly SceneHold[] = []): Camera {
  if (holds.length === 0) return (s) => s;
  const speedAt = (s: number): number => {
    let speed = 1;
    for (const h of holds) {
      if (s >= h.from && s <= h.to) return 0;
      const away = s < h.from ? h.from - s : s - h.to;
      if (away < BRAKE) speed = Math.min(speed, away / BRAKE);
    }
    return speed;
  };
  const step = 100 / CAMERA_STEPS;
  const travelled = new Float64Array(CAMERA_STEPS + 1);
  for (let i = 1; i <= CAMERA_STEPS; i++) travelled[i] = travelled[i - 1]! + speedAt((i - 0.5) * step) * step;
  const end = travelled[CAMERA_STEPS]!;
  return (s) => {
    if (s <= 0) return s;
    if (s >= 100) return end + (s - 100);
    const pos = s / step;
    const i = Math.floor(pos);
    return travelled[i]! + (travelled[i + 1]! - travelled[i]!) * (pos - i);
  };
}

/** Camera distance between two scroll positions, ignoring the braking. The API has the same rule. */
export function cameraGap(at: number, passAt: number, holds: readonly SceneHold[] = []): number {
  let gap = passAt - at;
  for (const h of holds) gap -= Math.max(0, Math.min(passAt, h.to) - Math.max(at, h.from));
  return gap;
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

export interface LayerState {
  scale: number;
  opacity: number;
  visible: boolean;
  /** How close the layer is to the camera (0 = far or stuck to the screen, 1.5 = about to pass). */
  near: number;
  /** 0 = closed, 1 = open. */
  open: number;
}

/** Scroll range in which the fade of `from` and `to` is complete. */
function shownRange(el: ElementScene | undefined): { lo: number; hi: number; ramp: number } {
  const from = el?.from ?? 0;
  const to = el?.to ?? 100;
  const ramp = Math.min(FADE, Math.max(0, to - from) / 2);
  return { lo: from > 0 ? from + ramp : 0, hi: to < 100 ? to - ramp : 100, ramp };
}

export function layerState(el: ElementScene | undefined, cam: Camera, s: number): LayerState {
  if (!el) return { scale: 1, opacity: 1, visible: true, near: 0, open: 0 };
  const { ramp } = shownRange(el);
  let opacity = 1;
  if (el.from !== undefined && el.from > 0) opacity = Math.min(opacity, (s - el.from) / (ramp || 1));
  if (el.to !== undefined && el.to < 100) opacity = Math.min(opacity, (el.to - s) / (ramp || 1));
  let scale = 1;
  let near = 0;
  if (el.passAt !== undefined) {
    const distance = Math.max(0.25, cam(el.passAt) - cam(el.at));
    const left = cam(el.passAt) - cam(s);
    // Never divides by zero: past this point the layer is invisible anyway.
    scale = distance / Math.max(left, distance / 60);
    near = left > 0 ? clamp(12 / left, 0, 1.5) : 1.5;
    opacity = Math.min(opacity, left / Math.min(PASS_FADE, distance / 2));
  }
  let open = 0;
  if (el.open) {
    const p = clamp((s - el.open.from) / (el.open.to - el.open.from), 0, 1);
    open = p * p * (3 - 2 * p);
  }
  opacity = clamp(opacity, 0, 1);
  return { scale, opacity, visible: opacity > 0, near, open };
}

/** Extra zoom that lets a layer drawn for 390×844 cover a taller screen. */
export function sceneCoverScale(heightPx: number, scale: number): number {
  return Math.max(1, heightPx / (REF_HEIGHT * scale));
}

/**
 * Transform (origin 0 0) of a depth layer whose element is laid out from the centre of the stage.
 * Everything in the scene hangs from that centre, so layers keep fitting together on every screen.
 */
export function layerTransform(a: {
  width: number;
  height: number;
  scale: number;
  horizonPct: number;
  k: number;
  shiftX?: number;
  shiftY?: number;
}): { x: number; y: number; k: number } {
  const cover = sceneCoverScale(a.height, a.scale);
  const k = a.k * cover;
  const horizonY = a.height / 2 + (a.horizonPct / 100 - 0.5) * REF_HEIGHT * a.scale * cover;
  return {
    x: (a.width / 2) * (1 - k) + (a.shiftX ?? 0),
    y: horizonY * (1 - a.k) + (a.height / 2) * a.k * (1 - cover) + (a.shiftY ?? 0),
    k,
  };
}

/**
 * Scroll positions shown to guests who turned motion off: the start, every stop, the end, and one more
 * for each element that none of those would show.
 */
export function reducedStops(scene: BlockScene, elements: readonly { scene?: ElementScene }[]): number[] {
  const cam = createCamera(scene.holds);
  const stops = [0, ...(scene.holds ?? []).map((h) => (h.from + h.to) / 2), 100];
  for (const { scene: el } of elements) {
    if (!el) continue;
    const shown = stops.some((s) => {
      const st = layerState(el, cam, s);
      // A layer that is still tiny or already huge does not count as shown.
      return st.opacity > 0.99 && st.scale > 0.6 && st.scale < 3;
    });
    if (shown) continue;
    const { lo, hi } = shownRange(el);
    stops.push(el.passAt !== undefined ? clamp(el.at, lo, Math.max(lo, hi)) : (lo + hi) / 2);
  }
  return [...new Set(stops)].sort((a, b) => a - b);
}

/** Where the studio timeline goes when this element is selected: as laid out and fully shown. */
export function editPoint(el: ElementScene | undefined, current: number): number {
  const { lo, hi } = shownRange(el);
  return clamp(el?.passAt !== undefined ? el.at : current, lo, Math.max(lo, hi));
}

// ── Cleaning up stored data ──

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOr = (v: unknown, min: number, max: number, fallback: number): number => (num(v) ? clamp(v, min, max) : fallback);

export function normalizeBlockScene(raw: unknown): BlockScene | undefined {
  if (!isRecord(raw)) return undefined;
  const L = SCENE_LIMITS;
  const scene: BlockScene = {
    screens: Math.round(numOr(raw.screens, L.screensMin, L.screensMax, L.screensDefault)),
    horizonPct: numOr(raw.horizonPct, L.horizonMin, L.horizonMax, L.horizonDefault),
    tilt: numOr(raw.tilt, 0, 100, L.tiltDefault),
  };
  const holds: SceneHold[] = [];
  for (const h of Array.isArray(raw.holds) ? raw.holds : []) {
    if (holds.length >= L.maxHolds) break;
    if (!isRecord(h) || !num(h.from) || !num(h.to)) continue;
    const from = clamp(h.from, 0, 100);
    const to = clamp(h.to, 0, 100);
    if (to > from && from >= (holds.at(-1)?.to ?? 0)) holds.push({ from, to });
  }
  if (holds.length > 0) scene.holds = holds;
  return scene;
}

/** Smallest `passAt` the camera can really fly past, never below the asked one. */
export function usablePassAt(at: number, passAt: number, holds: readonly SceneHold[] = []): number {
  let pass = clamp(passAt, at + SCENE_LIMITS.minGap, SCENE_LIMITS.passMax);
  while (cameraGap(at, pass, holds) < SCENE_LIMITS.minGap && pass < SCENE_LIMITS.passMax) pass += 1;
  return pass;
}

export function normalizeElementScene(raw: unknown, holds: readonly SceneHold[] = []): ElementScene | undefined {
  if (!isRecord(raw)) return undefined;
  const scene: ElementScene = { at: numOr(raw.at, 0, 100, 0) };
  if (num(raw.passAt)) scene.passAt = usablePassAt(scene.at, raw.passAt, holds);
  if (num(raw.from) && raw.from > 0) scene.from = clamp(raw.from, 0, 100);
  if (num(raw.to) && raw.to < 100 && raw.to > (scene.from ?? 0)) scene.to = raw.to;
  const open = raw.open;
  if (isRecord(open) && (open.side === 'left' || open.side === 'right' || open.side === 'up') && num(open.from) && num(open.to)) {
    const from = clamp(open.from, 0, 100);
    const to = clamp(open.to, 0, 100);
    if (to > from) scene.open = { side: open.side, from, to };
  }
  return scene;
}
