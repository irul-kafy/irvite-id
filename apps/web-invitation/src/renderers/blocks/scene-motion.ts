/** Panggung 3D: scroll, smoothing and tilt. The camera itself is in `studio/utils/scene-math`. */

import { BLOCK_LIMITS, type NormalizedBlock } from '../../utils/config-normalizer';

/** Time constant of the camera's smoothing: small enough to feel attached to the finger. */
const SMOOTH_MS = 90;
/** Phone tilt (degrees away from how it is held) that gives the full sideways shift. */
const TILT_RANGE_X = 20;
const TILT_RANGE_Y = 25;
/** How fast a new way of holding the phone becomes the middle (share per reading). */
const TILT_RECENTER = 0.01;

export interface Tilt {
  x: number;
  y: number;
}

/**
 * Scroll length of the journey. It follows the column width only, so a phone's address bar that slides in or
 * out halfway cannot move the camera or the rest of the page.
 */
export function sceneLengthPx(screens: number, scale: number): number {
  return screens * BLOCK_LIMITS.refHeight * scale;
}

/** Position on the journey (0..100) from the section's top edge. */
export function sceneProgress(sectionTop: number, lengthPx: number): number {
  if (!(lengthPx > 0)) return 0;
  // `|| 0`: no negative zero.
  return Math.min(100, Math.max(0, (-sectionTop / lengthPx) * 100)) || 0;
}

export function smoothTowards(current: number, target: number, dtMs: number): number {
  const next = current + (target - current) * (1 - Math.exp(-dtMs / SMOOTH_MS));
  return Math.abs(target - next) < 0.005 ? target : next;
}

export function nearestStop(stops: readonly number[], at: number): number {
  let best = stops[0] ?? 0;
  for (const s of stops) if (Math.abs(s - at) < Math.abs(best - at)) best = s;
  return best;
}

const clampUnit = (v: number): number => Math.min(1, Math.max(-1, v));

/** Tilt from a phone reading, measured from the angle the guest normally holds it at (`base`). */
export function orientationTilt(base: Tilt | null, gamma: number, beta: number): Tilt & { base: Tilt } {
  const from = base ?? { x: gamma, y: beta };
  return {
    x: clampUnit((gamma - from.x) / TILT_RANGE_X),
    y: clampUnit((beta - from.y) / TILT_RANGE_Y),
    base: {
      x: from.x + (gamma - from.x) * TILT_RECENTER,
      y: from.y + (beta - from.y) * TILT_RECENTER,
    },
  };
}

/** Slow sway for devices without a sensor or mouse. */
export function idleTilt(nowMs: number): Tilt {
  return { x: 0.5 * Math.sin(nowMs / 1900), y: 0.3 * Math.sin(nowMs / 2700) };
}

export interface TiltSource {
  read(nowMs: number): Tilt;
  stop(): void;
}

/** Follows the phone's tilt or the mouse; sways on its own until one of them speaks. */
export function createTiltSource(win: Window): TiltSource {
  // Inside a frame that may not read the sensor (Studio, demo) the browser logs an error for every try.
  const policy = (win.document as Document & { featurePolicy?: { allowsFeature(name: string): boolean } } | undefined)?.featurePolicy;
  const sensor = !policy || policy.allowsFeature('accelerometer');
  let latest: Tilt | null = null;
  let base: Tilt | null = null;
  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || e.beta === null) return;
    const next = orientationTilt(base, e.gamma, e.beta);
    base = next.base;
    latest = { x: next.x, y: next.y };
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    latest = {
      x: clampUnit((e.clientX / win.innerWidth) * 2 - 1),
      y: clampUnit((e.clientY / win.innerHeight) * 2 - 1),
    };
  };
  if (sensor) win.addEventListener('deviceorientation', onOrientation, { passive: true });
  win.addEventListener('pointermove', onPointer, { passive: true });
  return {
    read: (nowMs) => latest ?? idleTilt(nowMs),
    stop: () => {
      win.removeEventListener('deviceorientation', onOrientation);
      win.removeEventListener('pointermove', onPointer);
    },
  };
}

export interface PressHold {
  press(at: number): void;
  stop(): void;
}

/**
 * Studio: picking an element moves the timeline to where that element looks as laid out. When the same press
 * goes on to drag it, the camera would fly off under the pointer, so it waits for the release.
 */
export function createPressHold(win: Window, onChange: (at: number | null) => void): PressHold {
  let held = false;
  const stop = () => {
    held = false;
    win.removeEventListener('pointerup', release);
    win.removeEventListener('pointercancel', release);
  };
  const release = () => {
    stop();
    onChange(null);
  };
  return {
    press: (at) => {
      if (held) return;
      held = true;
      win.addEventListener('pointerup', release);
      win.addEventListener('pointercancel', release);
      onChange(at);
    },
    stop,
  };
}

export function needsTiltPermission(blocks: readonly NormalizedBlock[]): boolean {
  return blocks.some((b) => !b.hidden && (b.scene?.tilt ?? 0) > 0);
}

/** iPhone only hands out tilt after asking, and only inside a tap. Refusing is fine: the scene just sways. */
export function requestTiltPermission(): void {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
  if (typeof ask !== 'function') return;
  try {
    void ask.call(DeviceOrientationEvent).catch(() => undefined);
  } catch {
    // Older iOS throws outside a tap: the scene just sways.
  }
}
