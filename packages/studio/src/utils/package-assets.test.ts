import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPackageAssetDeclarations, remapConfigAssetOrders, friendlyPackageError, configSizeError, packageAssetTotalError, planAssetUploads } from './package-assets';
import { parsePackageManifest, TEMPLATE_PACKAGE_EXAMPLE } from './template-package-contract';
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

  await t.test('carries sourceAssetId for non-dirty assets with id and omits it for dirty assets', () => {
    const { orderedAssets } = buildPackageAssetDeclarations([
      { slot: 'image', order: 0, blob: blob(), id: 'stored-img-0', dirty: false },
      { slot: 'image', order: 1, blob: blob(), id: 'stored-img-1', dirty: true },
      { slot: 'video', order: 0, blob: blob('video/mp4'), id: 'stored-vid-0' },
    ]);
    assert.equal(orderedAssets[0].sourceAssetId, 'stored-img-0');
    assert.equal(orderedAssets[1].sourceAssetId, undefined);
    assert.equal(orderedAssets[2].sourceAssetId, 'stored-vid-0');
  });

  await t.test('supports thumbnail orders 0 (thumbnail) and 1 (thumbnailInner) for 2-phone catalog', () => {
    const { manifestAssets, orderedAssets } = buildPackageAssetDeclarations([
      asset('thumbnail', 1),
      asset('thumbnail', 0),
      asset('background', 0),
    ]);
    assert.deepEqual(
      orderedAssets.map((a) => [a.fieldName, a.slot, a.order]),
      [
        ['asset_0', 'thumbnail', 0],
        ['asset_1', 'thumbnail', 1],
        ['asset_2', 'background', 0],
      ],
    );
    assert.ok(manifestAssets?.thumbnail);
    assert.ok(manifestAssets?.thumbnailInner);
    const parsed = parsePackageManifest(
      JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: manifestAssets }),
    );
    assert.equal(parsed.assets?.thumbnailInner, manifestAssets?.thumbnailInner);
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
  // Stale reference (no asset 9): cleared, so it cannot collide with a renumbered order.
  assert.equal(out.blocks[0].elements[2].imageAssetOrder, undefined);
  assert.ok(!('imageAssetOrder' in out.blocks[0].elements[2]));
  assert.equal(out.canvasElements[0].assetOrder, 0);
  const layers = (out as unknown as { animatedLayers: Array<{ assetOrder: number }> }).animatedLayers;
  assert.equal(layers[0].assetOrder, 0);
  assert.equal(layers.length, 1, 'layer with a missing ornament is dropped');
  assert.equal((config.blocks as unknown as Array<{ background: { imageAssetOrder: number } }>)[0].background.imageAssetOrder, 5);
});

test('remapConfigAssetOrders clears stale references that would collide after renumbering', () => {
  const config = {
    version: 1,
    blocks: [
      {
        id: 'b1',
        background: { type: 'image', imageAssetOrder: 0 },
        elements: [
          { id: 'kept', kind: 'photoFrame', imageAssetOrder: 3 },
          { id: 'stale', kind: 'photoFrame', imageAssetOrder: 0 },
          { id: 'orn', kind: 'ornament', assetOrder: 0 },
        ],
      },
    ],
  } as unknown as TemplateConfigV1;
  // Only image 3 exists (-> 0); old order 0 is gone, ornament map unchanged.
  const out = remapConfigAssetOrders(config, new Map([[3, 0]]), new Map([[0, 0]])) as unknown as {
    blocks: Array<{ background: { imageAssetOrder?: number }; elements: Array<{ imageAssetOrder?: number; assetOrder?: number }> }>;
  };
  assert.equal(out.blocks[0].elements[0].imageAssetOrder, 0);
  assert.equal(out.blocks[0].elements[1].imageAssetOrder, undefined, 'stale 0 must not show the photo that was 3');
  assert.equal(out.blocks[0].background.imageAssetOrder, undefined);
  assert.equal(out.blocks[0].elements[2].assetOrder, 0, 'unchanged ornament map leaves ornaments alone');
});

