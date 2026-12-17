import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rotatedBounds,
  snapMoveRect,
  snapResizeRect,
  isOutOfBounds,
  SNAP_THRESHOLD_PX,
  type BoxRect,
} from './snap-math';

test('snap-math: rotatedBounds, 6px snap, Alt disable, 90deg resize snap, and OOB', () => {
  assert.strictEqual(SNAP_THRESHOLD_PX, 6);

  const b90 = rotatedBounds({ x: 50, y: 100, width: 100, height: 40, rotation: 90 });
  assert.ok(Math.abs(b90.left - 80) < 1e-6);
  assert.ok(Math.abs(b90.bottom - 170) < 1e-6);

  const frame = { width: 390, height: 600 };
  const moved = snapMoveRect({ x: 151, y: 100, width: 100, height: 40 }, [], frame);
  assert.strictEqual(moved.x, 145);
  assert.ok(moved.guides.length > 0);

  const altDisabled = snapMoveRect({ x: 151, y: 100, width: 100, height: 40 }, [], frame, { disabled: true });
  assert.strictEqual(altDisabled.x, 151);
  assert.deepStrictEqual(altDisabled.guides, []);

  const sibling: BoxRect = { x: 240, y: 80, width: 80, height: 60 };
  const resized = snapResizeRect(
    { x: 50, y: 80, width: 100, height: 60, rotation: 0 },
    { x: 50, y: 80, width: 186, height: 60, rotation: 0 },
    'e',
    [sibling],
    frame,
  );
  assert.strictEqual(resized.rect.width, 190);

  assert.strictEqual(
    isOutOfBounds({ x: 10, y: 100, width: 100, height: 100, rotation: 45 }, 390, 600),
    true,
  );
  assert.strictEqual(
    isOutOfBounds({ x: 40, y: 100, width: 100, height: 100, rotation: 0 }, 390, null),
    false,
  );
});
