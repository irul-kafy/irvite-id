import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSET_DRAG_TYPE, PRESET_DRAG_TYPE, parseDropPayload } from './studio-drop';

const dt = (data: Record<string, string>) => ({ getData: (t: string) => data[t] ?? '' });

test('parseDropPayload reads a preset kind', () => {
  assert.deepEqual(parseDropPayload(dt({ [PRESET_DRAG_TYPE]: 'photo' })), { kind: 'preset', preset: 'photo' });
});

test('parseDropPayload reads a photo order', () => {
  assert.deepEqual(parseDropPayload(dt({ [ASSET_DRAG_TYPE]: '3' })), { kind: 'photo', order: 3 });
  assert.deepEqual(parseDropPayload(dt({ [ASSET_DRAG_TYPE]: '0' })), { kind: 'photo', order: 0 });
  assert.deepEqual(parseDropPayload(dt({ [ASSET_DRAG_TYPE]: '23' })), { kind: 'photo', order: 23 });
});

test('parseDropPayload rejects bad orders and unknown presets', () => {
  for (const bad of ['x', '-1', '24', '1.5', '', ' ', '1e1']) {
    assert.equal(parseDropPayload(dt({ [ASSET_DRAG_TYPE]: bad })), null, bad);
  }
  assert.equal(parseDropPayload(dt({ [PRESET_DRAG_TYPE]: 'nope' })), null);
  assert.equal(parseDropPayload(dt({})), null);
});

test('parseDropPayload lets the asset win when both are present', () => {
  assert.deepEqual(parseDropPayload(dt({ [PRESET_DRAG_TYPE]: 'photo', [ASSET_DRAG_TYPE]: '2' })), { kind: 'photo', order: 2 });
});

import { createPendingDrop } from './studio-drop';

function fakeTimers() {
  const fns = new Map<number, () => void>();
  let id = 0;
  return {
    setTimer: (fn: () => void) => {
      fns.set(++id, fn);
      return id;
    },
    clearTimer: (h: number) => void fns.delete(h),
    fire: () => [...fns.values()].forEach((fn) => fn()),
    pending: () => fns.size,
  };
}

test('createPendingDrop falls back with the same photo order when no hit arrives', () => {
  const t = fakeTimers();
  const fallbacks: unknown[] = [];
  const drop = createPendingDrop<{ kind: 'photo'; order: number }>({ timeoutMs: 1500, onFallback: (i) => fallbacks.push(i), ...t });
  drop.start({ kind: 'photo', order: 7 });
  t.fire();
  assert.deepEqual(fallbacks, [{ kind: 'photo', order: 7 }]);
  assert.equal(drop.take(), null);
});

test('createPendingDrop take() hands the item over once and cancels the fallback', () => {
  const t = fakeTimers();
  const fallbacks: unknown[] = [];
  const drop = createPendingDrop<number>({ timeoutMs: 1500, onFallback: (i) => fallbacks.push(i), ...t });
  drop.start(3);
  assert.equal(drop.take(), 3);
  assert.equal(drop.take(), null);
  t.fire();
  assert.deepEqual(fallbacks, []);
});

test('createPendingDrop start() replaces the previous pending item', () => {
  const t = fakeTimers();
  const drop = createPendingDrop<number>({ timeoutMs: 1500, onFallback: () => {}, ...t });
  drop.start(1);
  drop.start(2);
  assert.equal(t.pending(), 1);
  assert.equal(drop.take(), 2);
});

test('a dropped video preset is ignored (the Video tile is click-only)', () => {
  assert.equal(parseDropPayload(dt({ [PRESET_DRAG_TYPE]: 'video' })), null);
});
