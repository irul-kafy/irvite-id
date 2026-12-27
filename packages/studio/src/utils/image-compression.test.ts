import test from 'node:test';
import assert from 'node:assert/strict';
import { IMAGE_COMPRESSION, planImageCompression, shouldTryCompress } from './image-compression';

const MB = 1024 * 1024;

test('shouldTryCompress', () => {
  assert.equal(shouldTryCompress({ type: 'image/jpeg', size: 4 * MB }), true);
  assert.equal(shouldTryCompress({ type: 'image/png', size: 2 * MB }), true);
  assert.equal(shouldTryCompress({ type: 'image/webp', size: 100 * 1024 }), false, 'small files stay as-is');
  assert.equal(shouldTryCompress({ type: 'image/gif', size: 4 * MB }), false);
  assert.equal(shouldTryCompress({ type: 'video/mp4', size: 4 * MB }), false);
});

test('planImageCompression', async (t) => {
  await t.test('scales the long edge down to 1600 px and encodes WebP ~0.85', () => {
    const plan = planImageCompression({ type: 'image/jpeg', size: 4 * MB }, { width: 4000, height: 3000 });
    assert.deepEqual(plan, { width: 1600, height: 1200, type: 'image/webp', quality: IMAGE_COMPRESSION.quality });
    assert.equal(IMAGE_COMPRESSION.quality, 0.85);
  });
  await t.test('portrait photos scale by height', () => {
    const plan = planImageCompression({ type: 'image/jpeg', size: 4 * MB }, { width: 3000, height: 4000 });
    assert.equal(plan?.height, 1600);
    assert.equal(plan?.width, 1200);
  });
  await t.test('PNG (may have alpha) re-encodes to WebP, which keeps transparency', () => {
    assert.equal(planImageCompression({ type: 'image/png', size: 3 * MB }, { width: 2000, height: 1000 })?.type, 'image/webp');
  });
  await t.test('small-dimension, light images are left alone', () => {
    assert.equal(planImageCompression({ type: 'image/jpeg', size: 600 * 1024 }, { width: 1200, height: 800 }), null);
  });
  await t.test('heavy images within 1600 px are re-encoded without resizing', () => {
    assert.deepEqual(planImageCompression({ type: 'image/png', size: 3 * MB }, { width: 1200, height: 800 }), {
      width: 1200, height: 800, type: 'image/webp', quality: 0.85,
    });
  });
  await t.test('invalid dimensions mean no plan', () => {
    assert.equal(planImageCompression({ type: 'image/jpeg', size: 3 * MB }, { width: 0, height: 0 }), null);
  });
});
