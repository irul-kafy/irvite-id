import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assetKey,
  loadStoredAssets,
  markAssetsStored,
  mergeLoadedAssets,
  pruneRemovedKeys,
  storedAssetIdToDelete,
} from './load-stored-assets';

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

test('mergeLoadedAssets', async (t) => {
  const blob = new Blob(['x']);
  const stored = (slot: 'image' | 'video', order: number) => ({ id: `${slot}-${order}`, slot, order, blob, dirty: false });

  await t.test('does not bring back an asset removed while it was still loading', () => {
    const merged = mergeLoadedAssets([], [stored('image', 0), stored('video', 0)], new Set([assetKey('video', 0)]));
    assert.deepEqual(merged.map((a) => `${a.slot}:${a.order}`), ['image:0']);
  });

  await t.test('keeps an asset added while loading over the stored copy of the same slot and order', () => {
    const upload = { slot: 'image' as const, order: 0, blob, dirty: true };
    const merged = mergeLoadedAssets([upload], [stored('image', 0)], new Set());
    assert.equal(merged.length, 1);
    assert.equal(merged[0].dirty, true);
  });
});

test('storedAssetIdToDelete', async (t) => {
  const blob = new Blob(['x']);
  const stored = [{ id: 'stored-video-0', slot: 'video' as const, order: 0, mimeType: 'video/webm' }];

  await t.test('deletes the stored copy of an asset that is still loading', () => {
    assert.equal(storedAssetIdToDelete([], stored, 'video', 0), 'stored-video-0');
  });

  await t.test('does not touch the stored copy when an unsaved local replacement is removed', () => {
    const local = [{ slot: 'video' as const, order: 0, blob, dirty: true }];
    assert.equal(storedAssetIdToDelete(local, stored, 'video', 0), undefined);
  });

  await t.test('never deletes through an unsaved entry, even one that carries an id', () => {
    const local = [{ id: 'stale-id', slot: 'video' as const, order: 0, blob, dirty: true }];
    assert.equal(storedAssetIdToDelete(local, stored, 'video', 0), undefined);
  });

  await t.test('deletes a saved asset by its own id', () => {
    const saved = [{ id: 'saved-1', slot: 'video' as const, order: 0, blob, dirty: false }];
    assert.equal(storedAssetIdToDelete(saved, stored, 'video', 0), 'saved-1');
  });
});

test('markAssetsStored gives uploaded assets their server id and leaves the rest alone', () => {
  const blob = new Blob(['x']);
  const song = { slot: 'music' as const, order: 0, blob, dirty: true };
  const later = { slot: 'thumbnail' as const, order: 0, blob, dirty: true };
  const photo = { id: 'p1', slot: 'image' as const, order: 0, blob, dirty: false };
  const response = {
    assets: [
      { id: 'm-new', slot: 'music', order: 0 },
      { id: 'other', slot: 'image', order: 0 },
    ],
  };
  const next = markAssetsStored([photo, song, later], [song], response);
  assert.deepEqual(next, [photo, { ...song, id: 'm-new', dirty: false }, later]);
  // The song can now be deleted on the server without a reload.
  assert.equal(storedAssetIdToDelete(next, [], 'music', 0), 'm-new');
  // An answer without a usable list still marks the upload as stored.
  for (const odd of [null, {}, { assets: 'x' }, { assets: [null, { id: 1 }] }]) {
    assert.equal(markAssetsStored([song], [song], odd)[0].dirty, false);
  }
});

test('pruneRemovedKeys keeps marks for slots the server still lists, drops the rest', () => {
  const removed = new Set([assetKey('video', 0), assetKey('image', 3)]);
  const stored = [{ id: 'v0', slot: 'video' as const, order: 0, mimeType: 'video/mp4' }];
  assert.deepEqual([...pruneRemovedKeys(removed, stored)], [assetKey('video', 0)]);
  assert.equal(pruneRemovedKeys(removed, []).size, 0);
});

test('loadStoredAssets asks the given file address', async () => {
  const urls: string[] = [];
  await loadStoredAssets([asset('a', 0)], async (url) => { urls.push(url); return new Response(''); }, undefined, (id) => `/files/${id}`);
  assert.deepEqual(urls, ['/files/a']);
});
