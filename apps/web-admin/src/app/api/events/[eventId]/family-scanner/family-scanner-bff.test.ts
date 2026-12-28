/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

const VALID_EVENT_ID = '11111111-1111-4111-8111-111111111111';
let mockAuthToken: string | undefined = 'admin-token';

const originalRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function (id: string) {
  if (id === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) =>
          name === 'auth_token' && mockAuthToken ? { value: mockAuthToken } : undefined,
        delete: () => {},
      }),
    };
  }
  return originalRequire.apply(this, arguments);
};

const { PATCH } = require('./route') as typeof import('./route');

function makeReq(origin: string, body: unknown, contentType = 'application/json') {
  return new Request(`http://localhost:3001/api/events/${VALID_EVENT_ID}/family-scanner`, {
    method: 'PATCH',
    headers: {
      origin,
      'content-type': contentType,
    },
    body: JSON.stringify(body),
  });
}

test('PATCH /api/events/[eventId]/family-scanner rejects foreign origin with 403', async () => {
  mockAuthToken = 'admin-token';
  const res = await PATCH(makeReq('https://evil.example', { enabled: true }), {
    params: Promise.resolve({ eventId: VALID_EVENT_ID }),
  });
  assert.equal(res.status, 403);
});

test('PATCH /api/events/[eventId]/family-scanner rejects unauthenticated with 401', async () => {
  mockAuthToken = undefined;
  const res = await PATCH(makeReq('http://localhost:3001', { enabled: true }), {
    params: Promise.resolve({ eventId: VALID_EVENT_ID }),
  });
  assert.equal(res.status, 401);
});

test('PATCH /api/events/[eventId]/family-scanner rejects invalid UUID or non-boolean enabled with 400', async () => {
  mockAuthToken = 'admin-token';
  const badId = await PATCH(makeReq('http://localhost:3001', { enabled: true }), {
    params: Promise.resolve({ eventId: 'not-a-uuid' }),
  });
  assert.equal(badId.status, 400);

  const badBody = await PATCH(makeReq('http://localhost:3001', { enabled: 'yes' }), {
    params: Promise.resolve({ eventId: VALID_EVENT_ID }),
  });
  assert.equal(badBody.status, 400);
});

test('PATCH /api/events/[eventId]/family-scanner forwards valid toggle to API', async () => {
  mockAuthToken = 'admin-token';
  let forwardedUrl = '';
  let forwardedBody = '';
  const origFetch = global.fetch;
  global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    forwardedUrl = String(url);
    forwardedBody = String(init?.body ?? '');
    return new Response(
      JSON.stringify({ id: VALID_EVENT_ID, familyScannerEnabled: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const res = await PATCH(makeReq('http://localhost:3001', { enabled: true }), {
      params: Promise.resolve({ eventId: VALID_EVENT_ID }),
    });
    assert.equal(res.status, 200);
    assert.ok(forwardedUrl.endsWith(`/events/${VALID_EVENT_ID}/family-scanner`));
    assert.equal(forwardedBody, JSON.stringify({ enabled: true }));
    const data = (await res.json()) as { familyScannerEnabled?: boolean };
    assert.equal(data.familyScannerEnabled, true);
  } finally {
    global.fetch = origFetch;
  }
});
