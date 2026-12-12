import test from 'node:test';
import assert from 'node:assert';
import { applyMove, applyResize, applyRotate, anchorAfterDrop } from './drag-math';

test('applyMove divides client deltas by scale and rounds to 1px', () => {
  assert.deepStrictEqual(applyMove({ x: 10, y: 10 }, { dx: 24, dy: 12 }, 1.2), { x: 30, y: 20 });
  assert.deepStrictEqual(applyMove({ x: 0, y: 0 }, { dx: 1.4, dy: -1.6 }, 1), { x: 1, y: -2 });
});

test('applyResize clamps to 8..780', () => {
  assert.strictEqual(applyResize(100, -200, 1), 8);
  assert.strictEqual(applyResize(100, 5000, 1), 780);
  assert.strictEqual(applyResize(100, 30, 1.5), 120);
});

test('applyRotate returns degrees from the handle direction, snapping within 4deg', () => {
  const c = { x: 100, y: 100 };
  const at = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: c.x + Math.cos(rad) * 100, y: c.y + Math.sin(rad) * 100 };
  };
  assert.strictEqual(applyRotate(c, at(88)), 90);
  assert.strictEqual(applyRotate(c, at(3)), 0);
  assert.strictEqual(applyRotate(c, at(-87)), -90);
  assert.strictEqual(applyRotate(c, at(177)), 180);
  assert.strictEqual(applyRotate(c, at(-178)), -180);
  assert.strictEqual(applyRotate(c, at(45)), 45);
  assert.ok(applyRotate(c, at(-135)) === -135);
});

test('anchorAfterDrop splits the block in thirds', () => {
  assert.strictEqual(anchorAfterDrop(50, 600), 'top');
  assert.strictEqual(anchorAfterDrop(300, 600), 'center');
  assert.strictEqual(anchorAfterDrop(500, 600), 'bottom');
});
