import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStoredAssets } from './load-stored-assets';

const asset = (id: string, order: number) => ({ id, slot: 'image' as const, order, mimeType: 'image/png' });

test('loadStoredAssets', async (t) => {
  await t.test('keeps the assets that loaded when one of them fails', async () => {
    const fetchFn = async (url: string) => {
      if (url.includes('bad')) return new Response('nope', { status: 504 });
      return new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'image/png' } });
    };
    const result = await loadStoredAssets([asset('a', 0), asset('bad', 1), asset('c', 2)], fetchFn);
    assert.deepEqual(result.loaded.map((a) => a.id), ['a', 'c']);
    assert.equal(result.failed, 1);
    for (const a of result.loaded) {
      assert.equal(a.dirty, false);
      assert.equal(a.blob.size, 2);
    }
  });

  await t.test('counts a network error as a failed asset instead of rejecting', async () => {
    const fetchFn = async (url: string) => {
      if (url.includes('bad')) throw new Error('network');
      return new Response(new Uint8Array([1]));
    };
    const result = await loadStoredAssets([asset('bad', 0), asset('ok', 1)], fetchFn);
    assert.deepEqual(result.loaded.map((a) => a.order), [1]);
    assert.equal(result.failed, 1);
  });

  await t.test('requests each asset through the encoded preview route', async () => {
    const urls: string[] = [];
    await loadStoredAssets([asset('a/b', 0)], async (url) => { urls.push(url); return new Response(''); });
    assert.deepEqual(urls, ['/api/template-assets/a%2Fb']);
  });

  await t.test('an empty list loads nothing', async () => {
    assert.deepEqual(await loadStoredAssets([], async () => new Response('')), { loaded: [], failed: 0 });
  });
});