test('friendlyPackageError', async (t) => {
  await t.test('maps known API messages to Indonesian', () => {
    const cases: Array<[string, RegExp]> = [
      ['Uploaded assets must match the manifest declarations', /Aset yang diunggah tidak cocok/],
      ['Every uploaded asset must be declared exactly once', /Aset yang diunggah tidak cocok/],
      ['themeCode is already used by another template', /Kode template sudah dipakai/],
      ['Use a new themeCode; built-in theme codes are reserved', /Kode template bawaan/],
      ['template assets exceed 150 MB in total', /Total aset template maksimal 150 MB\./],
      ['image asset exceeds its size limit', /Ukuran salah satu aset/],
      ['manifest.json exceeds the 288KB limit', /Desain terlalu besar/],
      ['Template configuration exceeds 256KB limit', /Desain terlalu besar/],
      ['Field value too long', /Desain terlalu besar/],
      ['Block layout requires TEMPLATE_STUDIO_V2', /TEMPLATE_STUDIO_V2/],
      ['Another template import is in progress. Check the catalog before retrying.', /Impor template lain/],
      ['Another asset update for this template is in progress. Reload before retrying.', /Perubahan aset lain/],
      ['Unsupported or unrecognized asset file signature', /Format aset tidak didukung/],
      ['image only accepts PNG, JPEG, or WebP images', /Format aset tidak didukung/],
      ['Widget rsvp can be used only once', /lebih dari sekali/],
      ['Upload requires a Content-Length header', /ukuran unggahan tidak diketahui/i],
    ];
    for (const [raw, expected] of cases) {
      const out = friendlyPackageError(raw, 'fallback');
      assert.match(out, expected, raw);
      if (!/TEMPLATE_STUDIO_V2/.test(raw)) assert.ok(!out.includes(raw), `raw text leaked: ${raw}`);
    }
  });
  await t.test('unknown messages fall back to the Indonesian generic text and log the raw one', () => {
    const logged: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => { logged.push(args); };
    try {
      assert.equal(friendlyPackageError('Some new English server error', 'Gagal menyimpan'), 'Gagal menyimpan');
      assert.equal(friendlyPackageError(['a', 'b'], 'Gagal menyimpan'), 'Gagal menyimpan');
    } finally {
      console.error = original;
    }
    assert.equal(logged.length, 2);
    assert.equal(friendlyPackageError(undefined, 'fallback'), 'fallback');
  });
});

test('video extensions', () => {
  const { orderedAssets } = buildPackageAssetDeclarations([asset('background', 0, 'video/mp4')]);
  assert.ok(orderedAssets[0].path.endsWith('.mp4'));
});

test('configSizeError', async (t) => {
  const base = { ...TEMPLATE_PACKAGE_EXAMPLE.config } as TemplateConfigV1;
  await t.test('accepts a blocks config up to 256 KB', () => {
    const config = { ...base, layoutMode: 'blocks', pad: 'a'.repeat(200 * 1024) } as unknown as TemplateConfigV1;
    assert.equal(configSizeError(config), null);
  });
  await t.test('rejects a blocks config above 256 KB with an Indonesian message', () => {
    const config = { ...base, layoutMode: 'blocks', pad: 'a'.repeat(262144) } as unknown as TemplateConfigV1;
    assert.equal(configSizeError(config), 'Desain terlalu besar untuk disimpan (maks 256 KB). Kurangi elemen atau bagian.');
  });
  await t.test('reports the size error when interactions push a blocks config over 256 KB', () => {
    const interaction = { action: 'copyText', text: 'x'.repeat(500), press: 'shrink' };
    const elements = Array.from({ length: 240 }, (_, i) => ({ id: `el_${i}`, kind: 'button', label: 'T', scope: 'page', x: 1, y: 1, width: 10, zIndex: 1, opacity: 1, interaction }));
    const block = (i: number) => ({ id: `blk_${i}`, kind: 'custom', label: 'B', elements });
    const config = { ...base, layoutMode: 'blocks', blocks: [block(1), block(2)] } as unknown as TemplateConfigV1;
    assert.equal(configSizeError(config), 'Desain terlalu besar untuk disimpan (maks 256 KB). Kurangi elemen atau bagian.');
  });
  await t.test('keeps the 64 KB limit for legacy configs', () => {
    const config = { ...base, pad: 'a'.repeat(65536) } as unknown as TemplateConfigV1;
    assert.match(configSizeError(config) ?? '', /maks 64 KB/);
    assert.equal(configSizeError(base), null);
  });
});

test('packageAssetTotalError', () => {
  const MB = 1024 * 1024;
  const sized = (size: number) => ({ blob: new Blob([new Uint8Array(size)]) });
  assert.equal(packageAssetTotalError([sized(100 * MB), sized(50 * MB)]), null);
  const message = packageAssetTotalError([sized(100 * MB), sized(51 * MB)]);
  assert.match(message ?? '', /^Total aset 151 MB melebihi batas 150 MB/);
  assert.equal(packageAssetTotalError([]), null);
});

