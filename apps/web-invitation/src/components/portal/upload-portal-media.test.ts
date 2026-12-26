import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PortalSlot } from './portal-api';
import { photoSize } from './prepare-photo';
import { uploadPortalMedia } from './upload-portal-media';

const gallery: PortalSlot = { key: 'gallery', label: 'Galeri foto', mediaType: 'PHOTO', multiple: true, maxItems: 6 };
const music: PortalSlot = { key: 'bg-music', label: 'Musik latar', mediaType: 'AUDIO', maxSizeBytes: 10 * 1024 * 1024 };
const file = (mb: number, name: string, type: string) => new File([new Uint8Array(mb * 1024 * 1024)], name, { type });

const server = (...answers: ([number, unknown] | 'lost')[]) => {
  const calls: { url: string; body: unknown }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: init.body });
    const answer = answers[calls.length - 1];
    if (answer === 'lost') throw new TypeError('network');
    return new Response(JSON.stringify(answer[1]), { status: answer[0] });
  }) as typeof fetch;
  return { calls, request };
};
const keep = async (photo: File) => photo;
const never = async () => assert.fail('nothing should go to the storage');

describe('uploading to an invitation', () => {
  it('sends a prepared photo in one request', async () => {
    const { calls, request } = server([201, {}]);
    const small = file(1, 'kecil.jpg', 'image/jpeg');
    const answer = await uploadPortalMedia('ev-1', gallery, file(9, 'besar.jpg', 'image/jpeg'), {
      request,
      prepare: async () => small,
      put: never,
    });
    assert.equal(answer.ok, true);
    assert.equal(calls[0].url, '/api/client/events/ev-1/media');
    const form = calls[0].body as FormData;
    assert.equal((form.get('file') as File).name, 'kecil.jpg');
    assert.deepEqual([form.get('type'), form.get('slot')], ['PHOTO', 'gallery']);
  });

  it('sends music over 4 MB straight to the storage, and registers again after a lost answer', async () => {
    const ticket = { mode: 'blob', storageKey: 'a/b.mp3', clientToken: 'tok', ticket: 'tik' };
    const { calls, request } = server([200, ticket], 'lost', [201, {}]);
    const stored: string[] = [];
    const answer = await uploadPortalMedia('ev-1', music, file(6, 'lagu.mp3', 'audio/mpeg'), {
      request,
      prepare: keep,
      put: async (key) => void stored.push(key),
    });
    assert.equal(answer.ok, true);
    assert.deepEqual(stored, ['a/b.mp3']);
    assert.deepEqual(calls.map(({ url }) => url.replace('/api/client/events/ev-1/media/', '')), [
      'upload-ticket',
      'register',
      'register',
    ]);
    assert.deepEqual(JSON.parse(String(calls[2].body)), { ticket: 'tik' });
  });

  it('refuses a file over the limit before sending anything', async () => {
    const { calls, request } = server();
    const answer = await uploadPortalMedia('ev-1', music, file(11, 'lagu.mp3', 'audio/mpeg'), { request, put: never });
    assert.equal(!answer.ok && answer.message, 'Berkas terlalu besar. Paling besar 10 MB.');
    assert.equal(calls.length, 0);
  });

  it('says so when the photo cannot be read or the storage fails', async () => {
    const unreadable = await uploadPortalMedia('ev-1', gallery, file(1, 'a.heic', 'image/heic'), {
      ...server(),
      prepare: async () => Promise.reject(new Error('x')),
    });
    assert.match(unreadable.ok ? '' : unreadable.message, /JPG atau PNG/);
    const ticket = { mode: 'blob', storageKey: 'k', clientToken: 't', ticket: 't' };
    const failed = await uploadPortalMedia('ev-1', music, file(6, 'a.mp3', 'audio/mpeg'), {
      ...server([200, ticket]),
      put: async () => Promise.reject(new Error('x')),
    });
    assert.match(failed.ok ? '' : failed.message, /Unggahan terputus/);
  });
});

describe('the size a photo is stored at', () => {
  it('fits 2000 pixels and never grows', () => {
    assert.deepEqual(photoSize(6000, 4000), [2000, 1333]);
    assert.deepEqual(photoSize(800, 600), [800, 600]);
  });
});
