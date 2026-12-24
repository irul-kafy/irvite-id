import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { isTicketingEnabled } from '@/utils/feature-flags';
import { GET, POST } from './route';

const ORIGIN = process.env.WEB_ADMIN_ORIGIN || 'http://localhost:3001';
const original = process.env.NEXT_PUBLIC_ENABLE_TICKETING;

function req(
  path: string,
  { cookie, method = 'GET', origin, body }: { cookie?: string; method?: string; origin?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = `auth_token=${cookie}`;
  if (origin) headers.origin = origin;
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Records every upstream call; /auth/me answers with `session`. */
function upstream(session: number, reply: () => Response = () => new Response('{}', { status: 500 })) {
  const calls: Array<{ url: string; auth: string | null }> = [];
  mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), auth: new Headers(init?.headers).get('authorization') });
    return String(url).endsWith('/auth/me') ? new Response('{}', { status: session }) : reply();
  });
  return calls;
}

afterEach(() => {
  mock.restoreAll();
  if (original === undefined) delete process.env.NEXT_PUBLIC_ENABLE_TICKETING;
  else process.env.NEXT_PUBLIC_ENABLE_TICKETING = original;
});

describe('isTicketingEnabled (web-admin)', () => {
  it('is off in production and on in development by default', () => {
    assert.equal(isTicketingEnabled('', 'production'), false);
    assert.equal(isTicketingEnabled('', 'development'), true);
  });
  it('follows an explicit value', () => {
    assert.equal(isTicketingEnabled('true', 'production'), true);
    assert.equal(isTicketingEnabled('false', 'development'), false);
  });
});

describe('ticketing BFF access', () => {
  it('answers 404 and calls nothing while the module is off', async () => {
    process.env.NEXT_PUBLIC_ENABLE_TICKETING = 'false';
    const calls = upstream(200);
    for (const mode of ['summary', 'events', 'lookup&code=X']) {
      assert.equal((await GET(req(`/api/ticketing?mode=${mode}`, { cookie: 't' }))).status, 404);
    }
    const res = await POST(req('/api/ticketing', { method: 'POST', cookie: 't', origin: ORIGIN, body: { action: 'checkout' } }));
    assert.equal(res.status, 404);
    assert.equal(calls.length, 0);
  });

  it('refuses callers without a session', async () => {
    process.env.NEXT_PUBLIC_ENABLE_TICKETING = 'true';
    const calls = upstream(200);
    assert.equal((await GET(req('/api/ticketing?mode=summary'))).status, 401);
    assert.equal((await POST(req('/api/ticketing', { method: 'POST', origin: ORIGIN, body: { action: 'check-in' } }))).status, 401);
    assert.equal(calls.length, 0);
  });

  it('refuses a forged cookie the API does not accept', async () => {
    process.env.NEXT_PUBLIC_ENABLE_TICKETING = 'true';
    upstream(401);
    const res = await GET(req('/api/ticketing?mode=summary', { cookie: 'forged' }));
    assert.equal(res.status, 401);
    assert.equal('recentOrders' in (await res.json()), false);
  });

  it('refuses writes from a foreign origin', async () => {
    process.env.NEXT_PUBLIC_ENABLE_TICKETING = 'true';
    const calls = upstream(200);
    const res = await POST(
      req('/api/ticketing', { method: 'POST', cookie: 't', origin: 'https://evil.example', body: { action: 'correct-email' } }),
    );
    assert.equal(res.status, 403);
    assert.equal(calls.length, 0);
  });

  it('serves a real session and forwards its token on writes', async () => {
    process.env.NEXT_PUBLIC_ENABLE_TICKETING = 'true';
    const calls = upstream(200, () => Response.json({ ok: true }));
    assert.equal((await GET(req('/api/ticketing?mode=summary', { cookie: 'good' }))).status, 200);
    const res = await POST(
      req('/api/ticketing', { method: 'POST', cookie: 'good', origin: ORIGIN, body: { action: 'check-in', ticketCode: 'A' } }),
    );
    assert.equal(res.status, 200);
    assert.equal(calls.at(-1)?.auth, 'Bearer good');
    assert.match(calls.at(-1)?.url ?? '', /ticketing\/check-in$/);
  });
});