test('remapConfigAssetOrders remaps gallery sampleImageOrders', () => {
  const gallery = (sampleImageOrders?: number[]) => ({ id: 'g', kind: 'gallery', ...(sampleImageOrders ? { sampleImageOrders } : {}) });
  const config = {
    version: 1,
    layoutMode: 'blocks',
    canvasElements: [gallery([7])],
    blocks: [{ id: 'b', elements: [gallery([5, 7, 2, 5])] }],
  } as unknown as TemplateConfigV1;
  const out = remapConfigAssetOrders(config, new Map([[2, 0], [5, 1]]), new Map()) as unknown as {
    canvasElements: Array<{ sampleImageOrders?: number[] }>;
    blocks: Array<{ elements: Array<{ sampleImageOrders?: number[] }> }>;
  };
  assert.deepEqual(out.blocks[0].elements[0].sampleImageOrders, [1, 0]);
  assert.ok(!('sampleImageOrders' in out.canvasElements[0]));
});

test('video orders: declared in the manifest, ordered after music, and remapped', async (t) => {
  await t.test('manifest lists videos and videoPosters; files follow music (API order)', () => {
    const { manifestAssets, orderedAssets } = buildPackageAssetDeclarations([
      asset('videoPoster', 2, 'image/jpeg'),
      asset('video', 2, 'video/mp4'),
      asset('music', 0, 'audio/mpeg'),
      asset('image', 0),
      asset('video', 0, 'video/webm'),
      asset('videoPoster', 0, 'image/jpeg'),
    ]);
    assert.deepEqual(
      orderedAssets.map((x) => [x.slot, x.order]),
      [['image', 0], ['music', 0], ['video', 0], ['video', 1], ['videoPoster', 0], ['videoPoster', 1]],
    );
    assert.deepEqual(manifestAssets?.videos, ['assets/video-0.webm', 'assets/video-1.mp4']);
    assert.deepEqual(manifestAssets?.videoPosters, ['assets/video-poster-0.jpg', 'assets/video-poster-1.jpg']);
  });
  await t.test('returns a videoOrderMap with the renumbering', () => {
    const { videoOrderMap } = buildPackageAssetDeclarations([asset('video', 2, 'video/mp4'), asset('videoPoster', 2, 'image/jpeg')]);
    assert.deepEqual([...videoOrderMap], [[2, 0]]);
  });
  const config = {
    version: 1,
    layoutMode: 'blocks',
    canvasElements: [{ id: 'c', kind: 'video', videoAssetOrder: 1 }],
    blocks: [
      { id: 'b', background: { type: 'video', videoAssetOrder: 2 }, elements: [{ id: 'v', kind: 'video', videoAssetOrder: 2 }] },
      { id: 'b2', background: { type: 'video', videoAssetOrder: 1 }, elements: [] },
    ],
  } as unknown as TemplateConfigV1;
  await t.test('{2->0} remaps elements and backgrounds, and a dropped order clears the field', () => {
    const out = remapConfigAssetOrders(config, new Map(), new Map(), new Map([[2, 0]])) as unknown as {
      canvasElements: Array<{ videoAssetOrder?: number }>;
      blocks: Array<{ background: { videoAssetOrder?: number }; elements: Array<{ videoAssetOrder?: number }> }>;
    };
    assert.equal(out.blocks[0].background.videoAssetOrder, 0);
    assert.equal(out.blocks[0].elements[0].videoAssetOrder, 0);
    assert.equal(out.canvasElements[0].videoAssetOrder, undefined);
    assert.equal(out.blocks[1].background.videoAssetOrder, undefined);
  });
  await t.test('an identity video map leaves the config untouched', () => {
    assert.equal(remapConfigAssetOrders(config, new Map(), new Map(), new Map([[2, 2]])), config);
    assert.equal(remapConfigAssetOrders(config, new Map(), new Map()), config);
  });
});

test('video posters stay paired with their video', async (t) => {
  const paths = (assets: Parameters<typeof buildPackageAssetDeclarations>[0]) => {
    const { manifestAssets, orderedAssets } = buildPackageAssetDeclarations(assets);
    return { manifestAssets, posters: orderedAssets.filter((x) => x.slot === 'videoPoster').map((x) => x.order) };
  };
  const v = (o: number) => asset('video', o, 'video/mp4');
  const p = (o: number) => asset('videoPoster', o, 'image/jpeg');
  await t.test('a video without a poster: posters before the gap stay paired, later ones are dropped', () => {
    const out = paths([v(0), v(1), v(2), p(0), p(2)]);
    assert.deepEqual(out.manifestAssets?.videos?.length, 3);
    assert.deepEqual(out.posters, [0]);
    assert.equal(out.manifestAssets?.videoPosters?.length, 1);
  });
  await t.test('only video 1 has a poster: the poster is not paired with video 0', () => {
    const out = paths([v(0), v(1), v(2), p(1)]);
    assert.deepEqual(out.posters, []);
    assert.equal(out.manifestAssets?.videoPosters, undefined);
  });
  await t.test('an orphan poster (no video at that order) is dropped; renumbering follows the video', () => {
    const out = paths([v(2), p(2), p(1)]);
    assert.deepEqual(out.posters, [0]);
    assert.equal(out.manifestAssets?.videoPosters?.length, 1);
  });
});

