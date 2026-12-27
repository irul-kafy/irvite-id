import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rotatedBounds,
  snapMoveRect,
  snapResizeRect,
  isOutOfBounds,
  SNAP_THRESHOLD_PX,
  type BoxRect,
} from './snap-geometry';

test('SNAP_THRESHOLD_PX is 6', () => {
  assert.strictEqual(SNAP_THRESHOLD_PX, 6);
});

test('rotatedBounds: 0deg matches exact box edges and center', () => {
  const b = rotatedBounds({ x: 20, y: 40, width: 100, height: 60, rotation: 0 });
  assert.deepStrictEqual(b, {
    left: 20,
    right: 120,
    top: 40,
    bottom: 100,
    centerX: 70,
    centerY: 70,
    width: 100,
    height: 60,
  });
});

test('rotatedBounds: 90deg swaps width and height around center', () => {
  const b = rotatedBounds({ x: 50, y: 100, width: 100, height: 40, rotation: 90 });
  // center is (100, 120); rotated 90deg -> width 40, height 100
  assert.ok(Math.abs(b.left - 80) < 1e-6);
  assert.ok(Math.abs(b.right - 120) < 1e-6);
  assert.ok(Math.abs(b.top - 70) < 1e-6);
  assert.ok(Math.abs(b.bottom - 170) < 1e-6);
  assert.ok(Math.abs(b.centerX - 100) < 1e-6);
  assert.ok(Math.abs(b.centerY - 120) < 1e-6);
});

test('rotatedBounds: 45deg expands AABB symmetrically around center', () => {
  const b = rotatedBounds({ x: 100, y: 100, width: 100, height: 100, rotation: 45 });
  const expectedSize = 100 * Math.SQRT2;
  assert.ok(Math.abs(b.width - expectedSize) < 1e-4);
  assert.ok(Math.abs(b.height - expectedSize) < 1e-4);
  assert.ok(Math.abs(b.centerX - 150) < 1e-6);
  assert.ok(Math.abs(b.centerY - 150) < 1e-6);
});

test('snapMoveRect: snaps within 6px to frame center and edges, ignores 7px', () => {
  const frame = { width: 390, height: 600 };
  // centerX of rect is x + 50; frame center is 195 -> x=145 is exact center
  // x=151 -> centerX=201 (6px away from 195) -> snaps to 145
  const snapped = snapMoveRect({ x: 151, y: 100, width: 100, height: 40 }, [], frame);
  assert.strictEqual(snapped.x, 145);
  assert.strictEqual(snapped.y, 100);
  assert.ok(snapped.guides.some((g) => g.axis === 'x' && Math.abs(g.pos - 195) < 0.5));

  // x=152 -> centerX=202 (7px away) -> does NOT snap
  const noSnap = snapMoveRect({ x: 152, y: 100, width: 100, height: 40 }, [], frame);
  assert.strictEqual(noSnap.x, 152);
  assert.strictEqual(noSnap.guides.length, 0);
});

test('snapMoveRect: snaps to sibling element edges and centers', () => {
  const frame = { width: 390, height: 600 };
  const sibling: BoxRect = { x: 40, y: 200, width: 80, height: 60 }; // left 40, right 120, top 200, bottom 260
  // rect left=45 (5px from sibling.left=40), top=256 (4px from sibling.bottom=260)
  const res = snapMoveRect({ x: 45, y: 256, width: 100, height: 50 }, [sibling], frame);
  assert.strictEqual(res.x, 40);
  assert.strictEqual(res.y, 260);
  assert.ok(res.guides.some((g) => g.axis === 'x' && Math.abs(g.pos - 40) < 0.5));
  assert.ok(res.guides.some((g) => g.axis === 'y' && Math.abs(g.pos - 260) < 0.5));
});

test('snapMoveRect: disabled option (Alt key) turns off snapping and guides', () => {
  const frame = { width: 390, height: 600 };
  const res = snapMoveRect(
    { x: 147, y: 3, width: 100, height: 40 },
    [],
    frame,
    { disabled: true },
  );
  assert.strictEqual(res.x, 147);
  assert.strictEqual(res.y, 3);
  assert.deepStrictEqual(res.guides, []);
});

test('snapMoveRect: rotated 45deg element snaps its visual AABB left edge to x=0', () => {
  const frame = { width: 390, height: 600 };
  // 100x100 rotated 45deg has half-width ~70.71.
  // If x = 25, centerX = 75, visual left = 75 - 70.71 = 4.29 (within 6px of 0!)
  const res = snapMoveRect({ x: 25, y: 120, width: 100, height: 100, rotation: 45 }, [], frame);
  const after = rotatedBounds({ x: res.x, y: res.y, width: 100, height: 100, rotation: 45 });
  assert.ok(Math.abs(after.left - 0) <= 0.6, `expected visual left ~0, got ${after.left}`);
  assert.ok(res.guides.some((g) => g.axis === 'x' && Math.abs(g.pos - 0) < 0.5));
});

