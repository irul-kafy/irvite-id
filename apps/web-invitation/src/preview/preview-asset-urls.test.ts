import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reusePreviewAssetUrls } from './preview-asset-urls';

const blob = (text: string, type = 'video/webm') => new Blob([text], { type });

function fakeUrls() {
  let next = 0;
  const revoked: string[] = [];
  return {
    create: () => `blob:${++next}`,
    revoke: (url: string) => revoked.push(url),
    revoked,
  };
}

describe('reusePreviewAssetUrls', () => {
  it('keeps the same URL for an unchanged asset across messages, so a playing video is not restarted', () => {
    const urls = fakeUrls();
    const first = reusePreviewAssetUrls(new Map(), [{ slot: 'video', order: 0, blob: blob('abc') }], urls.create, urls.revoke);
    const second = reusePreviewAssetUrls(first.cache, [{ slot: 'video', order: 0, blob: blob('abc') }], urls.create, urls.revoke);
    assert.equal(second.assets[0].src, first.assets[0].src);
    assert.deepEqual(urls.revoked, []);
  });

  it('makes a new URL for a replaced asset and revokes the old one', () => {
    const urls = fakeUrls();
    const first = reusePreviewAssetUrls(new Map(), [{ slot: 'video', order: 0, blob: blob('abc') }], urls.create, urls.revoke);
    const second = reusePreviewAssetUrls(first.cache, [{ slot: 'video', order: 0, blob: blob('longer') }], urls.create, urls.revoke);
    assert.notEqual(second.assets[0].src, first.assets[0].src);
    assert.deepEqual(urls.revoked, [first.assets[0].src]);
  });

  it('revokes URLs of assets that are gone', () => {
    const urls = fakeUrls();
    const first = reusePreviewAssetUrls(new Map(), [{ slot: 'image', order: 1, blob: blob('x', 'image/png') }], urls.create, urls.revoke);
    const second = reusePreviewAssetUrls(first.cache, [], urls.create, urls.revoke);
    assert.equal(second.assets.length, 0);
    assert.deepEqual(urls.revoked, [first.assets[0].src]);
    assert.equal(second.cache.size, 0);
  });
});
