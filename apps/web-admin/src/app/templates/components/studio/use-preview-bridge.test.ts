import test from 'node:test';
import assert from 'node:assert';
import { sanitizeTransformPatch } from './use-preview-bridge';

test('transform patch keeps finite numbers and known anchors only', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ x: 10, y: 20.5, width: 120, rotation: -15, anchorY: 'bottom' }), {
    x: 10,
    y: 20.5,
    width: 120,
    rotation: -15,
    anchorY: 'bottom',
  });
  assert.deepStrictEqual(sanitizeTransformPatch({ x: Number.NaN, y: '5', width: Infinity, anchorY: 'middle', z: 3 }), null);
  assert.deepStrictEqual(sanitizeTransformPatch({ y: 4, anchorY: 'javascript:' }), { y: 4 });
});

test('transform patch rejects non-objects', () => {
  for (const raw of [null, undefined, 3, 'x', []]) assert.strictEqual(sanitizeTransformPatch(raw), null);
});