test('planAssetUploads: at most one video per request, poster beside its video', async (t) => {
  const MB = 1024 * 1024;
  const sized = (slot: string, order: number, size: number, type = 'image/webp') => ({
    slot: slot as never,
    order,
    blob: new Blob([new Uint8Array(size)], { type }),
  });
  const keys = (plan: Array<Array<{ slot: string; order: number }>>) => plan.map((req) => req.map((a) => `${a.slot}:${a.order}`));
  await t.test('no assets: no request', () => {
    assert.deepEqual(planAssetUploads([]), []);
  });
  await t.test('photos only: one request', () => {
    assert.deepEqual(keys(planAssetUploads([sized('thumbnail', 0, 10), sized('image', 1, 10)])), [['thumbnail:0', 'image:1']]);
  });
  await t.test('two videos with posters and a photo', () => {
    const plan = planAssetUploads([
      sized('video', 1, 10, 'video/mp4'),
      sized('image', 0, 10),
      sized('videoPoster', 0, 10),
      sized('video', 0, 10, 'video/webm'),
      sized('videoPoster', 1, 10),
    ]);
    assert.deepEqual(keys(plan), [['image:0'], ['video:0', 'videoPoster:0'], ['video:1', 'videoPoster:1']]);
    for (const req of plan) assert.ok(req.filter((a) => a.slot === 'video').length <= 1);
  });
  await t.test('a poster whose video is not dirty goes with the other assets', () => {
    assert.deepEqual(keys(planAssetUploads([sized('videoPoster', 2, 10)])), [['videoPoster:2']]);
  });
  await t.test('non-video assets are split so one request stays within 30 MB', () => {
    const plan = planAssetUploads(Array.from({ length: 8 }, (_, i) => sized('image', i, 5 * MB)));
    assert.deepEqual(plan.map((req) => req.length), [6, 2]);
    for (const req of plan) assert.ok(req.reduce((s, a) => s + a.blob.size, 0) <= 30 * MB);
  });
});

test('friendlyPackageError maps the video and total-size server messages', () => {
  const cases: Array<[string, string]> = [
    ['video asset exceeds its size limit', 'Ukuran video maksimal 30 MB.'],
    ['A template can hold at most 3 videos', 'Maksimal 3 video per template.'],
    ['video order must be between 0 and 2', 'Maksimal 3 video per template.'],
    ['video only accepts MP4 or WebM videos', 'Format video harus MP4 atau WebM.'],
    ['template assets exceed 150 MB in total', 'Total aset template maksimal 150 MB.'],
    ['upload exceeds 150 MB in total', 'Total aset template maksimal 150 MB.'],
    // The API builds these from its limits, so any number must still map.
    ['upload exceeds 200 MB in total', 'Total aset template maksimal 150 MB.'],
    ['video order must be between 0 and 4', 'Maksimal 3 video per template.'],
    ['could not verify stored asset sizes', 'Ukuran aset tersimpan belum dapat diperiksa. Coba lagi sebentar lagi.'],
    ['videoPoster asset exceeds its size limit', 'Ukuran salah satu aset melebihi batas (foto 5 MB, video 30 MB, musik 10 MB).'],
  ];
  for (const [raw, expected] of cases) assert.equal(friendlyPackageError(raw, 'fallback'), expected, raw);
});

test('friendlyPackageError maps the upload guard and timeout texts', () => {
  assert.match(friendlyPackageError('Content-Length is required for uploads', 'x'), /Ukuran unggahan tidak diketahui/);
  assert.match(friendlyPackageError('Package upload timed out', 'x'), /mungkin sudah tersimpan/);
  assert.match(friendlyPackageError('Asset upload timed out', 'x'), /mungkin sudah tersimpan/);
});

test('friendlyPackageError maps the BFF metadata limit and the storage timeout to Indonesian', () => {
  const cases: Array<[string, RegExp]> = [
    ['Package metadata exceeds its size limit', /Data paket terlalu besar/],
    ['Storage is temporarily unavailable', /Penyimpanan sedang tidak dapat dihubungi/],
  ];
  for (const [raw, expected] of cases) {
    const out = friendlyPackageError(raw, 'fallback');
    assert.match(out, expected, raw);
    assert.ok(!out.includes(raw), `raw text leaked: ${raw}`);
  }
});