test('snapResizeRect: 0deg east handle snaps right edge to sibling left edge', () => {
  const frame = { width: 390, height: 600 };
  const sibling: BoxRect = { x: 240, y: 80, width: 80, height: 60 };
  const base: BoxRect = { x: 50, y: 80, width: 100, height: 60, rotation: 0 };
  // Resized east to width 186 -> right edge 236 (4px from sibling.left=240)
  const next: BoxRect = { x: 50, y: 80, width: 186, height: 60, rotation: 0 };
  const res = snapResizeRect(base, next, 'e', [sibling], frame);
  assert.strictEqual(res.rect.x, 50);
  assert.strictEqual(res.rect.width, 190);
  assert.ok(res.guides.some((g) => g.axis === 'x' && Math.abs(g.pos - 240) < 0.5));
});

test('snapResizeRect: 90deg rotated east handle snaps visual bottom edge to target', () => {
  const frame = { width: 390, height: 600 };
  const sibling: BoxRect = { x: 40, y: 260, width: 100, height: 40 }; // top=260
  // Base 100x40 rotated 90deg at (100,100) -> center (150,120), visual top=70, visual bottom=170
  const base: BoxRect = { x: 100, y: 100, width: 100, height: 40, rotation: 90 };
  // Drag east handle (which points downward at 90deg) to width 186 -> visual top still 70, visual bottom = 70 + 186 = 256 (4px from 260)
  // center shifts down by (186 - 100)/2 = 43 -> cy = 163 -> y = 163 - 20 = 143, x = 150 - 93 = 57
  const next: BoxRect = { x: 57, y: 143, width: 186, height: 40, rotation: 90 };
  const res = snapResizeRect(base, next, 'e', [sibling], frame);
  const after = rotatedBounds(res.rect);
  assert.ok(Math.abs(after.bottom - 260) <= 0.6, `expected visual bottom ~260, got ${after.bottom}`);
  assert.ok(Math.abs(after.top - 70) <= 0.6, `expected opposite visual top fixed at 70, got ${after.top}`);
  assert.ok(res.guides.some((g) => g.axis === 'y' && Math.abs(g.pos - 260) < 0.5));
});

test('snapResizeRect: disabled option skips snapping', () => {
  const frame = { width: 390, height: 600 };
  const base: BoxRect = { x: 50, y: 80, width: 100, height: 60, rotation: 0 };
  const next: BoxRect = { x: 50, y: 80, width: 142, height: 60, rotation: 0 }; // right=192 (3px from center 195)
  const res = snapResizeRect(base, next, 'e', [], frame, { disabled: true });
  assert.deepStrictEqual(res.rect, next);
  assert.deepStrictEqual(res.guides, []);
});

test('isOutOfBounds: detects 0deg and 45deg rotated overflow, handles auto-height block (null)', () => {
  // Inside frame
  assert.strictEqual(isOutOfBounds({ x: 10, y: 10, width: 100, height: 100 }, 390, 600), false);
  // Overflow right
  assert.strictEqual(isOutOfBounds({ x: 300, y: 10, width: 100, height: 100 }, 390, 600), true);
  // Overflow left
  assert.strictEqual(isOutOfBounds({ x: -5, y: 10, width: 100, height: 100 }, 390, 600), true);
  // Overflow bottom on fixed height
  assert.strictEqual(isOutOfBounds({ x: 10, y: 550, width: 100, height: 100 }, 390, 600), true);
  // Auto-height block (blockH === null): no bottom overflow
  assert.strictEqual(isOutOfBounds({ x: 10, y: 550, width: 100, height: 100 }, 390, null), false);
  // Rotated 45deg near left edge: x=10, w=100, h=100 -> centerX=60, half-AABB=70.71 -> left=-10.71 < 0!
  assert.strictEqual(
    isOutOfBounds({ x: 10, y: 100, width: 100, height: 100, rotation: 45 }, 390, 600),
    true,
  );
});

test('snap-geometry: a corner snap with keepRatio keeps the aspect ratio (I4)', () => {
  const base: BoxRect = { x: 50, y: 50, width: 240, height: 300, rotation: 0 };
  const next: BoxRect = { x: 50, y: 50, width: 244, height: 305, rotation: 0 };
  const sibling: BoxRect = { x: 297, y: 900, width: 50, height: 50 };
  const frame = { width: 390, height: null };
  const free = snapResizeRect(base, next, 'se', [sibling], frame);
  assert.strictEqual(free.rect.width, 247);
  assert.strictEqual(free.rect.height, 305);
  const kept = snapResizeRect(base, next, 'se', [sibling], frame, { keepRatio: true });
  assert.strictEqual(kept.rect.width, 247);
  assert.strictEqual(kept.rect.height, 309);
  assert.strictEqual(kept.rect.x, 50);
  assert.strictEqual(kept.rect.y, 50);
  assert.ok(kept.guides.some((g) => g.axis === 'x' && g.pos === 297));
  // Edge handles are unaffected by keepRatio.
  const edge = snapResizeRect(base, { ...next, height: 300 }, 'e', [sibling], frame, { keepRatio: true });
  assert.strictEqual(edge.rect.height, 300);
});
