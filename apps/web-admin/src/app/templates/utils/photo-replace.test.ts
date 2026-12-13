import test from 'node:test';
import assert from 'node:assert/strict';
import { replacePhotoOrder } from './photo-replace';
import type { CanvasElement } from './template-studio-model';

const photo = (patch: Partial<CanvasElement> = {}): CanvasElement =>
  ({ id: 'el-1', kind: 'photoFrame', x: 0, y: 0, width: 240, imageAssetOrder: 1, focalX: 20, focalY: 70, ...patch }) as CanvasElement;

test('replacePhotoOrder swaps the order and clears the focal point', () => {
  const patch = replacePhotoOrder(photo(), 4);
  assert.ok(patch);
  assert.equal(patch.imageAssetOrder, 4);
  assert.ok('focalX' in patch && 'focalY' in patch);
  assert.equal(patch.focalX, undefined);
  assert.equal(patch.focalY, undefined);
});

test('replacePhotoOrder returns null for the same order', () => {
  assert.equal(replacePhotoOrder(photo(), 1), null);
});

test('replacePhotoOrder returns null for non-photo elements', () => {
  assert.equal(replacePhotoOrder({ id: 't', kind: 'text', x: 0, y: 0, width: 100 } as CanvasElement, 2), null);
});

test('replacePhotoOrder with null selects the main invitation photo', () => {
  const patch = replacePhotoOrder(photo(), null);
  assert.ok(patch);
  assert.ok('imageAssetOrder' in patch);
  assert.equal(patch.imageAssetOrder, undefined);
  assert.equal(replacePhotoOrder(photo({ imageAssetOrder: undefined }), null), null);
});
