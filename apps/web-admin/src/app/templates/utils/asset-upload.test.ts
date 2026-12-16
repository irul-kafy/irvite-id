import test from 'node:test';
import assert from 'node:assert';
import {
  AssetUploadError,
  buildStagedPackageBody,
  stageAssets,
  type StagedRefJson,
  type UploadItem,
} from './asset-upload';
import { friendlyPackageError } from './package-assets';

function makeBlob(bytes: number, type = 'image/png'): Blob {
  return new Blob([new Uint8Array(bytes)], { type });
}

test('stageAssets returns { mode: "direct" } without calling put when tickets API reports direct mode', async () => {
  let putCalls = 0;
  const mockFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ mode: 'direct' }), { status: 201 });
  const mockPut = async () => {
    putCalls += 1;
    return {} as never;
  };

  const result = await stageAssets(
    [{ fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(100) }],
    { deps: { fetch: mockFetch, put: mockPut as never } },
  );

  assert.deepStrictEqual(result, { mode: 'direct' });
  assert.strictEqual(putCalls, 0);
});

test('stageAssets uploads 2 files in blob mode, preserves order, uses multipart > 5 MB, and reports progress up to (2, 2)', async () => {
  const putArgs: Array<{ pathname: string; token: string; multipart?: boolean }> = [];
  const progressCalls: Array<[number, number]> = [];
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        mode: 'blob',
        files: [
          { storageKey: 'media/a.png', clientToken: 'tok-a', ticket: 'tkt-a' },
          { storageKey: 'media/b.mp4', clientToken: 'tok-b', ticket: 'tkt-b' },
        ],
      }),
      { status: 201 },
    );
  const mockPut = async (
    pathname: string,
    _body: unknown,
    opts: { token: string; multipart?: boolean },
  ) => {
    putArgs.push({ pathname, token: opts.token, multipart: opts.multipart });
    return { url: `https://blob.test/${pathname}` } as never;
  };

  const items: UploadItem[] = [
    { fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(1024, 'image/png') },
    { fieldName: 'asset_1', slot: 'video', order: 0, blob: makeBlob(6 * 1024 * 1024, 'video/mp4') },
  ];

  const result = await stageAssets(items, {
    onProgress: (done, total) => progressCalls.push([done, total]),
    deps: { fetch: mockFetch, put: mockPut as never },
  });

  assert.strictEqual(result.mode, 'blob');
  if (result.mode !== 'blob') throw new Error('expected blob mode');
  assert.deepStrictEqual(result.refs, [
    { fieldName: 'asset_0', slot: 'image', order: 0, ticket: 'tkt-a' },
    { fieldName: 'asset_1', slot: 'video', order: 0, ticket: 'tkt-b' },
  ]);
  assert.strictEqual(putArgs.length, 2);
  assert.deepStrictEqual(putArgs[0], {
    pathname: 'media/a.png',
    token: 'tok-a',
    multipart: false,
  });
  assert.deepStrictEqual(putArgs[1], {
    pathname: 'media/b.mp4',
    token: 'tok-b',
    multipart: true,
  });
  assert.deepStrictEqual(progressCalls[progressCalls.length - 1], [2, 2]);
});

test('stageAssets skips tickets and put for sourceAssetId items and keeps them in refs', async () => {
  let ticketPayload: { files: unknown[] } = { files: [] };
  let putCalls = 0;
  const mockFetch: typeof fetch = async (_url, init) => {
    ticketPayload = JSON.parse(String(init?.body ?? '{}')) as { files: unknown[] };
    return new Response(
      JSON.stringify({
        mode: 'blob',
        files: [{ storageKey: 'media/new.png', clientToken: 'tok-new', ticket: 'tkt-new' }],
      }),
      { status: 201 },
    );
  };
  const mockPut = async () => {
    putCalls += 1;
    return {} as never;
  };

  const result = await stageAssets(
    [
      {
        fieldName: 'asset_0',
        slot: 'image',
        order: 0,
        blob: makeBlob(10),
        sourceAssetId: 'stored-asset-1',
      },
      {
        fieldName: 'asset_1',
        slot: 'image',
        order: 1,
        blob: makeBlob(20, 'image/png'),
      },
    ],
    { deps: { fetch: mockFetch, put: mockPut as never } },
  );

  assert.strictEqual(ticketPayload.files.length, 1);
  assert.strictEqual(putCalls, 1);
  assert.deepStrictEqual(result, {
    mode: 'blob',
    refs: [
      { fieldName: 'asset_0', slot: 'image', order: 0, sourceAssetId: 'stored-asset-1' },
      { fieldName: 'asset_1', slot: 'image', order: 1, ticket: 'tkt-new' },
    ],
  });
});

