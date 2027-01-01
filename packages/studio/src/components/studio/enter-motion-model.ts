import type { CanvasElement } from '../../utils/template-studio-model';

/** Pure helpers behind the inspector "Animasi masuk" section (Fase D3). */

export type EnterTrigger = NonNullable<CanvasElement['enterTrigger']>;
export type EnterEffect = NonNullable<CanvasElement['enterEffect']>;

export const ENTER_TRIGGER_OPTIONS: ReadonlyArray<{ id: EnterTrigger; label: string }> = [
  { id: 'off', label: 'Tidak ada' },
  { id: 'open', label: 'Saat undangan dibuka' },
  { id: 'scroll', label: 'Saat digulir ke layar' },
];

export const ENTER_EFFECT_OPTIONS: ReadonlyArray<{ id: EnterEffect; label: string }> = [
  { id: 'none', label: 'Tanpa efek' },
  { id: 'fadeIn', label: 'Memudar' },
  { id: 'fadeInUp', label: 'Naik sambil memudar' },
  { id: 'fadeInDown', label: 'Turun sambil memudar' },
  { id: 'fadeInLeft', label: 'Dari kiri' },
  { id: 'fadeInRight', label: 'Dari kanan' },
  { id: 'zoomIn', label: 'Membesar' },
  { id: 'rollIn', label: 'Berputar masuk' },
  { id: 'backInUp', label: 'Memantul naik' },
  { id: 'blurIn', label: 'Pudar berkabut' },
  { id: 'wipeUp', label: 'Tersibak ke atas' },
  { id: 'wipeRight', label: 'Tersibak ke kanan' },
  { id: 'flipInX', label: 'Balik 3D atas' },
  { id: 'flipInY', label: 'Balik 3D samping' },
  { id: 'scaleDown', label: 'Kamera mundur' },
  { id: 'swingIn', label: 'Ayun masuk' },
  { id: 'bounceIn', label: 'Pantul penuh' },
  { id: 'standUp', label: 'Berdiri dari lipatan' },
];

export const ENTER_DELAY_RANGE = { min: 0, max: 5, step: 0.1, def: 0 } as const;
export const ENTER_DURATION_RANGE = { min: 0.2, max: 3, step: 0.1, def: 0.8 } as const;
export const ENTER_DISTANCE_RANGE = { min: 0, max: 120, step: 4, def: 24 } as const;

const DISTANCE_EFFECTS: ReadonlySet<EnterEffect> = new Set<EnterEffect>([
  'fadeInUp',
  'fadeInDown',
  'fadeInLeft',
  'fadeInRight',
  'rollIn',
  'backInUp',
]);

/** Effects that translate using `--gt-enter-dist` (not fadeIn, zoomIn, or none). */
export function effectUsesDistance(effect: EnterEffect): boolean {
  return DISTANCE_EFFECTS.has(effect);
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export interface EnterMotionState {
  trigger: EnterTrigger;
  effect: EnterEffect;
  delaySec: number;
  durationSec: number;
  distancePx: number;
  effectDisabled: boolean;
  controlsDisabled: boolean;
  showDistance: boolean;
}

/** Normalized, safely clamped inspector view model for an element's enter animation. */
export function enterMotionState(el: CanvasElement): EnterMotionState {
  const trigger: EnterTrigger =
    el.enterTrigger === 'off' || el.enterTrigger === 'open' || el.enterTrigger === 'scroll'
      ? el.enterTrigger
      : 'open';
  const effect: EnterEffect = ENTER_EFFECT_OPTIONS.some((o) => o.id === el.enterEffect)
    ? (el.enterEffect as EnterEffect)
    : 'fadeIn';
  const effectDisabled = trigger === 'off';
  const controlsDisabled = trigger === 'off' || effect === 'none';

  return {
    trigger,
    effect,
    delaySec: clampFinite(el.enterDelaySec, ENTER_DELAY_RANGE.min, ENTER_DELAY_RANGE.max, ENTER_DELAY_RANGE.def),
    durationSec: clampFinite(el.enterDurationSec, ENTER_DURATION_RANGE.min, ENTER_DURATION_RANGE.max, ENTER_DURATION_RANGE.def),
    distancePx: clampFinite(el.enterDistancePx, ENTER_DISTANCE_RANGE.min, ENTER_DISTANCE_RANGE.max, ENTER_DISTANCE_RANGE.def),
    effectDisabled,
    controlsDisabled,
    showDistance: effectUsesDistance(effect),
  };
}
