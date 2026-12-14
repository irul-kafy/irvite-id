import test from 'node:test';
import assert from 'node:assert/strict';
import { PREVIEW_ASSET_LIMITS, referencedImageOrders, selectPreviewAssets } from './preview-assets';
import type { TemplateConfigV1 } from './template-studio-model';

const MB = 1024 * 1024;
const blob = (size: number, type = 'image/webp') => new Blob([new Uint8Array(size)], { type });
const a = (slot: string, order: number, size = 10, type?: string) => ({ slot: slot as never, order, blob: blob(size, type) });

const config = {
  version: 1,
  layoutMode: 'blocks',
  canvasElements: [{ id: 'c', kind: 'photoFrame', imageAssetOrder: 7 }],
  blocks: [
    {
      id: 'b1',
      background: { type: 'image', imageAssetOrder: 2 },
      elements: [{ id: 'p', kind: 'photoFrame', imageAssetOrder: 4 }],
    },
  ],
} as unknown as TemplateConfigV1;

test('selectPreviewAssets', async (t) => {
  await t.test('keeps only referenced photos and drops the catalog thumbnail', () => {
    const out = selectPreviewAssets(config, [
      a('thumbnail', 0),
      a('background', 0),
      a('music', 0, 10, 'audio/mpeg'),
      a('ornament', 3),
      a('image', 0),
      a('image', 2),
      a('image', 4),
      a('image', 7),
    ]);
    assert.deepEqual(
      out.assets.map((x) => `${x.slot}:${x.order}`).sort(),
      ['background:0', 'image:2', 'image:4', 'image:7', 'music:0', 'ornament:3'],
    );
    assert.equal(out.dropped, 0);
  });

  await t.test('24 referenced compressed (1 MB) photos fit the preview message', () => {
    const blocks = [{ id: 'b', elements: Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, kind: 'photoFrame', imageAssetOrder: i })) }];
    const cfg = { ...config, blocks } as unknown as TemplateConfigV1;
    const out = selectPreviewAssets(cfg, Array.from({ length: 24 }, (_, i) => a('image', i, 1 * MB)));
    assert.equal(out.assets.length, 24);
  });

  await t.test('never exceeds the preview total: drops the highest photo orders first', () => {
    const blocks = [{ id: 'b', elements: Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, kind: 'photoFrame', imageAssetOrder: i })) }];
    const cfg = { ...config, blocks } as unknown as TemplateConfigV1;
    const out = selectPreviewAssets(cfg, [a('background', 0, 4 * MB), ...Array.from({ length: 10 }, (_, i) => a('image', i, 4.5 * MB))]);
    const total = out.assets.reduce((s, x) => s + x.blob.size, 0);
    assert.ok(total <= PREVIEW_ASSET_LIMITS.totalBytes);
    assert.ok(out.assets.some((x) => x.slot === 'background'));
    assert.ok(out.assets.some((x) => x.slot === 'image' && x.order === 0));
    assert.ok(!out.assets.some((x) => x.slot === 'image' && x.order === 9));
    assert.ok(out.dropped > 0);
  });

  await t.test('skips single assets the preview would reject (type or size)', () => {
    const blocks = [{ id: 'b', elements: [{ id: 'p', kind: 'photoFrame', imageAssetOrder: 0 }, { id: 'q', kind: 'photoFrame', imageAssetOrder: 1 }] }];
    const cfg = { ...config, blocks } as unknown as TemplateConfigV1;
    const out = selectPreviewAssets(cfg, [a('image', 0, 6 * MB), a('image', 1, 10, 'image/gif'), a('music', 0, 10, 'audio/mpeg')]);
    assert.deepEqual(out.assets.map((x) => x.slot), ['music']);
    assert.equal(out.dropped, 2);
  });
});

test('gallery sampleImageOrders count as referenced photos', () => {
  const cfg = {
    version: 1,
    layoutMode: 'blocks',
    canvasElements: [{ id: 'g0', kind: 'gallery', sampleImageOrders: [3] }],
    blocks: [{ id: 'b', elements: [{ id: 'g', kind: 'gallery', sampleImageOrders: [1, 3] }] }],
  } as unknown as TemplateConfigV1;
  assert.deepEqual([...referencedImageOrders(cfg)].sort(), [1, 3]);
  const out = selectPreviewAssets(cfg, [a('image', 0), a('image', 1), a('image', 2), a('image', 3)]);
  assert.deepEqual(out.assets.map((x) => x.order), [1, 3]);
});
