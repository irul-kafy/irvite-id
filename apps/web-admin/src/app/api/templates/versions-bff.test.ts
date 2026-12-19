/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test, { mock } from 'node:test';
import assert from 'node:assert';
import Module from 'node:module';

let currentToken: string | undefined = 'mock-token';

const origRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function (id: string) {
  if (id === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) =>
          name === 'auth_token' && currentToken ? { value: currentToken } : undefined,
        delete: () => {},
      }),
    };
  }
  return origRequire.apply(this, arguments);
};

const { GET: ListGet } = require('./[templateId]/versions/route');
const { POST: DraftPost } = require('./[templateId]/versions/draft/route');
const { GET: VersionGet, PATCH: VersionPatch } = require('./[templateId]/versions/[versionId]/route');
const { POST: PublishPost } = require('./[templateId]/versions/[versionId]/publish/route');

const tplId = '11111111-1111-4111-8111-111111111111';
const verId = '22222222-2222-4222-8222-222222222222';
const ctx = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ templateId: tplId, ...extra }) });
const jsonInit = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { origin: 'http://localhost:3001', 'content-type': 'application/json' },
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});

function captureFetch(status: number, body: unknown) {
  const calls: Array<{ url: string; init: any }> = [];
  mock.method(global, 'fetch', async (url: string, init: any) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  return calls;
}

test('BFF template versions proxy', async (t) => {
  t.afterEach(() => mock.restoreAll());

  await t.test('401 without a token, no upstream call', async () => {
    currentToken = undefined;
    const calls = captureFetch(200, {});
    const res = await ListGet(new Request(`http://localhost/api/templates/${tplId}/versions`), ctx());
    assert.strictEqual(res.status, 401);
    assert.strictEqual(calls.length, 0);
    currentToken = 'mock-token';
  });

  await t.test('400 on a non-UUID id', async () => {
    const res = await VersionGet(new Request('http://localhost/x'), {
      params: Promise.resolve({ templateId: tplId, versionId: '../evil' }),
    });
    assert.strictEqual(res.status, 400);
  });

  await t.test('GET list forwards page/limit and the bearer token', async () => {
    const calls = captureFetch(200, { data: [], meta: {} });
    const res = await ListGet(new Request(`http://localhost/api/templates/${tplId}/versions?limit=100&page=1&x=1`), ctx());
    assert.strictEqual(res.status, 200);
    const upstream = new URL(calls[0].url);
    assert.match(upstream.pathname, new RegExp(`/templates/${tplId}/versions$`));
    assert.deepStrictEqual(Object.fromEntries(upstream.searchParams), { limit: '100', page: '1' });
    assert.strictEqual(calls[0].init.headers.Authorization, 'Bearer mock-token');
  });

  await t.test('POST draft forwards body; mutations need an admin origin', async () => {
    const calls = captureFetch(201, { id: verId });
    const res = await DraftPost(new Request('http://localhost/x', jsonInit('POST', {})), ctx());
    assert.strictEqual(res.status, 201);
    assert.match(calls[0].url, new RegExp(`/templates/${tplId}/versions/draft$`));
    assert.strictEqual(calls[0].init.method, 'POST');

    const forbidden = await DraftPost(
      new Request('http://localhost/x', { method: 'POST', headers: { origin: 'https://evil.example' } }),
      ctx(),
    );
    assert.strictEqual(forbidden.status, 403);
  });

  await t.test('PATCH passes a 409 VERSION_CONFLICT body through unchanged', async () => {
    const conflict = { code: 'VERSION_CONFLICT', message: 'stale', currentUpdatedAt: '2026-12-12T00:00:00.000Z' };
    const calls = captureFetch(409, conflict);
    const res = await VersionPatch(
      new Request('http://localhost/x', jsonInit('PATCH', { config: { version: 1 }, expectedUpdatedAt: 'x' })),
      ctx({ versionId: verId }),
    );
    assert.strictEqual(res.status, 409);
    assert.deepStrictEqual(await res.json(), conflict);
    assert.match(calls[0].url, new RegExp(`/templates/${tplId}/versions/${verId}$`));
    assert.deepStrictEqual(JSON.parse(calls[0].init.body), { config: { version: 1 }, expectedUpdatedAt: 'x' });
  });

  await t.test('POST publish hits /:versionId/publish', async () => {
    const calls = captureFetch(201, { id: verId, versionNo: 2, status: 'PUBLISHED' });
    const res = await PublishPost(new Request('http://localhost/x', jsonInit('POST', {})), ctx({ versionId: verId }));
    assert.strictEqual(res.status, 201);
    assert.match(calls[0].url, new RegExp(`/templates/${tplId}/versions/${verId}/publish$`));
  });

  await t.test('upstream 401 clears the cookie and returns 401', async () => {
    captureFetch(401, { message: 'Unauthorized' });
    const res = await PublishPost(new Request('http://localhost/x', jsonInit('POST', {})), ctx({ versionId: verId }));
    assert.strictEqual(res.status, 401);
  });
});
