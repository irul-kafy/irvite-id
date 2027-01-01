import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImportPreviewMessage, CLIENT_PACKAGE_LIMITS, countActiveSections, entryReadLimit, parsePackageManifest, readTemplatePackage, TEMPLATE_PACKAGE_EXAMPLE } from './template-package';
import JSZip from 'jszip';

test('template package manifest parser', async (t) => {
  await t.test('accepts the downloadable schema example', () => {
    const parsed = parsePackageManifest(JSON.stringify(TEMPLATE_PACKAGE_EXAMPLE));
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.renderer, 'GENERIC');
    assert.equal(parsed.config.sections.length, 9);
  });

  await t.test('rejects executable renderers and unsafe asset paths', () => {
    assert.throws(() => parsePackageManifest(JSON.stringify({
      ...TEMPLATE_PACKAGE_EXAMPLE,
      renderer: 'CUSTOM_JS',
    })), /GENERIC/);
    assert.throws(() => parsePackageManifest(JSON.stringify({
      ...TEMPLATE_PACKAGE_EXAMPLE,
      assets: { background: '../secret.png' },
    })), /tidak aman/);
  });

  await t.test('accepts manifests above 64 KB that fit the blocks config limit', () => {
    const raw = JSON.stringify(TEMPLATE_PACKAGE_EXAMPLE) + ' '.repeat(100 * 1024);
    assert.equal(parsePackageManifest(raw).schemaVersion, 1);
    assert.ok(CLIENT_PACKAGE_LIMITS.manifestBytes > 262144);
    assert.throws(
      () => parsePackageManifest(JSON.stringify(TEMPLATE_PACKAGE_EXAMPLE) + ' '.repeat(CLIENT_PACKAGE_LIMITS.manifestBytes)),
      /288 KB/,
    );
  });

  await t.test('allows as many package files as the API (42, a full template)', () => {
    assert.equal(CLIENT_PACKAGE_LIMITS.files, 42);
  });

  await t.test('rejects malformed configs without throwing implementation errors', () => {
    assert.throws(() => parsePackageManifest(JSON.stringify({
      ...TEMPLATE_PACKAGE_EXAMPLE,
      config: null,
    })), /Struktur config/);
  });
});

test('ZIP imports extract only declared files with bounded output', async () => {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: { background: 'assets/garden.png' } }));
  zip.file('assets/garden.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const result = await readTemplatePackage(new File([new Uint8Array(bytes)], 'garden.zip'));
  assert.equal(result.assets[0].blob.type, 'image/png');
  assert.equal(result.assets[0].slot, 'background');
  zip.file('script.js', 'alert(1)');
  const undeclared = await zip.generateAsync({ type: 'uint8array' });
  await assert.rejects(readTemplatePackage(new File([new Uint8Array(undeclared)], 'bad.zip')), /tidak dideklarasikan/);
});

test('rejects compressed assets that exceed the image output limit', async () => {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ ...TEMPLATE_PACKAGE_EXAMPLE, assets: { background: 'large.png' } }));
  zip.file('large.png', new Uint8Array(6 * 1024 * 1024));
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  assert.ok(bytes.length < 100000);
  await assert.rejects(readTemplatePackage(new File([new Uint8Array(bytes)], 'compressed.zip')), /melebihi batas ukuran/);
});

test('readTemplatePackage accepts a ZIP over 30 MB (videos) and refuses one over the package limit', async () => {
  const MB = 1024 * 1024;
  // 40 MB of junk: past the old 30 MB cap, so only the ZIP parsing may complain now.
  const big = new File([new Uint8Array(40 * MB)], 'video-template.zip');
  await assert.rejects(readTemplatePackage(big), (error: Error) => !/batas/.test(error.message));
  const tooBig = { name: 'huge.zip', size: CLIENT_PACKAGE_LIMITS.inputBytes + 1 } as File;
  await assert.rejects(readTemplatePackage(tooBig), /File melebihi batas 150 MB\./);
});

test('entryReadLimit caps a ZIP entry by the remaining 150 MB total, with the total message', () => {
  const MB = 1024 * 1024;
  assert.deepEqual(entryReadLimit(30 * MB, 100 * MB, 'a.mp4'), { limit: 30 * MB, message: 'File a.mp4 setelah diekstrak melebihi batas ukuran.' });
  assert.deepEqual(entryReadLimit(30 * MB, 10 * MB, 'a.mp4'), { limit: 10 * MB, message: 'Total aset setelah diekstrak melebihi 150 MB.' });
  assert.equal(entryReadLimit(30 * MB, -5, 'a.mp4').limit, 0);
});

test('countActiveSections counts the visible blocks of a Studio design, not the old sections list', () => {
  const sections = TEMPLATE_PACKAGE_EXAMPLE.config.sections;
  assert.equal(countActiveSections({ ...TEMPLATE_PACKAGE_EXAMPLE.config }), sections.filter((s) => s.enabled).length);
  const block = (id: string, hidden?: boolean) =>
    ({ id, kind: 'custom', label: id, height: { mode: 'auto' }, background: { type: 'none' }, elements: [], ...(hidden ? { hidden } : {}) }) as never;
  assert.equal(
    countActiveSections({ ...TEMPLATE_PACKAGE_EXAMPLE.config, layoutMode: 'blocks', blocks: [block('a'), block('b'), block('c', true)] }),
    2,
  );
});

test('buildImportPreviewMessage leaves out what makes the preview refuse the whole message', () => {
  const blob = new Blob(['x'], { type: 'image/png' });
  const asset = (slot: 'thumbnail' | 'image' | 'ornament', order: number) =>
    ({ fieldName: 'asset_0', path: 'a.png', slot, order, blob });
  const config = {
    ...TEMPLATE_PACKAGE_EXAMPLE.config,
    layoutMode: 'blocks',
    blocks: [{ id: 'c', kind: 'cover', label: 'Sampul', height: { mode: 'auto' }, background: { type: 'image', imageAssetOrder: 1 }, elements: [] }],
  } as never;
  const message = buildImportPreviewMessage({
    manifest: { ...TEMPLATE_PACKAGE_EXAMPLE, config },
    manifestJson: '',
    sourceName: 'a.zip',
    assets: [asset('thumbnail', 0), asset('thumbnail', 1), asset('ornament', 0), asset('image', 0), asset('image', 1)],
  });
  assert.equal(message.type, 'TEMPLATE_PREVIEW_UPDATE');
  assert.equal(message.payload.name, TEMPLATE_PACKAGE_EXAMPLE.name);
  assert.deepEqual(message.payload.assets.map(({ slot, order }) => `${slot}:${order}`), ['ornament:0', 'image:1']);
});
