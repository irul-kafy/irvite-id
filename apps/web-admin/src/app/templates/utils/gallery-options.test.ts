import test from 'node:test';
import assert from 'node:assert';
import { aspectOptionsForLayout, GALLERY_LAYOUT_OPTIONS, isSlideLayout, toggleSampleOrder } from './gallery-options';

test('toggleSampleOrder adds at the end, removes, and caps at 24', () => {
  assert.deepStrictEqual(toggleSampleOrder(undefined, 3), [3]);
  assert.deepStrictEqual(toggleSampleOrder([3, 5], 3), [5]);
  assert.deepStrictEqual(toggleSampleOrder([3], 5), [3, 5]);
  const full = Array.from({ length: 24 }, (_, i) => i);
  assert.strictEqual(toggleSampleOrder(full, 30), full);
  assert.strictEqual(toggleSampleOrder(full, 0).length, 23);
});

test('aspectOptionsForLayout mirrors the renderer rule', () => {
  assert.deepStrictEqual(aspectOptionsForLayout('masonry'), []);
  assert.deepStrictEqual(aspectOptionsForLayout('slideLeft4'), []);
  assert.deepStrictEqual(aspectOptionsForLayout('grid2'), ['1:1', '4:5', '3:4', '16:9']);
  assert.deepStrictEqual(aspectOptionsForLayout('slideDown4'), ['1:1', '4:5', '3:4', '16:9']);
  assert.deepStrictEqual(aspectOptionsForLayout('slide'), ['original', '1:1', '4:5', '3:4', '16:9']);
  assert.deepStrictEqual(aspectOptionsForLayout('slidePreview'), ['original', '1:1', '4:5', '3:4', '16:9']);
});

test('isSlideLayout and layout options', () => {
  assert.strictEqual(isSlideLayout('grid3'), false);
  assert.strictEqual(isSlideLayout('slideLeft4'), true);
  assert.strictEqual(GALLERY_LAYOUT_OPTIONS.length, 7);
});
