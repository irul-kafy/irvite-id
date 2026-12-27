import test from 'node:test';
import assert from 'node:assert/strict';
import { AssetUploadUnauthorizedError, StagedUploadCache } from './asset-upload';
import { studioEndpoints } from './studio-target';
import { uploadStudioAssets } from './upload-studio-assets';

const endpoints = studioEndpoints({ kind: 'event', eventId: 'ev1' });
const image = (order: number) => ({ slot: 'image' as const, order, blob: new Blob(['x'], { type: 'image/png' }), dirty: true });
const video = (order: number) => ({ slot: 'video' as const, order, blob: new Blob(['v'], { type: 'video/mp4' }), dirty: true });

function server(mode: 'direct' | 'blob', answer: () => Response) {
  const posts: Array<{ url: string; json: boolean }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/uploads/tickets')) {
      const { files } = JSON.parse(String(init.body)) as { files: unknown[] };
      return Response.json(
        mode === 'direct'
          ? { mode }
          : { mode, files: files.map((_, i) => ({ storageKey: `media/${i}`, clientToken: 't', ticket: `k${i}` })) },
      );
    }
    posts.push({ url, json: typeof init.body === 'string' });
    return answer();
  }) as typeof fetch;
  return { posts, deps: { fetch: fetchFn, put: (async () => ({})) as never } };
}

test('blob mode registers every file in one request', async () => {
  const s = server('blob', () => Response.json({ assets: [{ id: 'a', slot: 'image', order: 0 }] }));
  const stored: unknown[] = [];
  await uploadStudioAssets([image(0), video(0)], {
    endpoints, cache: new StagedUploadCache(), failure: 'Gagal.', deps: s.deps,
    onStored: (batch, response) => stored.push([batch.length, response]),
  });
  assert.deepEqual(s.posts, [{ url: '/api/events/ev1/design/assets', json: true }]);
  assert.deepEqual(stored, [[2, { assets: [{ id: 'a', slot: 'image', order: 0 }] }]]);
});

test('direct mode reports each stored batch, so a later failure does not lose it', async () => {
  let n = 0;
  const s = server('direct', () => (++n === 1 ? Response.json({ assets: [] }) : Response.json({ message: 'x' }, { status: 500 })));
  const stored: number[] = [];
  await assert.rejects(
    uploadStudioAssets([image(0), video(0), video(1)], {
      endpoints, cache: new StagedUploadCache(), failure: 'Gagal.', deps: s.deps,
      onStored: (batch) => stored.push(batch.length),
    }),
    /^Error: Gagal\./,
  );
  assert.equal(stored.length, 1);
});

test('a finished login is reported as such', async () => {
  const s = server('blob', () => new Response(null, { status: 401 }));
  await assert.rejects(
    uploadStudioAssets([image(0)], { endpoints, cache: new StagedUploadCache(), failure: 'Gagal.', deps: s.deps, onStored: () => {} }),
    AssetUploadUnauthorizedError,
  );
});
