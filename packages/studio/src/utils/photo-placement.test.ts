import test from 'node:test';
import assert from 'node:assert/strict';
import { photoPanAxes, photoElementFromAsset, photoSizeForAspect, readImageSize, stageCenterPoint } from './photo-placement';

test('photoSizeForAspect keeps width 240 and scales the height', () => {
  assert.deepEqual(photoSizeForAspect(1000, 1000), { width: 240, heightPx: 240 });
});

test('photoSizeForAspect clamps extreme ratios to 8..2400', () => {
  assert.equal(photoSizeForAspect(4000, 500).heightPx, 30);
  assert.equal(photoSizeForAspect(500, 4000).heightPx, 1920);
  assert.equal(photoSizeForAspect(10, 100000).heightPx, 2400);
  assert.equal(photoSizeForAspect(100000, 10).heightPx, 8);
});

test('photoSizeForAspect falls back to 240x300 for unreadable sizes', () => {
  const fallback = { width: 240, heightPx: 300 };
  assert.deepEqual(photoSizeForAspect(0, 0), fallback);
  assert.deepEqual(photoSizeForAspect(NaN, 100), fallback);
  assert.deepEqual(photoSizeForAspect(100, Infinity), fallback);
  assert.deepEqual(photoSizeForAspect(-5, 10), fallback);
});

test('photoElementFromAsset uses the fallback size when the size is null', () => {
  assert.deepEqual(photoElementFromAsset(2, null), { imageAssetOrder: 2, label: 'Foto 3', width: 240, heightPx: 300 });
});

test('photoElementFromAsset uses the aspect ratio of a known size', () => {
  const el = photoElementFromAsset(0, { w: 600, h: 900 });
  assert.equal(el.width, 240);
  assert.equal(el.heightPx, 360);
  assert.equal(el.label, 'Foto 1');
});

test('readImageSize returns null when createImageBitmap is missing', async () => {
  assert.equal(typeof (globalThis as { createImageBitmap?: unknown }).createImageBitmap, 'undefined');
  assert.equal(await readImageSize(new Blob(['x'])), null);
});

test('readImageSize returns null when createImageBitmap throws, and closes on success', async () => {
  const g = globalThis as unknown as { createImageBitmap?: unknown };
  try {
    g.createImageBitmap = async () => {
      throw new Error('bad');
    };
    assert.equal(await readImageSize(new Blob(['x'])), null);
    let closed = false;
    g.createImageBitmap = async () => ({ width: 30, height: 40, close: () => (closed = true) });
    assert.deepEqual(await readImageSize(new Blob(['x'])), { w: 30, h: 40 });
    assert.equal(closed, true);
  } finally {
    delete g.createImageBitmap;
  }
});

test('stageCenterPoint is the centre of the rect', () => {
  assert.deepEqual(stageCenterPoint({ left: 100, top: 50, width: 390, height: 844 }), { x: 295, y: 472 });
});

test('photoPanAxes: landscape in square pans x only, portrait y only', () => {
  assert.deepEqual(photoPanAxes({ boxW: 100, boxH: 100, naturalW: 200, naturalH: 100, fit: 'cover' }), { x: true, y: false });
  assert.deepEqual(photoPanAxes({ boxW: 100, boxH: 100, naturalW: 100, naturalH: 200, fit: 'cover' }), { x: false, y: true });
});

test('photoPanAxes: same aspect, contain and zero size pan nothing', () => {
  const none = { x: false, y: false };
  assert.deepEqual(photoPanAxes({ boxW: 240, boxH: 160, naturalW: 3000, naturalH: 2000, fit: 'cover' }), none);
  assert.deepEqual(photoPanAxes({ boxW: 100, boxH: 100, naturalW: 200, naturalH: 100, fit: 'contain' }), none);
  assert.deepEqual(photoPanAxes({ boxW: 100, boxH: 100, naturalW: 0, naturalH: 0, fit: 'cover' }), none);
});
