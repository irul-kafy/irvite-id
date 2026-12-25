import test from 'node:test';
import assert from 'node:assert';
import {
  AssetUploadError,
  AssetUploadUnauthorizedError,
  buildStagedPackageBody,
  registerStaged,
  sniffContentType,
  StagedUploadCache,
  stagedCacheFrom,
  stageAssets,
  type StagedRefJson,
  type UploadItem,
} from './asset-upload';
import { friendlyPackageError } from './package-assets';
import { studioEndpoints } from './studio-target';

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
  const cache = new StagedUploadCache();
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

// ---- fix wave ----

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);

function ticketingFetch(log: Array<{ files: Array<{ contentType: string }>; templateId?: string }>): typeof fetch {
  let round = 0;
  return async (_url, init) => {
    round += 1;
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      files: Array<{ contentType: string }>;
      templateId?: string;
    };
    log.push(body);
    return new Response(
      JSON.stringify({
        mode: 'blob',
        files: body.files.map((_, idx) => ({
          storageKey: `media/r${round}-${idx}.png`,
          clientToken: `tok-${round}-${idx}`,
          ticket: `tkt-${round}-${idx}`,
        })),
      }),
      { status: 201 },
    );
  };
}

test('C1: a failed registration (409) drops the cache, so the retry uploads again with fresh tickets', async () => {
  const cache = new StagedUploadCache();
  const log: Array<{ files: Array<{ contentType: string }> }> = [];
  let putCalls = 0;
  const deps = {
    fetch: ticketingFetch(log),
    put: (async () => {
      putCalls += 1;
      return {} as never;
    }) as never,
  };
  const items: UploadItem[] = [
    { fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(100) },
  ];

  const first = await stageAssets(items, { cache, deps });
  assert.strictEqual(first.mode, 'blob');
  const res = await registerStaged(cache, async () =>
    new Response(JSON.stringify({ message: 'themeCode is already used by another template' }), { status: 409 }),
  );
  assert.strictEqual(res.status, 409);

  const second = await stageAssets(items, { cache, deps });
  assert.strictEqual(putCalls, 2);
  assert.strictEqual(log[1].files.length, 1);
  assert.ok(second.mode === 'blob');
  assert.ok(first.mode === 'blob');
  assert.notDeepStrictEqual(second.refs, first.refs);
  assert.deepStrictEqual(second.refs[0], { fieldName: 'asset_0', slot: 'image', order: 0, ticket: 'tkt-2-0' });
});

test('C1: a network failure of the registration keeps the cache, so the retry does not upload again', async () => {
  const cache = new StagedUploadCache();
  let putCalls = 0;
  const deps = {
    fetch: ticketingFetch([]),
    put: (async () => {
      putCalls += 1;
      return {} as never;
    }) as never,
  };
  const items: UploadItem[] = [
    { fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(100) },
  ];
  await stageAssets(items, { cache, deps });
  await assert.rejects(() =>
    registerStaged(cache, async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
  await stageAssets(items, { cache, deps });
  assert.strictEqual(putCalls, 1);
});

test('C1: refs are never shared between package and template uploads, or across slot/order changes', async () => {
  const cache = new StagedUploadCache();
  const log: Array<{ files: Array<{ contentType: string }>; templateId?: string }> = [];
  let putCalls = 0;
  const deps = {
    fetch: ticketingFetch(log),
    put: (async () => {
      putCalls += 1;
      return {} as never;
    }) as never,
  };
  const blob = makeBlob(100);
  const asImage0: UploadItem[] = [{ fieldName: 'asset_0', slot: 'image', order: 0, blob }];

  await stageAssets(asImage0, { cache, templateId: 'tpl-x', deps });
  assert.strictEqual(putCalls, 1);
  // Duplicate (package, templateId null) must not reuse the template-bound ticket.
  await stageAssets(asImage0, { cache, deps });
  assert.strictEqual(putCalls, 2);
  // Renumbered image: the ticket is bound to order 0, so order 1 uploads again.
  await stageAssets([{ fieldName: 'asset_0', slot: 'image', order: 1, blob }], { cache, templateId: 'tpl-x', deps });
  assert.strictEqual(putCalls, 3);
  // Same scope again: reused.
  await stageAssets(asImage0, { cache, templateId: 'tpl-x', deps });
  assert.strictEqual(putCalls, 3);
});

test('M2: contentType comes from the first bytes, so a PNG named .jpg is declared image/png', async () => {
  const log: Array<{ files: Array<{ contentType: string }> }> = [];
  const putTypes: string[] = [];
  const blob = new Blob([PNG_BYTES], { type: 'image/jpeg' });
  await stageAssets([{ fieldName: 'asset_0', slot: 'image', order: 0, blob, name: 'foto.jpg' }], {
    deps: {
      fetch: ticketingFetch(log),
      put: (async (_p: string, _b: unknown, o: { contentType: string }) => {
        putTypes.push(o.contentType);
        return {} as never;
      }) as never,
    },
  });
  assert.strictEqual(log[0].files[0].contentType, 'image/png');
  assert.deepStrictEqual(putTypes, ['image/png']);
});

test('M2: sniffContentType matches the API signatures and returns null for unknown bytes', () => {
  assert.strictEqual(sniffContentType(PNG_BYTES), 'image/png');
  assert.strictEqual(sniffContentType(JPEG_BYTES), 'image/jpeg');
  assert.strictEqual(
    sniffContentType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    'image/webp',
  );
  assert.strictEqual(sniffContentType(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70])), 'video/mp4');
  assert.strictEqual(sniffContentType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])), 'video/webm');
  assert.strictEqual(sniffContentType(new Uint8Array([0x49, 0x44, 0x33, 4])), 'audio/mpeg');
  assert.strictEqual(sniffContentType(new Uint8Array([0xff, 0xfb, 0x90, 0x64])), 'audio/mpeg');
  assert.strictEqual(sniffContentType(new Uint8Array([1, 2, 3, 4])), null);
});

