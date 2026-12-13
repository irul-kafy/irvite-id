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
