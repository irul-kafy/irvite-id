import { test } from 'node:test';
import assert from 'node:assert';
import { resolvePhotoFrameSrc } from './photo-frame';

test('resolvePhotoFrameSrc', async (t) => {
  const sources = {
    resolveImageAsset: (order: number) => (order === 2 ? 'blob:image-2' : undefined),
    resolveOrnament: (order: number) => (order === 1 ? 'blob:orn-1' : undefined),
    fallback: () => 'hero.jpg',
  };

  await t.test('uses the slot image asset when imageAssetOrder is set', () => {
    assert.strictEqual(resolvePhotoFrameSrc({ imageAssetOrder: 2, assetOrder: 1 }, sources), 'blob:image-2');
  });

  await t.test('missing image asset falls back to the previous behavior', () => {
    assert.strictEqual(resolvePhotoFrameSrc({ imageAssetOrder: 5 }, sources), 'hero.jpg');
    assert.strictEqual(resolvePhotoFrameSrc({ imageAssetOrder: 5, assetOrder: 1 }, sources), 'blob:orn-1');
  });

  await t.test('without imageAssetOrder keeps ornament / hero behavior', () => {
    assert.strictEqual(resolvePhotoFrameSrc({ assetOrder: 1 }, sources), 'blob:orn-1');
    assert.strictEqual(resolvePhotoFrameSrc({ assetOrder: 3 }, sources), undefined);
    assert.strictEqual(resolvePhotoFrameSrc({}, sources), 'hero.jpg');
  });
});
