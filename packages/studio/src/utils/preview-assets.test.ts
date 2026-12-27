import test from 'node:test';
import assert from 'node:assert/strict';
import { blobRevision, PREVIEW_ASSET_LIMITS, referencedImageOrders, referencedVideoOrders, selectPreviewAssets } from './preview-assets';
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
    const blocks = [{ id: 'b', elements: Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, kind: 'photoFrame', imageAssetOrder: i })) }];
    const cfg = { ...config, blocks } as unknown as TemplateConfigV1;
    const out = selectPreviewAssets(cfg, [
      a('background', 0, 5 * MB),
      a('music', 0, 10 * MB, 'audio/mpeg'),
      ...Array.from({ length: 8 }, (_, i) => a('ornament', i, 5 * MB)),
      ...Array.from({ length: 10 }, (_, i) => a('image', i, 5 * MB)),
      ...Array.from({ length: 14 }, (_, i) => a('image', 10 + i, 5 * MB)),
    ]);
    const total = out.assets.reduce((s, x) => s + x.blob.size, 0);
    assert.ok(total <= PREVIEW_ASSET_LIMITS.totalBytes);
    assert.ok(out.assets.some((x) => x.slot === 'background'));
    assert.ok(out.assets.some((x) => x.slot === 'image' && x.order === 0));
    assert.ok(!out.assets.some((x) => x.slot === 'image' && x.order === 23));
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

test('referencedVideoOrders reads video elements and video block backgrounds', () => {
  const cfg = {
    version: 1,
    layoutMode: 'blocks',
    canvasElements: [{ id: 'v0', kind: 'video', videoAssetOrder: 2 }],
    blocks: [
      { id: 'b', background: { type: 'video', videoAssetOrder: 0 }, elements: [{ id: 'v', kind: 'video', videoAssetOrder: 1 }] },
    ],
  } as unknown as TemplateConfigV1;
  assert.deepEqual([...referencedVideoOrders(cfg)].sort(), [0, 1, 2]);
  assert.equal(referencedVideoOrders(config).size, 0);
});

test('selectPreviewAssets keeps referenced videos with their posters and ranks them after photos', async (t) => {
  const cfg = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [{ id: 'b', elements: [{ id: 'v', kind: 'video', videoAssetOrder: 0 }, { id: 'p', kind: 'photoFrame', imageAssetOrder: 0 }] }],
  } as unknown as TemplateConfigV1;
  const cutCfg = {
    ...cfg,
    blocks: [{ id: 'b', elements: [{ id: 'v', kind: 'video', videoAssetOrder: 0 }, ...Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, kind: 'photoFrame', imageAssetOrder: i }))] }],
  } as unknown as TemplateConfigV1;
  await t.test('keeps a referenced 20 MB MP4 and its poster, drops an unreferenced video', () => {
    const out = selectPreviewAssets(cfg, [
      a('video', 0, 20 * MB, 'video/mp4'),
      a('videoPoster', 0, 100, 'image/jpeg'),
      a('video', 1, 5 * MB, 'video/mp4'),
      a('videoPoster', 1, 100, 'image/jpeg'),
    ]);
    assert.deepEqual(out.assets.map((x) => `${x.slot}:${x.order}`).sort(), ['video:0', 'videoPoster:0']);
  });
  await t.test('a cut drops videos before photos', () => {
    const out = selectPreviewAssets(cutCfg, [
      a('background', 0, 5 * MB),
      ...Array.from({ length: 24 }, (_, i) => a('image', i, 5 * MB)),
      a('video', 0, 30 * MB, 'video/mp4'),
      a('videoPoster', 0, 100, 'image/jpeg'),
    ]);
    assert.ok(out.assets.some((x) => x.slot === 'image' && x.order === 0));
    assert.ok(!out.assets.some((x) => x.slot === 'video'));
    assert.ok(out.dropped > 0);
  });
  await t.test('rejects videos above 30 MB or of another type', () => {
    const out = selectPreviewAssets(cfg, [a('video', 0, 31 * MB, 'video/mp4')]);
    assert.equal(out.assets.length, 0);
    assert.equal(PREVIEW_ASSET_LIMITS.videoBytes, 30 * MB);
    assert.equal(PREVIEW_ASSET_LIMITS.totalBytes, 150 * MB);
  });
});

test('a legacy background video keeps the preview protocol 8 MB limit', () => {
  const cfg = { version: 1, layoutMode: 'blocks', blocks: [] } as unknown as TemplateConfigV1;
  assert.equal(PREVIEW_ASSET_LIMITS.legacyBackgroundVideoBytes, 8 * MB);
  const ok = selectPreviewAssets(cfg, [a('background', 0, 8 * MB, 'video/mp4')]);
  assert.equal(ok.assets.length, 1);
  const tooBig = selectPreviewAssets(cfg, [a('background', 0, 8 * MB + 1, 'video/mp4')]);
  assert.equal(tooBig.assets.length, 0);
  assert.equal(tooBig.dropped, 1);
});

test('blobRevision: stable for the same Blob, different for another Blob with the same bytes', () => {
  const a = new Blob(['same'], { type: 'video/mp4' });
  const b = new Blob(['same'], { type: 'video/mp4' });
  assert.equal(blobRevision(a), blobRevision(a));
  assert.notEqual(blobRevision(a), blobRevision(b));
  assert.ok(blobRevision(a).length <= 64);
});
