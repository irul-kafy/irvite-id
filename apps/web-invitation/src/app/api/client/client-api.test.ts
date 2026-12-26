import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { DELETE, GET as clientGet, PATCH, POST, PUT } from './[...path]/route';
import { fetchAsClient } from '@/utils/client-session';
import { POST as login } from '../client-auth/login/route';
import { POST as logout } from '../client-auth/logout/route';
import { GET as me } from '../client-auth/me/route';
import { POST as changePassword } from '../client-auth/password/route';
import { POST as resetPassword } from '../client-auth/password-reset/route';

const SITE = 'https://irvite.test';
const realFetch = globalThis.fetch;
let calls: { url: string; init: RequestInit }[] = [];

const apiAnswers = (status: number, body: unknown) => {
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
};

const req = (path: string, { token = 'abc', flag = true, method = 'GET', body, origin }: {
  token?: string | null; flag?: boolean; method?: string; body?: unknown; origin?: string;
} = {}) =>
  new NextRequest(`${SITE}${path}`, {
    method,
    headers: {
      host: 'irvite.test',
      ...(origin ? { origin } : {}),
      cookie: [token && `irvite_client_token=${token}`, flag && 'irvite_client=1'].filter(Boolean).join('; '),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const list = (path: string[], request = req('/api/client/events')) =>
  clientGet(request, { params: Promise.resolve({ path }) });

beforeEach(() => {
  calls = [];
  apiAnswers(200, { ok: 1 });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('/api/client', () => {
  it('passes the session on to the client API', async () => {
    const res = await list(['events']);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: 1 });
    assert.ok(calls[0].url.endsWith('/api/v1/client/events'));
    assert.equal(new Headers(calls[0].init.headers).get('authorization'), 'Bearer abc');
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  });

  it('answers 401 without asking the API when nobody is signed in', async () => {
    assert.equal((await list(['events'], req('/api/client/events', { token: null }))).status, 401);
    assert.equal(calls.length, 0);
  });

  it('cannot be led to another part of the API', async () => {
    for (const path of [['..', 'orders'], ['events', '..', '..', 'users'], ['%2e%2e', 'orders'], ['a/b'], ['a?b'], ['']]) {
      assert.equal((await list(path)).status, 404, path.join('/'));
    }
    assert.equal(calls.length, 0);
  });

  it('signs the browser out when the session has ended', async () => {
    apiAnswers(401, { message: 'x' });
    const res = await list(['events']);
    assert.equal(res.status, 401);
    assert.equal(res.cookies.get('irvite_client_token')?.value, '');
    assert.equal(res.cookies.get('irvite_client')?.value, '');
  });

  it('keeps the browser signed in when the API has a problem', async () => {
    apiAnswers(500, { message: 'x' });
    const broken = await list(['events']);
    assert.equal(broken.status, 500);
    assert.equal(broken.cookies.get('irvite_client_token'), undefined);

    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    const offline = await list(['events']);
    assert.equal(offline.status, 502);
    assert.equal(offline.cookies.get('irvite_client_token'), undefined);
  });

  // Clients who signed in before the marker existed get it on their next visit.
  it('adds the marker for the navigation button when it is missing', async () => {
    const res = await list(['events'], req('/api/client/events', { flag: false }));
    assert.equal(res.cookies.get('irvite_client')?.value, '1');
    assert.equal(res.cookies.get('irvite_client')?.httpOnly, undefined);
  });

  it('forwards binary XLSX downloads untouched with content headers', async () => {
    const xlsxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff]);
    const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    globalThis.fetch = (async () =>
      new Response(xlsxBytes, {
        status: 200,
        headers: {
          'content-type': xlsxType,
          'content-disposition': 'attachment; filename="template_data_tamu.xlsx"',
        },
      })) as typeof fetch;

    const res = await list(
      ['events', 'ev-1', 'guests', 'import', 'template'],
      req('/api/client/events/ev-1/guests/import/template'),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), xlsxType);
    assert.equal(res.headers.get('content-disposition'), 'attachment; filename="template_data_tamu.xlsx"');
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), xlsxBytes);
  });

  it('still clears session cookies on 401 for download endpoints', async () => {
    apiAnswers(401, { message: 'expired' });
    const res = await list(
      ['events', 'ev-1', 'guests', 'export'],
      req('/api/client/events/ev-1/guests/export?format=xlsx'),
    );
    assert.equal(res.status, 401);
    assert.equal(res.cookies.get('irvite_client_token')?.value, '');
    assert.equal(res.cookies.get('irvite_client')?.value, '');
  });
});

describe('fetchAsClient', () => {
  it('uses the session of the visitor and answers 401 without one', async () => {
    const cookies = (value?: string) => ({ get: () => (value ? { value } : undefined) });
    assert.equal((await fetchAsClient(cookies('abc'), 'client/events/ev-1/preview')).status, 200);
    assert.equal(new Headers(calls[0].init.headers).get('authorization'), 'Bearer abc');
    calls = [];
    assert.equal((await fetchAsClient(cookies(), 'client/events/ev-1/preview')).status, 401);
    assert.equal(calls.length, 0);
  });
});