test('stageAssets throws AssetUploadError with Indonesian message when put fails', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        mode: 'blob',
        files: [{ storageKey: 'media/a.png', clientToken: 'tok-a', ticket: 'tkt-a' }],
      }),
      { status: 201 },
    );
  const mockPut = async () => {
    throw new Error('Network offline');
  };

  await assert.rejects(
    () =>
      stageAssets(
        [{ fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(100) }],
        { deps: { fetch: mockFetch, put: mockPut as never } },
      ),
    (err: unknown) =>
      err instanceof AssetUploadError &&
      err.message === 'Unggahan ke penyimpanan gagal. Periksa koneksi lalu simpan lagi.',
  );
});

test('stageAssets maps 413 150 MB ticket error to Indonesian message', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({ message: 'template assets exceed 150 MB in total' }),
      { status: 413 },
    );

  await assert.rejects(
    () =>
      stageAssets(
        [{ fieldName: 'asset_0', slot: 'video', order: 0, blob: makeBlob(100, 'video/mp4') }],
        { deps: { fetch: mockFetch } },
      ),
    (err: unknown) =>
      err instanceof AssetUploadError &&
      err.message === 'Total aset template maksimal 150 MB.',
  );
});

test('stageAssets reuses cached refs across retry in the same save session without re-uploading Blob', async () => {
  const blob0 = makeBlob(100, 'image/png');
  const blob1 = makeBlob(200, 'image/png');
  const cache = new Map<Blob, StagedRefJson>();
  let putCalls = 0;
  let ticketCallCount = 0;

  const mockFetch: typeof fetch = async (_url, init) => {
    ticketCallCount += 1;
    const body = JSON.parse(String(init?.body ?? '{}')) as { files: unknown[] };
    return new Response(
      JSON.stringify({
        mode: 'blob',
        files: body.files.map((_, idx) => ({
          storageKey: `media/c-${ticketCallCount}-${idx}.png`,
          clientToken: `tok-${ticketCallCount}-${idx}`,
          ticket: `tkt-${ticketCallCount}-${idx}`,
        })),
      }),
      { status: 201 },
    );
  };
  const mockPut = async () => {
    putCalls += 1;
    return {} as never;
  };

  const items: UploadItem[] = [
    { fieldName: 'asset_0', slot: 'image', order: 0, blob: blob0 },
    { fieldName: 'asset_1', slot: 'image', order: 1, blob: blob1 },
  ];

  const first = await stageAssets(items, {
    cache,
    deps: { fetch: mockFetch, put: mockPut as never },
  });
  assert.strictEqual(putCalls, 2);

  // Second attempt with the same session cache: 0 new uploads, tickets requested with 0 files (R1)
  const second = await stageAssets(items, {
    cache,
    deps: { fetch: mockFetch, put: mockPut as never },
  });
  assert.strictEqual(putCalls, 2);
  assert.deepStrictEqual(second, first);
});

test('friendlyPackageError maps new Blob upload API errors to Indonesian', () => {
  assert.strictEqual(
    friendlyPackageError('upload ticket is invalid or expired', 'fallback'),
    'Sesi unggah kedaluwarsa. Simpan lagi.',
  );
  assert.strictEqual(
    friendlyPackageError('uploaded file was not found in storage', 'fallback'),
    'File belum sampai ke penyimpanan. Simpan lagi.',
  );
  assert.strictEqual(
    friendlyPackageError('source asset not found', 'fallback'),
    'Aset template asal sudah tidak ada. Muat ulang lalu duplikat lagi.',
  );
});

test('buildStagedPackageBody produces { manifest, assets } JSON accepted by staged registration', () => {
  const manifestJson = JSON.stringify({ name: 'Demo' });
  const refs: StagedRefJson[] = [
    { fieldName: 'asset_0', slot: 'video', order: 0, ticket: 'tkt.sig' },
    { fieldName: 'asset_1', slot: 'image', order: 0, sourceAssetId: 'src-1' },
  ];
  const body = buildStagedPackageBody(manifestJson, refs);
  assert.strictEqual(body.manifest, manifestJson);
  assert.deepStrictEqual(JSON.parse(body.assets), refs);
});
