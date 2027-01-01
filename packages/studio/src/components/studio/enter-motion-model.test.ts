import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement } from '../../utils/template-studio-model';
import {
  ENTER_DELAY_RANGE,
  ENTER_DISTANCE_RANGE,
  ENTER_DURATION_RANGE,
  ENTER_EFFECT_OPTIONS,
  ENTER_TRIGGER_OPTIONS,
  effectUsesDistance,
  enterMotionState,
} from './enter-motion-model';

const el = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'el_1',
  kind: 'text',
  label: 'Teks',
  scope: 'page',
  x: 0,
  y: 0,
  width: 120,
  zIndex: 1,
  opacity: 1,
  ...extra,
});

test('enter-motion options use Indonesian labels and expected values', () => {
  assert.deepStrictEqual(
    ENTER_TRIGGER_OPTIONS.map((o) => [o.id, o.label]),
    [
      ['off', 'Tidak ada'],
      ['open', 'Saat undangan dibuka'],
      ['scroll', 'Saat digulir ke layar'],
    ],
  );
  assert.deepStrictEqual(
    ENTER_EFFECT_OPTIONS.map((o) => [o.id, o.label]),
    [
      ['none', 'Tanpa efek'],
      ['fadeIn', 'Memudar'],
      ['fadeInUp', 'Naik sambil memudar'],
      ['fadeInDown', 'Turun sambil memudar'],
      ['fadeInLeft', 'Dari kiri'],
      ['fadeInRight', 'Dari kanan'],
      ['zoomIn', 'Membesar'],
      ['rollIn', 'Berputar masuk'],
      ['backInUp', 'Memantul naik'],
      ['blurIn', 'Pudar berkabut'],
      ['wipeUp', 'Tersibak ke atas'],
      ['wipeRight', 'Tersibak ke kanan'],
      ['flipInX', 'Balik 3D atas'],
      ['flipInY', 'Balik 3D samping'],
      ['scaleDown', 'Kamera mundur'],
      ['swingIn', 'Ayun masuk'],
      ['bounceIn', 'Pantul penuh'],
      ['standUp', 'Berdiri dari lipatan'],
    ],
  );
  assert.deepStrictEqual(ENTER_DELAY_RANGE, { min: 0, max: 5, step: 0.1, def: 0 });
  assert.deepStrictEqual(ENTER_DURATION_RANGE, { min: 0.2, max: 3, step: 0.1, def: 0.8 });
  assert.deepStrictEqual(ENTER_DISTANCE_RANGE, { min: 0, max: 120, step: 4, def: 24 });
});

test('effectUsesDistance returns true only for directional effects', () => {
  for (const eff of ['fadeInUp', 'fadeInDown', 'fadeInLeft', 'fadeInRight', 'rollIn', 'backInUp'] as const) {
    assert.strictEqual(effectUsesDistance(eff), true, `${eff} should use distance`);
  }
  for (const eff of [
    'none',
    'fadeIn',
    'zoomIn',
    'blurIn',
    'wipeUp',
    'wipeRight',
    'flipInX',
    'flipInY',
    'scaleDown',
    'swingIn',
    'bounceIn',
    'standUp',
  ] as const) {
    assert.strictEqual(effectUsesDistance(eff), false, `${eff} should not use distance`);
  }
});

test('enterMotionState defaults, disabled flags, showDistance, and clamping', () => {
  assert.deepStrictEqual(enterMotionState(el()), {
    trigger: 'open',
    effect: 'fadeIn',
    delaySec: 0,
    durationSec: 0.8,
    distancePx: 24,
    effectDisabled: false,
    controlsDisabled: false,
    showDistance: false,
  });

  const off = enterMotionState(el({ enterTrigger: 'off', enterEffect: 'fadeInUp' }));
  assert.strictEqual(off.effectDisabled, true);
  assert.strictEqual(off.controlsDisabled, true);
  assert.strictEqual(off.showDistance, true);

  const none = enterMotionState(el({ enterTrigger: 'scroll', enterEffect: 'none' }));
  assert.strictEqual(none.effectDisabled, false);
  assert.strictEqual(none.controlsDisabled, true);
  assert.strictEqual(none.showDistance, false);

  const low = enterMotionState(
    el({
      enterTrigger: 'scroll',
      enterEffect: 'fadeInUp',
      enterDelaySec: -2,
      enterDurationSec: 0,
      enterDistancePx: -10,
    }),
  );
  assert.strictEqual(low.delaySec, 0);
  assert.strictEqual(low.durationSec, 0.2);
  assert.strictEqual(low.distancePx, 0);
  assert.strictEqual(low.showDistance, true);

  const high = enterMotionState(
    el({
      enterTrigger: 'open',
      enterEffect: 'backInUp',
      enterDelaySec: 9,
      enterDurationSec: 10,
      enterDistancePx: 500,
    }),
  );
  assert.strictEqual(high.delaySec, 5);
  assert.strictEqual(high.durationSec, 3);
  assert.strictEqual(high.distancePx, 120);
  assert.strictEqual(high.showDistance, true);

  const bad = enterMotionState(
    el({
      enterTrigger: 'open',
      enterEffect: 'zoomIn',
      enterDelaySec: Number.NaN,
      enterDurationSec: Number.POSITIVE_INFINITY,
      enterDistancePx: Number.NaN,
    }),
  );
  assert.strictEqual(bad.delaySec, 0);
  assert.strictEqual(bad.durationSec, 0.8);
  assert.strictEqual(bad.distancePx, 24);
  assert.strictEqual(bad.showDistance, false);
});
