import test from 'node:test';
import assert from 'node:assert';
import { sanitizeElementRect, sanitizeHitResult, sanitizeTransformPatch } from './use-preview-bridge';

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


test('hit result keeps a block id (or null) and a finite yPx', () => {
  assert.deepStrictEqual(sanitizeHitResult({ blockId: 'blk_a', yPx: 120.5 }), { blockId: 'blk_a', yPx: 120.5 });
  assert.deepStrictEqual(sanitizeHitResult({ blockId: null, yPx: 0 }), { blockId: null, yPx: 0 });
  assert.strictEqual(sanitizeHitResult({ blockId: 'blk_a', yPx: Number.NaN }), null);
  assert.strictEqual(sanitizeHitResult({ blockId: 'blk_a', yPx: Infinity }), null);
  assert.strictEqual(sanitizeHitResult({ blockId: 5, yPx: 1 }), null);
  assert.strictEqual(sanitizeHitResult({ blockId: 'x'.repeat(200), yPx: 1 }), null);
  assert.strictEqual(sanitizeHitResult(null), null);
});

test('element rect keeps finite numbers only; null rect means hidden', () => {
  assert.deepStrictEqual(sanitizeElementRect({ elementId: 'el_a', rect: { x: 1, y: 2, width: 3, height: 4 } }), {
    elementId: 'el_a',
    rect: { x: 1, y: 2, width: 3, height: 4 },
  });
  assert.deepStrictEqual(sanitizeElementRect({ elementId: 'el_a', rect: null }), { elementId: 'el_a', rect: null });
  assert.strictEqual(sanitizeElementRect({ elementId: 'el_a', rect: { x: 1, y: 2, width: Number.NaN, height: 4 } }), null);
  assert.strictEqual(sanitizeElementRect({ elementId: 'el_a', rect: { x: 1, y: 2, width: -3, height: 4 } }), null);
  assert.strictEqual(sanitizeElementRect({ elementId: '', rect: null }), null);
  assert.strictEqual(sanitizeElementRect({ elementId: 'el_a', rect: 'x' }), null);
});
