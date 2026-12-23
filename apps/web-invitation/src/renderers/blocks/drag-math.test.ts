import test from 'node:test';
import assert from 'node:assert';
import { snapResizeRect } from './snap-math';
import {
  applyMove,
  applyResize,
  applyRotate,
  anchorAfterDrop,
  applyResizeBox,
  clampIntoFrame,
  visualHandle,
  widthLimitsOf,
  handlesFor,
  resizeModeOf,
  textScaleFactor,
  type HandleId,
  type Rect,
} from './drag-math';

/** World position of a handle point (edge midpoint / corner) of a rotated rect. */
function worldPoint(r: Rect, handle: HandleId): { x: number; y: number } {
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  const lx = (sx * r.width) / 2;
  const ly = (sy * r.height) / 2;
  const rad = (r.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: r.x + r.width / 2 + lx * cos - ly * sin,
    y: r.y + r.height / 2 + lx * sin + ly * cos,
  };
}

function assertClose(a: { x: number; y: number }, b: { x: number; y: number }, tol = 1) {
  assert.ok(Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol, `${JSON.stringify(a)} !~ ${JSON.stringify(b)}`);
}

test('applyMove divides client deltas by scale and rounds to 1px', () => {
  assert.deepStrictEqual(applyMove({ x: 10, y: 10 }, { dx: 24, dy: 12 }, 1.2), { x: 30, y: 20 });
  assert.deepStrictEqual(applyMove({ x: 0, y: 0 }, { dx: 1.4, dy: -1.6 }, 1), { x: 1, y: -2 });
});

test('applyResize clamps to 8..600', () => {
  assert.strictEqual(applyResize(100, -200, 1), 8);
  assert.strictEqual(applyResize(100, 5000, 1), 600);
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

test('east handle grows width only, left edge fixed', () => {
  assert.deepStrictEqual(
    applyResizeBox({ x: 10, y: 20, width: 100, height: 50, rotation: 0 }, 'e', { dx: 30, dy: 99 }, 1, { keepRatio: false }),
    { x: 10, y: 20, width: 130, height: 50, rotation: 0 },
  );
});
test('north handle changes height and keeps the bottom edge', () => {
  assert.deepStrictEqual(
    applyResizeBox({ x: 0, y: 100, width: 80, height: 60, rotation: 0 }, 'n', { dx: 0, dy: -20 }, 1, { keepRatio: false }),
    { x: 0, y: 80, width: 80, height: 80, rotation: 0 },
  );
});
test('corner keeps ratio unless free', () => {
  const r = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'se', { dx: 100, dy: 0 }, 1, { keepRatio: true });
  assert.deepStrictEqual([r.width, r.height], [300, 150]);
  const f = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'se', { dx: 100, dy: 0 }, 1, { keepRatio: false });
  assert.deepStrictEqual([f.width, f.height], [300, 100]);
});
test('edge handles ignore keepRatio', () => {
  const r = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'e', { dx: 50, dy: 0 }, 1, { keepRatio: true });
  assert.deepStrictEqual([r.width, r.height], [250, 100]);
});
test('keepRatio scales the other side when a clamp hits', () => {
  const r = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'se', { dx: 500, dy: 0 }, 1, { keepRatio: true });
  assert.deepStrictEqual([r.width, r.height], [600, 300]);
});
test('scale divides client deltas', () => {
  assert.strictEqual(applyResizeBox({ x: 0, y: 0, width: 100, height: 100, rotation: 0 }, 'e', { dx: 50, dy: 0 }, 0.5, { keepRatio: false }).width, 200);
});
test('clamps width to 600 and min 8', () => {
  assert.strictEqual(applyResizeBox({ x: 0, y: 0, width: 100, height: 10, rotation: 0 }, 'e', { dx: 5000, dy: 0 }, 1, { keepRatio: false }).width, 600);
  assert.strictEqual(applyResizeBox({ x: 0, y: 0, width: 100, height: 10, rotation: 0 }, 'w', { dx: 5000, dy: 0 }, 1, { keepRatio: false }).width, 8);
});
test('applyResizeBox keeps the anchor on rotated boxes', () => {
  const base = { x: 0, y: 0, width: 100, height: 40, rotation: 90 };
  const next = applyResizeBox(base, 'e', { dx: 0, dy: 40 }, 1, { keepRatio: false });
  assert.strictEqual(next.width, 140);
  assertClose(worldPoint(next, 'w'), worldPoint(base, 'w'));
  const diag = { x: 30, y: 40, width: 120, height: 60, rotation: 45 };
  const grown = applyResizeBox(diag, 'se', { dx: 25, dy: 10 }, 1, { keepRatio: false });
  assertClose(worldPoint(grown, 'nw'), worldPoint(diag, 'nw'));
});
test('clampIntoFrame keeps 24 px visible', () => {
  assert.deepStrictEqual(clampIntoFrame({ x: 500, y: -900, width: 100, height: 50 }, 390, 844), { x: 366, y: -26 });
  assert.deepStrictEqual(clampIntoFrame({ x: -300, y: 900, width: 100, height: 50 }, 390, 844), { x: -76, y: 820 });
});
test('clampIntoFrame never goes below the API minimum of -200', () => {
  assert.deepStrictEqual(clampIntoFrame({ x: -900, y: -900, width: 400, height: 500 }, 390, 844), { x: -200, y: -200 });
  assert.deepStrictEqual(clampIntoFrame({ x: -900, y: -900, width: 100, height: 50 }, 390, 844), { x: -76, y: -26 });
});
test('clampIntoFrame without a block height (auto) only caps y at the API maximum', () => {
  assert.deepStrictEqual(clampIntoFrame({ x: 100, y: 900, width: 100, height: 50 }, 390, null), { x: 100, y: 900 });
  assert.deepStrictEqual(clampIntoFrame({ x: 500, y: 99999, width: 100, height: 50 }, 390, null), { x: 366, y: 2600 });
  assert.deepStrictEqual(clampIntoFrame({ x: 100, y: -900, width: 100, height: 400 }, 390, null), { x: 100, y: -200 });
});
test('clampIntoFrame keeps y at 2600 at most even for tall fixed blocks', () => {
  assert.deepStrictEqual(clampIntoFrame({ x: 0, y: 9000, width: 100, height: 50 }, 390, 5000), { x: 0, y: 2600 });
});
test('resizeModeOf and handlesFor', () => {
  assert.strictEqual(resizeModeOf('text'), 'text');
  assert.strictEqual(resizeModeOf('divider'), 'widthOnly');
  assert.strictEqual(resizeModeOf('photoFrame'), 'box');
  assert.deepStrictEqual(handlesFor('text'), ['nw', 'ne', 'e', 'se', 'sw', 'w']);
  assert.deepStrictEqual(handlesFor('widthOnly'), ['e', 'w']);
  assert.strictEqual(handlesFor('box').length, 8);
});
test('textScaleFactor is the width ratio', () => {
  const b = { x: 0, y: 0, width: 100, height: 20, rotation: 0 };
  assert.strictEqual(textScaleFactor(b, { ...b, width: 150 }), 1.5);
});

