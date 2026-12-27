import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET } from './route';

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const ASSET_ID = '22222222-2222-4222-8222-222222222222';
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

function makeReq(token?: string, range?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.cookie = `irvite_client_token=${token}`;
  if (range) headers.range = range;
  return new NextRequest(
    `http://localhost:3002/api/client/events/${EVENT_ID}/design/assets/${ASSET_ID}/file`,
    { headers },
  );
}

describe('GET /api/client/events/[eventId]/design/assets/[assetId]/file', () => {
  it('returns 401 with no-store when client cookie is missing', async () => {
    const res = await GET(makeReq(), {
      params: Promise.resolve({ eventId: EVENT_ID, assetId: ASSET_ID }),
    });
    assert.equal(res.status, 401);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  });

  it('returns 400 when eventId or assetId is not a UUID', async () => {
    const badEvent = await GET(makeReq('tok'), {
      params: Promise.resolve({ eventId: 'not-a-uuid', assetId: ASSET_ID }),
    });
    assert.equal(badEvent.status, 400);
    const badAsset = await GET(makeReq('tok'), {
      params: Promise.resolve({ eventId: EVENT_ID, assetId: '../secret' }),
    });
    assert.equal(badAsset.status, 400);
  });

  it('relays 302 redirect Location without buffering (redirect: manual)', async () => {
    let seenRedirect: RequestRedirect | undefined;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      seenRedirect = init?.redirect;
      return new Response(null, {
        status: 302,
        headers: { location: 'https://blob.example/video.mp4?sig=1' },
      });
    }) as typeof fetch;

    const res = await GET(makeReq('tok'), {
      params: Promise.resolve({ eventId: EVENT_ID, assetId: ASSET_ID }),
    });
    assert.equal(seenRedirect, 'manual');
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), 'https://blob.example/video.mp4?sig=1');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('forwards Range header and returns 206 metadata with nosniff', async () => {
    let seenRange: string | null = null;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      seenRange = new Headers(init?.headers).get('range');
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 206,
        headers: {
          'content-type': 'video/mp4',
          'content-length': '4',
          'content-range': 'bytes 0-3/100',
          'accept-ranges': 'bytes',
        },
      });
    }) as typeof fetch;

    const res = await GET(makeReq('tok', 'bytes=0-3'), {
      params: Promise.resolve({ eventId: EVENT_ID, assetId: ASSET_ID }),
    });
    assert.equal(seenRange, 'bytes=0-3');
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), 'bytes 0-3/100');
    assert.equal(res.headers.get('accept-ranges'), 'bytes');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });
});
