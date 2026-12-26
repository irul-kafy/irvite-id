import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET as list } from './route';
import { GET as detail, PATCH as update } from './[accountId]/route';
import { POST as createReset } from './[accountId]/password-reset/route';
import { PUT as linkEvent } from './events/[eventId]/route';
import { GET as staleDrafts } from './stale-drafts/route';

const ID = '0c8f3a52-1111-4222-8333-444455556666';
const realFetch = globalThis.fetch;
let calls: { url: string; init: RequestInit }[] = [];

const apiAnswers = (status: number, body: unknown) => {
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
};

const req = (path: string, method = 'GET', { body, token = 'abc', origin = 'http://localhost:3001' }: {
  body?: unknown; token?: string | null; origin?: string;
} = {}) =>
  new NextRequest(`http://localhost:3001/api/client-accounts${path}`, {
    method,
    headers: { origin, 'content-type': 'application/json', ...(token ? { cookie: `auth_token=${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const account = (accountId = ID) => ({ params: Promise.resolve({ accountId }) });
const event = (eventId = ID) => ({ params: Promise.resolve({ eventId }) });

beforeEach(() => {
  calls = [];
  apiAnswers(200, { ok: 1 });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('/api/client-accounts', () => {
  it('passes the search and filter on with the admin session', async () => {
    const res = await list(req('?search=sifa&status=active&page=2'));
    assert.deepEqual(await res.json(), { ok: 1 });
    assert.match(calls[0].url, /\/client-accounts\?search=sifa&status=active&page=2$/);
    assert.equal(new Headers(calls[0].init.headers).get('authorization'), 'Bearer abc');
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  });

  it('sends every change to its own address', async () => {
    await detail(req(`/${ID}`), account());
    await update(req(`/${ID}`, 'PATCH', { body: { isActive: false } }), account());
    await createReset(req(`/${ID}/password-reset`, 'POST'), account());
    await linkEvent(req(`/events/${ID}`, 'PUT', { body: { clientAccountId: null } }), event());
    assert.deepEqual(
      calls.map(({ url, init }) => [init.method, url.slice(url.indexOf('/client-accounts')), init.body]),
      [
        ['GET', `/client-accounts/${ID}`, undefined],
        ['PATCH', `/client-accounts/${ID}`, '{"isActive":false}'],
        ['POST', `/client-accounts/${ID}/password-reset`, undefined],
        ['PUT', `/client-accounts/events/${ID}`, '{"clientAccountId":null}'],
      ],
    );
  });

  it('asks for the old drafts', async () => {
    await staleDrafts(req('/stale-drafts'));
    assert.match(calls[0].url, /\/client-accounts\/stale-drafts$/);
  });

  it('answers 401 without a session', async () => {
    assert.equal((await list(req('', 'GET', { token: null }))).status, 401);
    assert.equal((await createReset(req('', 'POST', { token: null }), account())).status, 401);
    assert.equal(calls.length, 0);
  });

  it('refuses changes sent from another website', async () => {
    const origin = 'https://lain.test';
    assert.equal((await update(req('', 'PATCH', { origin, body: {} }), account())).status, 403);
    assert.equal((await createReset(req('', 'POST', { origin }), account())).status, 403);
    assert.equal((await linkEvent(req('', 'PUT', { origin, body: {} }), event())).status, 403);
    assert.equal(calls.length, 0);
  });

  it('takes only an id in the address', async () => {
    assert.equal((await detail(req('/x'), account('..'))).status, 404);
    assert.equal((await linkEvent(req('/x', 'PUT', { body: {} }), event('../users'))).status, 404);
    assert.equal(calls.length, 0);
  });

  it('signs out on 401, and shows other refusals as they are', async () => {
    apiAnswers(401, {});
    const ended = await list(req(''));
    assert.equal(ended.status, 401);
    assert.match(ended.headers.get('set-cookie') ?? '', /auth_token=;/);
    apiAnswers(400, { message: 'Akun klien ini nonaktif.' });
    const refused = await linkEvent(req('', 'PUT', { body: {} }), event());
    assert.equal(refused.status, 400);
    assert.deepEqual(await refused.json(), { message: 'Akun klien ini nonaktif.' });
  });

  it('answers 502 when the API cannot be reached', async () => {
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    assert.equal((await list(req(''))).status, 502);
  });
});