describe('/api/client changes', () => {
  const change = (handler: typeof clientGet, method: string, init: RequestInit = {}, origin = SITE) =>
    handler(
      new NextRequest(`${SITE}/api/client/events/ev-1`, {
        method,
        headers: { host: 'irvite.test', origin, cookie: 'irvite_client_token=abc; irvite_client=1', ...init.headers },
        body: init.body,
      } as ConstructorParameters<typeof NextRequest>[1]),
      { params: Promise.resolve({ path: ['events', 'ev-1'] }) },
    );
  const all = [[POST, 'POST'], [PATCH, 'PATCH'], [PUT, 'PUT'], [DELETE, 'DELETE']] as const;

  it('passes every kind of change on with its body', async () => {
    for (const [handler, method] of all) {
      calls = [];
      const body = JSON.stringify({ slug: 'rina-budi' });
      const res = await change(handler, method, { body, headers: { 'content-type': 'application/json' } });
      assert.equal(res.status, 200, method);
      assert.equal(calls[0].init.method, method);
      assert.equal(await new Response(calls[0].init.body).text(), body);
      assert.equal(new Headers(calls[0].init.headers).get('content-type'), 'application/json');
      assert.equal(new Headers(calls[0].init.headers).get('authorization'), 'Bearer abc');
    }
  });

  it('refuses a change that comes from another website', async () => {
    for (const [handler, method] of all) {
      assert.equal((await change(handler, method, { body: '{}' }, 'https://lain.test')).status, 403, method);
    }
    assert.equal(calls.length, 0);
  });

  it('keeps an uploaded file byte for byte', async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0x00, 0x80, 0xfe]);
    const form = new FormData();
    form.append('slot', 'gallery-1');
    form.append('file', new File([bytes], 'foto.jpg', { type: 'image/jpeg' }));
    const sent = new Request(SITE, { method: 'POST', body: form });
    await change(POST, 'POST', {
      body: await sent.arrayBuffer(),
      headers: { 'content-type': sent.headers.get('content-type') ?? '' },
    });
    const got = await new Response(calls[0].init.body, { headers: calls[0].init.headers }).formData();
    assert.equal(got.get('slot'), 'gallery-1');
    assert.deepEqual(new Uint8Array(await (got.get('file') as File).arrayBuffer()), bytes);
  });

  it('answers a change that has nothing to say', async () => {
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
    const res = await change(PATCH, 'PATCH', { body: '{}' });
    assert.equal(res.status, 204);
    assert.equal(await res.text(), '');
  });

  it('sends no body when there is none', async () => {
    await change(DELETE, 'DELETE');
    assert.equal(calls[0].init.body, undefined);
  });
});

describe('signing in and out', () => {
  const credentials = { phone: '0812', password: 'x' };

  it('keeps the token in an HttpOnly cookie and out of the answer', async () => {
    apiAnswers(201, { accessToken: 'new', client: { id: 'c-1' } });
    const res = await login(req('/api/client-auth/login', { method: 'POST', body: credentials }));
    assert.deepEqual(await res.json(), { client: { id: 'c-1' } });
    const cookie = res.cookies.get('irvite_client_token');
    assert.equal(cookie?.value, 'new');
    assert.equal(cookie?.httpOnly, true);
    assert.equal(cookie?.sameSite, 'lax');
    assert.equal(res.cookies.get('irvite_client')?.value, '1');
  });

  it('sets nothing when the password is wrong', async () => {
    apiAnswers(401, { message: 'salah' });
    const res = await login(req('/api/client-auth/login', { method: 'POST', body: credentials }));
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { message: 'salah' });
    assert.equal(res.cookies.get('irvite_client_token')?.value || '', '');
  });

  it('removes both cookies when signing out', async () => {
    const res = await logout(req('/api/client-auth/logout', { method: 'POST' }));
    assert.equal(res.cookies.get('irvite_client_token')?.value, '');
    assert.equal(res.cookies.get('irvite_client')?.value, '');
  });

  it('refuses a form sent from another website', async () => {
    const other = { method: 'POST', body: credentials, origin: 'https://lain.test' };
    for (const post of [login, logout, changePassword, resetPassword]) {
      assert.equal((await post(req('/api/client-auth/x', other))).status, 403);
    }
    assert.equal(calls.length, 0);
    apiAnswers(201, { accessToken: 'new', client: { id: 'c-1' } });
    const same = req('/api/client-auth/login', { method: 'POST', body: credentials, origin: SITE });
    assert.equal((await login(same)).status, 200);
  });
});

describe('/api/client-auth/me', () => {
  it('says nobody is signed in without or after a session', async () => {
    const none = await me(req('/api/client-auth/me', { token: null }));
    assert.deepEqual(await none.json(), { client: null });
    apiAnswers(401, {});
    const ended = await me(req('/api/client-auth/me'));
    assert.equal(ended.status, 200);
    assert.deepEqual(await ended.json(), { client: null });
    assert.equal(ended.cookies.get('irvite_client_token')?.value, '');
  });

  it('does not call an API problem being signed out', async () => {
    apiAnswers(500, {});
    assert.equal((await me(req('/api/client-auth/me'))).status, 500);
  });
});

describe('passwords', () => {
  it('replaces the cookie after a change and hides the new token', async () => {
    apiAnswers(200, { accessToken: 'newer' });
    const res = await changePassword(
      req('/api/client-auth/password', { method: 'POST', body: { currentPassword: 'a', newPassword: 'b' } }),
    );
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(res.cookies.get('irvite_client_token')?.value, 'newer');
  });

  it('keeps the session when the old password is wrong', async () => {
    apiAnswers(400, { message: 'Kata sandi lama salah.' });
    const res = await changePassword(req('/api/client-auth/password', { method: 'POST', body: {} }));
    assert.equal(res.status, 400);
    assert.equal(res.cookies.get('irvite_client_token'), undefined);
  });

  it('resets without a session, and signs this browser out', async () => {
    const res = await resetPassword(
      req('/api/client-auth/password-reset', { method: 'POST', token: null, body: { token: 't', newPassword: 'b' } }),
    );
    assert.equal(res.status, 200);
    assert.ok(calls[0].url.endsWith('/api/v1/client-auth/password-reset'));
    assert.equal(res.cookies.get('irvite_client_token')?.value, '');
  });
});
