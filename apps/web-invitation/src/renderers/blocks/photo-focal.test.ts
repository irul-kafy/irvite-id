import test from 'node:test';
import assert from 'node:assert';
import { focalAfterDrag } from './photo-focal';

const landscape = { boxW: 200, boxH: 200, naturalW: 2000, naturalH: 1000, fit: 'cover' as const };

test('cover landscape: dragging right reveals the left side', () => {
  const r = focalAfterDrag({ focalX: 50, focalY: 50, dxPx: 100, dyPx: 0, ...landscape });
  assert.deepStrictEqual(r, { focalX: 0, focalY: 50 });
});

test('cover landscape: dragging left reveals the right side', () => {
  const r = focalAfterDrag({ focalX: 50, focalY: 50, dxPx: -100, dyPx: 0, ...landscape });
  assert.deepStrictEqual(r, { focalX: 100, focalY: 50 });
});

test('cover landscape: vertical drag changes nothing (no vertical overflow)', () => {
  const r = focalAfterDrag({ focalX: 50, focalY: 37, dxPx: 0, dyPx: 80, ...landscape });
  assert.deepStrictEqual(r, { focalX: 50, focalY: 37 });
});

test('inverted pan: +d over overflow O moves focal by -d/O*100', () => {
  const r = focalAfterDrag({ focalX: 50, focalY: 50, dxPx: 20, dyPx: 0, ...landscape });
  assert.strictEqual(r.focalX, 40);
});

test('cover portrait pans vertically only', () => {
  const r = focalAfterDrag({
    focalX: 50, focalY: 50, dxPx: 30, dyPx: -50,
    boxW: 200, boxH: 200, naturalW: 1000, naturalH: 2000, fit: 'cover',
  });
  assert.deepStrictEqual(r, { focalX: 50, focalY: 75 });
});

test('clamps to 0..100 for huge drags', () => {
  assert.strictEqual(focalAfterDrag({ focalX: 50, focalY: 50, dxPx: 10000, dyPx: 0, ...landscape }).focalX, 0);
  assert.strictEqual(focalAfterDrag({ focalX: 50, focalY: 50, dxPx: -10000, dyPx: 0, ...landscape }).focalX, 100);
});

test('contain, zero natural size or zero box returns the input unchanged', () => {
  const input = { focalX: 30, focalY: 60, dxPx: 50, dyPx: 50 };
  assert.deepStrictEqual(focalAfterDrag({ ...input, ...landscape, fit: 'contain' }), { focalX: 30, focalY: 60 });
  assert.deepStrictEqual(focalAfterDrag({ ...input, ...landscape, naturalW: 0 }), { focalX: 30, focalY: 60 });
  assert.deepStrictEqual(focalAfterDrag({ ...input, ...landscape, naturalH: 0 }), { focalX: 30, focalY: 60 });
  assert.deepStrictEqual(focalAfterDrag({ ...input, ...landscape, boxW: 0 }), { focalX: 30, focalY: 60 });
});

test('never returns NaN for non-finite input', () => {
  const r = focalAfterDrag({ focalX: 50, focalY: 50, dxPx: NaN, dyPx: Infinity, ...landscape });
  assert.ok(Number.isFinite(r.focalX) && Number.isFinite(r.focalY));
  assert.ok(r.focalX >= 0 && r.focalX <= 100 && r.focalY >= 0 && r.focalY <= 100);
});

import { nextCropMode, pointerActionFor, roundFocal, focalSettled, panAxes } from './photo-focal';

const ok = { canEdit: true, isSelected: true, isPhoto: true, hasImage: true, canPan: true };

test('crop mode never starts on a locked element (canEdit false)', () => {
  assert.strictEqual(nextCropMode(false, { ...ok, canEdit: false }, 'dblclick'), false);
});

test('crop mode needs a selected photo with an image to start', () => {
  assert.strictEqual(nextCropMode(false, ok, 'dblclick'), true);
  assert.strictEqual(nextCropMode(false, { ...ok, isSelected: false }, 'dblclick'), false);
  assert.strictEqual(nextCropMode(false, { ...ok, hasImage: false }, 'dblclick'), false);
  assert.strictEqual(nextCropMode(false, { ...ok, isPhoto: false }, 'dblclick'), false);
});

test('crop mode does not start when the photo has no pannable axis', () => {
  assert.strictEqual(nextCropMode(false, { ...ok, canPan: false }, 'dblclick'), false);
});

test('panAxes: landscape image in a square box pans x only', () => {
  assert.deepStrictEqual(panAxes({ boxW: 100, boxH: 100, naturalW: 200, naturalH: 100, fit: 'cover' }), { x: true, y: false });
});
test('panAxes: portrait image in a square box pans y only', () => {
  assert.deepStrictEqual(panAxes({ boxW: 100, boxH: 100, naturalW: 100, naturalH: 200, fit: 'cover' }), { x: false, y: true });
});
test('panAxes: same aspect pans nothing', () => {
  assert.deepStrictEqual(panAxes({ boxW: 100, boxH: 50, naturalW: 400, naturalH: 200, fit: 'cover' }), { x: false, y: false });
});
test('panAxes: contain pans nothing', () => {
  assert.deepStrictEqual(panAxes({ boxW: 100, boxH: 100, naturalW: 200, naturalH: 100, fit: 'contain' }), { x: false, y: false });
});
test('panAxes: zero or unknown size pans nothing', () => {
  assert.deepStrictEqual(panAxes({ boxW: 100, boxH: 100, naturalW: 0, naturalH: 0, fit: 'cover' }), { x: false, y: false });
  assert.deepStrictEqual(panAxes({ boxW: 0, boxH: 100, naturalW: 10, naturalH: 10, fit: 'cover' }), { x: false, y: false });
});

test('crop mode resets when the element is deselected or locked', () => {
  assert.strictEqual(nextCropMode(true, { ...ok, isSelected: false }, 'sync'), false);
  assert.strictEqual(nextCropMode(true, { ...ok, canEdit: false }, 'sync'), false);
  assert.strictEqual(nextCropMode(true, ok, 'sync'), true);
});

test('crop mode exits on dblclick, escape, outside pointer-down and window blur', () => {
  for (const ev of ['dblclick', 'escape', 'outside', 'blur'] as const) {
    assert.strictEqual(nextCropMode(true, ok, ev), false, ev);
  }
});

test('pointer-down in crop mode pans instead of moving', () => {
  assert.strictEqual(pointerActionFor(true), 'pan');
  assert.strictEqual(pointerActionFor(false), 'move');
});

test('roundFocal rounds to 1 decimal', () => {
  assert.strictEqual(roundFocal(33.333333), 33.3);
  assert.strictEqual(roundFocal(66.66), 66.7);
  assert.strictEqual(roundFocal(0), 0);
});

test('focalSettled compares committed value with element focal (default 50)', () => {
  assert.strictEqual(focalSettled({ focalX: 30, focalY: 50 }, { focalX: 30, focalY: undefined }), true);
  assert.strictEqual(focalSettled({ focalX: 30, focalY: 50 }, { focalX: 50, focalY: 50 }), false);
});
