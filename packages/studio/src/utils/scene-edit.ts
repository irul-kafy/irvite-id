/** Panggung 3D: what the studio controls do to the numbers, so every slider position stays savable. */

import { SCENE_LIMITS, normalizeElementScene, usablePassAt, type ElementScene, type SceneHold } from './scene-math';

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Width of a new stop, and the smallest room it is still put in (percent of the journey). */
const HOLD_WIDTH = 8;
const HOLD_MIN_ROOM = 4;

/** Distance slider (0 = right in front of the camera, 100 = farthest): equal steps look equally different. */
export function passFromStep(at: number, step: number): number {
  const distance = (SCENE_LIMITS.passMax - at) ** (clamp(step, 0, 100) / 100);
  return clamp(Math.round(at + distance), at + SCENE_LIMITS.minGap, SCENE_LIMITS.passMax);
}

export function distanceStep(at: number, passAt: number): number {
  const distance = Math.max(SCENE_LIMITS.minGap, passAt - at);
  return clamp((100 * Math.log(distance)) / Math.log(SCENE_LIMITS.passMax - at), 0, 100);
}

/** Keeps `from < to`: the end that was just moved stays, the other one gives way. */
function orderRange(from: number, to: number, movedFrom: boolean): { from: number; to: number } {
  const a = clamp(from, 0, 99);
  const b = clamp(to, 1, 100);
  if (b > a) return { from: a, to: b };
  return movedFrom ? { from: a, to: a + 1 } : { from: b - 1, to: b };
}

/** Element settings after one control moved; undefined when nothing is left to store. */
export function patchElementScene(
  scene: ElementScene | undefined,
  patch: Partial<ElementScene>,
  holds: readonly SceneHold[] = [],
): ElementScene | undefined {
  const before = scene ?? { at: 0 };
  const next: ElementScene = { ...before, ...patch };
  // Moving the layout point takes the distance along, so the layer keeps its depth.
  if (patch.at !== undefined && !('passAt' in patch) && before.passAt !== undefined) {
    next.passAt = Math.min(SCENE_LIMITS.passMax, before.passAt + patch.at - before.at);
  }
  if (next.passAt !== undefined) next.passAt = usablePassAt(next.at, next.passAt, holds);
  if ((next.from ?? 0) > 0 && next.to !== undefined) Object.assign(next, orderRange(next.from!, next.to, 'from' in patch));
  else if (next.to !== undefined) next.to = Math.max(1, next.to);
  if (next.open) next.open = { side: next.open.side, ...orderRange(next.open.from, next.open.to, next.open.from !== before.open?.from) };
  const clean = normalizeElementScene(next, holds);
  const empty = !clean || (clean.passAt === undefined && clean.from === undefined && clean.to === undefined && !clean.open);
  return empty ? undefined : clean;
}

/** A new stop at `near`, or in the free room closest to it; null when there is no room or already enough stops. */
export function addHold(holds: readonly SceneHold[], near: number): SceneHold[] | null {
  if (holds.length >= SCENE_LIMITS.maxHolds) return null;
  let best: { index: number; lo: number; hi: number; away: number } | null = null;
  for (let index = 0; index <= holds.length; index++) {
    const lo = holds[index - 1]?.to ?? 0;
    const hi = holds[index]?.from ?? 100;
    if (hi - lo < HOLD_MIN_ROOM) continue;
    const away = near < lo ? lo - near : Math.max(0, near - hi);
    if (!best || away < best.away) best = { index, lo, hi, away };
  }
  if (!best) return null;
  const width = Math.min(HOLD_WIDTH, best.hi - best.lo);
  const from = clamp(Math.round(near), best.lo, best.hi - width);
  return [...holds.slice(0, best.index), { from, to: from + width }, ...holds.slice(best.index)];
}

/** One end of a stop moved; it never runs into its neighbours or its own other end. */
export function patchHold(holds: readonly SceneHold[], index: number, patch: Partial<SceneHold>): SceneHold[] {
  return holds.map((hold, i) => {
    if (i !== index) return hold;
    const from = patch.from === undefined ? hold.from : clamp(patch.from, holds[i - 1]?.to ?? 0, hold.to - 1);
    const to = patch.to === undefined ? hold.to : clamp(patch.to, from + 1, holds[i + 1]?.from ?? 100);
    return { from, to };
  });
}
