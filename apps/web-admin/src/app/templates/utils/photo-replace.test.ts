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

import { isReplaceMode, keepReplaceTarget } from './photo-replace';

const sel = (id: string, kind: CanvasElement['kind'] = 'photoFrame') => ({ id, kind });

test('Aset opened with a photo selected but no Ganti stays in add mode', () => {
  assert.equal(isReplaceMode(null, sel('p1'), 'aset'), false);
});

test('Ganti on the selected photo with Aset open is replace mode', () => {
  assert.equal(isReplaceMode('p1', sel('p1'), 'aset'), true);
  assert.equal(isReplaceMode('p1', sel('p1'), 'tambah'), false);
});

test('after one replace the target is cleared and mode is add again', () => {
  const target = keepReplaceTarget('p1', 'p1', 'aset');
  assert.equal(target, 'p1');
  // the shell clears it after a successful replace
  assert.equal(isReplaceMode(null, sel('p1'), 'aset'), false);
});

test('a selection change or leaving Aset drops the target', () => {
  assert.equal(keepReplaceTarget('p1', 'p2', 'aset'), null);
  assert.equal(keepReplaceTarget('p1', null, 'aset'), null);
  assert.equal(keepReplaceTarget('p1', 'p1', 'tambah'), null);
  assert.equal(isReplaceMode('p1', sel('p2'), 'aset'), false);
  assert.equal(isReplaceMode('p1', sel('p1', 'text'), 'aset'), false);
});