test('M2: unknown bytes fall back to blob.type', async () => {
  const log: Array<{ files: Array<{ contentType: string }> }> = [];
  await stageAssets(
    [{ fieldName: 'asset_0', slot: 'music', order: 0, blob: new Blob([new Uint8Array(16)], { type: 'audio/mpeg' }) }],
    { deps: { fetch: ticketingFetch(log), put: (async () => ({}) as never) as never } },
  );
  assert.strictEqual(log[0].files[0].contentType, 'audio/mpeg');
});

test('M3: a 401 from the tickets route throws AssetUploadUnauthorizedError', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
  await assert.rejects(
    () =>
      stageAssets([{ fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(10) }], {
        deps: { fetch: mockFetch },
      }),
    (err: unknown) => err instanceof AssetUploadUnauthorizedError && err instanceof AssetUploadError,
  );
});

test('M2/M7: new API messages map to Indonesian', () => {
  assert.strictEqual(
    friendlyPackageError('uploaded file content does not match declared type', 'fallback'),
    'Isi file tidak sesuai jenisnya. Pilih file lain.',
  );
  assert.strictEqual(
    friendlyPackageError('Upload is temporarily unavailable', 'fallback'),
    'Unggahan sedang tidak tersedia. Hubungi admin.',
  );
});

// ---- Graphify review fixes ----

function blobTickets(count: number): typeof fetch {
  return async () =>
    new Response(
      JSON.stringify({
        mode: 'blob',
        files: Array.from({ length: count }, (_, i) => ({
          storageKey: `media/k${i}.png`,
          clientToken: `tok-${i}`,
          ticket: `tkt-${i}`,
        })),
      }),
      { status: 201 },
    );
}

test('stageAssets: one failed put stops the other workers (no new put, no cache write, no progress) and aborts in-flight puts', async () => {
  const cache = new StagedUploadCache();
  const progressCalls: Array<[number, number]> = [];
  const signals: Array<AbortSignal | undefined> = [];
  let putCalls = 0;
  const mockPut = async (
    pathname: string,
    _body: unknown,
    opts: { abortSignal?: AbortSignal },
  ) => {
    putCalls += 1;
    signals.push(opts.abortSignal);
    if (pathname === 'media/k0.png') {
      throw new Error('Network offline');
    }
    // Ignores the abort on purpose: a late success must still be dropped.
    await new Promise((resolve) => setTimeout(resolve, 20));
    return {} as never;
  };
  const items: UploadItem[] = Array.from({ length: 5 }, (_, i) => ({
    fieldName: `asset_${i}`,
    slot: 'image' as const,
    order: i,
    blob: makeBlob(100),
  }));

  await assert.rejects(
    () =>
      stageAssets(items, {
        cache,
        onProgress: (done, total) => progressCalls.push([done, total]),
        deps: { fetch: blobTickets(5), put: mockPut as never },
      }),
    AssetUploadError,
  );
  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.strictEqual(putCalls, 3, 'no put starts after the failure');
  assert.deepStrictEqual(progressCalls, []);
  for (const item of items) {
    assert.strictEqual(cache.get(undefined, item.slot, item.order, item.blob), undefined);
  }
  assert.ok(signals.every((signal) => signal?.aborted === true), 'in-flight puts are aborted');
});

