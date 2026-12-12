import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPackageAssetDeclarations, remapConfigAssetOrders, friendlyPackageError } from './package-assets';
import { parsePackageManifest, TEMPLATE_PACKAGE_EXAMPLE } from './template-package';
import type { TemplateConfigV1 } from './template-studio-model';

const blob = (type = 'image/png') => new Blob(['x'], { type });
const asset = (slot: string, order: number, type?: string) => ({ slot: slot as never, order, blob: blob(type), name: `${slot}-${order}.png` });

test('buildPackageAssetDeclarations', async (t) => {
  await t.test('orders assets exactly like the API: thumbnail, background, ornaments, images, music', () => {
    const { manifestAssets, orderedAssets } = buildPackageAssetDeclarations([
      asset('music', 0, 'audio/mpeg'),
      asset('image', 1),
      asset('ornament', 0),
      asset('image', 0),
      asset('background', 0),
      asset('thumbnail', 0),
    ]);
    assert.deepEqual(
      orderedAssets.map((a) => [a.fieldName, a.slot, a.order]),
      [
        ['asset_0', 'thumbnail', 0],
        ['asset_1', 'background', 0],
        ['asset_2', 'ornament', 0],
        ['asset_3', 'image', 0],
        ['asset_4', 'image', 1],
        ['asset_5', 'music', 0],
      ],
    );
    assert.equal(manifestAssets?.ornaments?.length, 1);
    assert.equal(manifestAssets?.images?.length, 2);
    assert.ok(manifestAssets?.music?.endsWith('.mp3'));
    assert.equal(orderedAssets[3].path, manifestAssets?.images?.[0]);
  });

  await t.test('returns undefined manifestAssets when there are no assets', () => {
    assert.equal(buildPackageAssetDeclarations([]).manifestAssets, undefined);
  });

  await t.test('renumbers gaps to 0..n-1 and reports the mapping', () => {
    const { orderedAssets, imageOrderMap, ornamentOrderMap } = buildPackageAssetDeclarations([
      asset('image', 5),
      asset('image', 2),
      asset('ornament', 3),
    ]);
    assert.deepEqual(orderedAssets.map((a) => [a.slot, a.order]), [['ornament', 0], ['image', 0], ['image', 1]]);
    assert.equal(imageOrderMap.get(2), 0);
    assert.equal(imageOrderMap.get(5), 1);
    assert.equal(ornamentOrderMap.get(3), 0);
  });

  await t.test('the generated manifest parses in the web-admin parser', () => {
    const { manifestAssets } = buildPackageAssetDeclarations([asset('image', 0), asset('image', 1)]);
    const parsed = parsePackageManifest(JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: manifestAssets }));
    assert.equal(parsed.assets?.images?.length, 2);
  });
});

test('parsePackageManifest images', async (t) => {
  await t.test('accepts up to 24 images and rejects 25', () => {
    const images = Array.from({ length: 24 }, (_, i) => `assets/i${i}.png`);
    assert.equal(parsePackageManifest(JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: { images } })).assets?.images?.length, 24);
    assert.throws(() => parsePackageManifest(JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: { images: [...images, 'assets/x.png'] } })), /24/);
  });
  await t.test('rejects unsafe image paths', () => {
    assert.throws(() => parsePackageManifest(JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: { images: ['../x.png'] } })), /tidak aman/);
  });
});

test('remapConfigAssetOrders', () => {
  const config = {
    version: 1,
    canvasElements: [{ id: 'o', kind: 'ornament', assetOrder: 3 }],
    animatedLayers: [{ id: 'a', assetOrder: 3 }, { id: 'b', assetOrder: 6 }],
    blocks: [
      {
        id: 'b1',
        background: { type: 'image', imageAssetOrder: 5 },
        elements: [
          { id: 'p', kind: 'photoFrame', imageAssetOrder: 2 },
          { id: 'o2', kind: 'ornament', assetOrder: 3 },
          { id: 'missing', kind: 'photoFrame', imageAssetOrder: 9 },
        ],
      },
    ],
  } as unknown as TemplateConfigV1;
  const out = remapConfigAssetOrders(config, new Map([[2, 0], [5, 1]]), new Map([[3, 0]])) as unknown as {
    canvasElements: Array<{ assetOrder: number }>;
    blocks: Array<{ background: { imageAssetOrder: number }; elements: Array<{ imageAssetOrder?: number; assetOrder?: number }> }>;
  };
  assert.equal(out.blocks[0].background.imageAssetOrder, 1);
  assert.equal(out.blocks[0].elements[0].imageAssetOrder, 0);
  assert.equal(out.blocks[0].elements[1].assetOrder, 0);
  assert.equal(out.blocks[0].elements[2].imageAssetOrder, 9);
  assert.equal(out.canvasElements[0].assetOrder, 0);
  const layers = (out as unknown as { animatedLayers: Array<{ assetOrder: number }> }).animatedLayers;
  assert.equal(layers[0].assetOrder, 0);
  assert.equal(layers[1].assetOrder, 6);
  assert.equal((config.blocks as unknown as Array<{ background: { imageAssetOrder: number } }>)[0].background.imageAssetOrder, 5);
});

test('friendlyPackageError', () => {
  assert.match(friendlyPackageError('Uploaded assets must match the manifest declarations', 'x'), /Aset yang diunggah tidak cocok/);
  assert.equal(friendlyPackageError('Gagal sesuatu', 'fallback'), 'Gagal sesuatu');
  assert.equal(friendlyPackageError(undefined, 'fallback'), 'fallback');
});

test('video extensions', () => {
  const { orderedAssets } = buildPackageAssetDeclarations([asset('background', 0, 'video/mp4')]);
  assert.ok(orderedAssets[0].path.endsWith('.mp4'));
});
