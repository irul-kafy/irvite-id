import test from 'node:test';
import assert from 'node:assert';
import { clientToFramePoint, toolbarPlacement } from './stage-geometry';

test('clientToFramePoint converts admin page coords to iframe viewport coords', () => {
  const p = clientToFramePoint({ x: 150, y: 260 }, { left: 100, top: 60 }, 0.5);
  assert.deepStrictEqual(p, { x: 100, y: 400 });
});

test('clientToFramePoint rejects bad scales and non-finite input', () => {
  assert.strictEqual(clientToFramePoint({ x: 1, y: 1 }, { left: 0, top: 0 }, 0), null);
  assert.strictEqual(clientToFramePoint({ x: Number.NaN, y: 1 }, { left: 0, top: 0 }, 1), null);
});

const OPTS = { scale: 0.5, offsetX: 9 * 0.5, offsetY: 9 * 0.5, frameW: 390, frameH: 844, toolbarH: 40, gap: 8 };

test('toolbar sits above the element, centered horizontally', () => {
  const p = toolbarPlacement({ x: 100, y: 400, width: 200, height: 60 }, OPTS);
  assert.deepStrictEqual(p, { left: 4.5 + 200 * 0.5, top: 4.5 + 400 * 0.5 - 8 - 40, below: false });
});

test('toolbar goes below an element near the top', () => {
  const p = toolbarPlacement({ x: 0, y: 10, width: 100, height: 50 }, OPTS);
  assert.ok(p);
  assert.strictEqual(p.below, true);
  assert.strictEqual(p.top, 4.5 + 60 * 0.5 + 8);
});

test('toolbar hides when the element is scrolled out of view or missing', () => {
  assert.strictEqual(toolbarPlacement(null, OPTS), null);
  assert.strictEqual(toolbarPlacement({ x: 0, y: -200, width: 100, height: 50 }, OPTS), null);
  assert.strictEqual(toolbarPlacement({ x: 0, y: 900, width: 100, height: 50 }, OPTS), null);
  assert.strictEqual(toolbarPlacement({ x: 0, y: 10, width: 0, height: 0 }, OPTS), null);
});