test('keepRatio min clamp keeps the ratio', () => {
  const r = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'se', { dx: -195, dy: 0 }, 1, { keepRatio: true });
  assert.deepStrictEqual([r.width, r.height], [16, 8]);
});
test('keepRatio corner dragged to or past the anchor stays finite, >= 8, anchor fixed', () => {
  const base = { x: 10, y: 20, width: 200, height: 100, rotation: 0 };
  for (const dx of [-200, -300, -5000]) {
    const r = applyResizeBox(base, 'se', { dx, dy: 0 }, 1, { keepRatio: true });
    for (const v of [r.x, r.y, r.width, r.height]) assert.ok(Number.isFinite(v));
    assert.deepStrictEqual([r.width, r.height], [16, 8]);
    assertClose(worldPoint(r, 'nw'), worldPoint(base, 'nw'));
  }
  const up = applyResizeBox(base, 'se', { dx: 0, dy: -400 }, 1, { keepRatio: true });
  assert.deepStrictEqual([up.width, up.height], [16, 8]);
});
test('rotated west and north handles keep their anchors', () => {
  for (const rotation of [45, 90]) {
    const base = { x: 30, y: 40, width: 120, height: 60, rotation };
    const w = applyResizeBox(base, 'w', { dx: 20, dy: -35 }, 1, { keepRatio: false });
    assertClose(worldPoint(w, 'e'), worldPoint(base, 'e'));
    const n = applyResizeBox(base, 'n', { dx: -15, dy: 25 }, 1, { keepRatio: false });
    assertClose(worldPoint(n, 's'), worldPoint(base, 's'));
    const nw = applyResizeBox(base, 'nw', { dx: -15, dy: 25 }, 1, { keepRatio: true });
    assertClose(worldPoint(nw, 'se'), worldPoint(base, 'se'));
  }
});

test('visualHandle mirrors e/w for flipX and n/s for flipY', () => {
  assert.strictEqual(visualHandle('e', false, false), 'e');
  assert.strictEqual(visualHandle('e', true, false), 'w');
  assert.strictEqual(visualHandle('nw', true, false), 'ne');
  assert.strictEqual(visualHandle('nw', false, true), 'sw');
  assert.strictEqual(visualHandle('nw', true, true), 'se');
  assert.strictEqual(visualHandle('n', true, false), 'n');
  assert.strictEqual(visualHandle('s', false, true), 'n');
});

test('a music button never leaves 24 to 96 px while it is dragged, snapping included', () => {
  const base: Rect = { x: 70, y: 0, width: 48, height: 48, rotation: 0 };
  const limits = widthLimitsOf('musicToggle');
  const drag = (dx: number, handle: HandleId = 'e') => {
    const next = applyResizeBox(base, handle, { dx, dy: 0 }, 1, { keepRatio: false, ...limits });
    // A sibling edge 3 px past the limit would pull the button over it.
    const sibling = { x: next.x + next.width + 3 * Math.sign(dx), y: 0, width: 40, height: 48, rotation: 0 };
    return snapResizeRect(base, next, handle, [sibling], { width: 390, height: null }, { keepRatio: false, ...limits }).rect;
  };
  assert.strictEqual(drag(400).width, 96);
  assert.strictEqual(drag(-400).width, 24);
  assert.strictEqual(drag(-400, 'w').width, 96);
  assert.strictEqual(drag(-400, 'w').x, 22);
  assert.deepStrictEqual(widthLimitsOf('photoFrame'), { minW: 8, maxW: 600 });
});
