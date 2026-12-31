import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { NextRequest } from 'next/server';
import { GET } from './route';

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const MEDIA_ID = '22222222-2222-4222-8222-222222222222';

function makeRequest(url: string, opts?: { cookie?: string; range?: string }) {
  const headers = new Headers();
  if (opts?.cookie) headers.set('cookie', opts.cookie);
  if (opts?.range) headers.set('range', opts.range);
  return new NextRequest(url, { headers });
}

describe('GET /api/client/events/[eventId]/media/[mediaId]/file', () => {
  it('returns 401 with no-store when client cookie is missing', async () => {
    const req = makeRequest(`http://localhost:3002/api/client/events/${EVENT_ID}/media/${MEDIA_ID}/file`);
    const res = await GET(req, { params: Promise.resolve({ eventId: EVENT_ID, mediaId: MEDIA_ID }) });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  it('returns 400 when eventId or mediaId is not a UUID', async () => {
    const req = makeRequest('http://localhost:3002/api/client/events/bad/media/id/file', {
      cookie: 'irvite_client_token=tok',
    });
    const res = await GET(req, { params: Promise.resolve({ eventId: 'bad', mediaId: 'id' }) });
    assert.equal(res.status, 400);
  });

  it('relays 302 redirect Location without buffering (redirect: manual)', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      assert.equal(init?.redirect, 'manual');
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://blob.example/audio.mp3' },
      });
    });
    try {
      const req = makeRequest(`http://localhost:3002/api/client/events/${EVENT_ID}/media/${MEDIA_ID}/file`, {
        cookie: 'irvite_client_token=tok',
      });
      const res = await GET(req, { params: Promise.resolve({ eventId: EVENT_ID, mediaId: MEDIA_ID }) });
      assert.equal(res.status, 302);
      assert.equal(res.headers.get('location'), 'https://blob.example/audio.mp3');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    } finally {
      fetchMock.mock.restore();
    }
  });

  it('forwards Range header and returns 206 metadata with nosniff', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      assert.equal(h.get('range'), 'bytes=0-1023');
      return new Response('partial-audio-data', {
        status: 206,
        headers: {
          'content-type': 'audio/mpeg',
          'content-range': 'bytes 0-1023/4096',
          'accept-ranges': 'bytes',
        },
      });
    });
    try {
      const req = makeRequest(`http://localhost:3002/api/client/events/${EVENT_ID}/media/${MEDIA_ID}/file`, {
        cookie: 'irvite_client_token=tok',
        range: 'bytes=0-1023',
      });
      const res = await GET(req, { params: Promise.resolve({ eventId: EVENT_ID, mediaId: MEDIA_ID }) });
      assert.equal(res.status, 206);
      assert.equal(res.headers.get('content-range'), 'bytes 0-1023/4096');
      assert.equal(res.headers.get('accept-ranges'), 'bytes');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    } finally {
      fetchMock.mock.restore();
    }
  });
});
