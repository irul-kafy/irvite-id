/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

let token: string | undefined;
const originalRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function (id: string) {
  if (id === 'next/headers') return { cookies: async () => ({
    get: () => token ? { value: token } : undefined,
  }) };
  return originalRequire.call(this, id);
};
const { GET } = require('./route');
(Module.prototype as any).require = originalRequire;

test('system checks require a verified super admin and inspect database response body', async (t) => {
  t.after(() => mock.restoreAll());
  token = undefined;
  assert.equal((await GET()).status, 401);
  token = 'test-token';
  const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json({ role: 'STAFF' }));
  assert.equal((await GET()).status, 403);
  assert.equal(fetchMock.mock.callCount(), 1);

  // ADMIN is now forbidden (only SUPER_ADMIN is allowed)
  fetchMock.mock.mockImplementation(async () => Response.json({ role: 'ADMIN' }));
  assert.equal((await GET()).status, 403);

  // SUPER_ADMIN is allowed
  fetchMock.mock.mockImplementation(async (url: string | URL | Request) => {
    const endpoint = String(url);
    if (endpoint.endsWith('/auth/me')) return Response.json({ role: 'SUPER_ADMIN' });
    if (endpoint.endsWith('/health/db')) return Response.json({ status: 'error' });
    return new Response('API is running');
  });
  const response = await GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { checks } = await response.json();
  assert.equal(checks.find((c: { label: string }) => c.label === 'Database').ok, false);
  assert.equal(checks.find((c: { label: string }) => c.label === 'API').ok, true);
  assert.ok(checks.some((c: { label: string }) => c.label.includes('/orders')));
  assert.ok(checks.some((c: { label: string }) => c.label.includes('/preview/template')));
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 401 }));
  assert.equal((await GET()).status, 401);
});

test('system checks surface 410 GONE on preview/template and 500 on orders', async (t) => {
  t.after(() => mock.restoreAll());
  token = 'test-token';
  mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
    const endpoint = String(url);
    if (endpoint.endsWith('/auth/me')) return Response.json({ role: 'SUPER_ADMIN' });
    if (endpoint.endsWith('/health/db')) return Response.json({ status: 'ok' });
    if (endpoint.includes('/api/v1/orders?')) return Response.json({ message: 'DB timeout' }, { status: 500 });
    if (endpoint.endsWith('/preview/template')) return new Response('Gone', { status: 410 });
    return Response.json({ data: [] });
  });
  const response = await GET();
  assert.equal(response.status, 200);
  const { checks } = await response.json();
  const ordersCheck = checks.find((c: { label: string }) => c.label.includes('/orders'));
  const previewCheck = checks.find((c: { label: string }) => c.label.includes('/preview/template'));
  assert.equal(ordersCheck.status, 'fail');
  assert.equal(ordersCheck.httpStatus, 500);
  assert.equal(previewCheck.status, 'fail');
  assert.equal(previewCheck.httpStatus, 410);
});