for (const [label, body] of [
  ['a body that is not JSON', '<html>gateway</html>'],
  ['a JSON body without mode', '{}'],
  ['an unknown mode', '{"mode":"other"}'],
  ['blob mode without files', '{"mode":"blob"}'],
] as const) {
  test(`stageAssets: a 2xx tickets response with ${label} is an error, never direct mode`, async () => {
    let putCalls = 0;
    await assert.rejects(
      () =>
        stageAssets(
          [{ fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(100) }],
          {
            deps: {
              fetch: async () => new Response(body, { status: 200 }),
              put: (async () => {
                putCalls += 1;
                return {} as never;
              }) as never,
            },
          },
        ),
      (err: unknown) =>
        err instanceof AssetUploadError &&
        err.message === 'Gagal menyiapkan unggahan aset. Coba simpan lagi.',
    );
    assert.strictEqual(putCalls, 0);
  });
}

test('stageAssets: an empty templateId is package scope for both the cache and the request body', async () => {
  const cache = new StagedUploadCache();
  const log: Array<{ files: Array<{ contentType: string }>; templateId?: string }> = [];
  let putCalls = 0;
  const deps = {
    fetch: ticketingFetch(log),
    put: (async () => {
      putCalls += 1;
      return {} as never;
    }) as never,
  };
  const items: UploadItem[] = [{ fieldName: 'asset_0', slot: 'image', order: 0, blob: makeBlob(100) }];

  await stageAssets(items, { cache, templateId: '', deps });
  assert.strictEqual(log[0].templateId, undefined);
  await stageAssets(items, { cache, deps });
  assert.strictEqual(putCalls, 1, 'the package-scope ticket is reused');
  assert.ok(cache.get('', 'image', 0, items[0].blob));
  assert.ok(cache.get(undefined, 'image', 0, items[0].blob));
});

test('stagedCacheFrom creates the cache once and then reuses it', () => {
  const ref: { current: StagedUploadCache | null } = { current: null };
  const first = stagedCacheFrom(ref);
  assert.ok(first instanceof StagedUploadCache);
  assert.strictEqual(stagedCacheFrom(ref), first);
  assert.strictEqual(ref.current, first);
});

test('stageAssets for an event asks the event route and never reuses a template ticket', async () => {
  const blob = makeBlob(10);
  const cache = new StagedUploadCache();
  cache.set('same-id', 'image', 0, blob, 'template-ticket');
  const asked: Array<{ url: string; body: { templateId?: string; files: unknown[] } }> = [];
  const result = await stageAssets([{ fieldName: 'asset_0', slot: 'image', order: 0, blob }], {
    endpoints: studioEndpoints({ kind: 'event', eventId: 'same-id' }),
    cache,
    deps: {
      fetch: (async (url: string, init: RequestInit) => {
        asked.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(
          JSON.stringify({ mode: 'blob', files: [{ storageKey: 'media/a.png', clientToken: 't', ticket: 'event-ticket' }] }),
          { status: 201 },
        );
      }) as typeof fetch,
      put: (async () => ({})) as never,
    },
  });
  assert.strictEqual(asked[0].url, '/api/events/same-id/design/uploads/tickets');
  assert.strictEqual(asked[0].body.files.length, 1);
  assert.strictEqual(asked[0].body.templateId, undefined);
  assert.deepStrictEqual(result, {
    mode: 'blob',
    refs: [{ fieldName: 'asset_0', slot: 'image', order: 0, ticket: 'event-ticket' }],
  });
  assert.strictEqual(cache.get('same-id', 'image', 0, blob), 'template-ticket');
});
