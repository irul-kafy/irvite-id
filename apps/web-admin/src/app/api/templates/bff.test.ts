/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test, { mock } from 'node:test';
import assert from 'node:assert';
import Module from 'node:module';

const origRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function(id: string) {
  if (id === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) => name === 'auth_token' ? { value: 'mock-token' } : undefined,
        delete: () => {}
      })
    };
  }
  return origRequire.apply(this, arguments);
};

const { GET: TemplatesGet, POST: TemplatesPost } = require('./route');
const { GET: TemplateDetailGet, PATCH: TemplateDetailPatch } = require('./[templateId]/route');
const { POST: TicketsPost } = require('./uploads/tickets/route');
const { POST: PackagePost } = require('./package/route');
const { POST: AssetsPost } = require('./[templateId]/assets/route');
const { GET: AssetGet } = require('../template-assets/[assetId]/route');

test('BFF Templates Collection & Detail Endpoints', async (t) => {
  await t.test('GET /api/templates returns 401 if unauthenticated', async () => {
    (Module.prototype as any).require = function(id: string) {
      if (id === 'next/headers') {
        return { cookies: async () => ({ get: () => undefined, delete: () => {} }) };
      }
      return origRequire.apply(this, arguments);
    };

    delete require.cache[require.resolve('./route')];
    const { GET: UnauthGet } = require('./route');

    const req = new Request('http://localhost/api/templates', { method: 'GET' });
    const res = await UnauthGet(req);
    assert.strictEqual(res.status, 401);

    (Module.prototype as any).require = origRequire;
    delete require.cache[require.resolve('./route')];
  });

  await t.test('GET /api/templates forwards pagination query string to upstream', async () => {
    let capturedUrl = '';
    mock.method(global, 'fetch', async (url: string) => {
      capturedUrl = url;
      return new Response(JSON.stringify({ data: [], meta: { total: 0 } }), { status: 200 });
    });

    const req = new Request('http://localhost/api/templates?page=2&limit=50', { method: 'GET' });
    const res = await TemplatesGet(req);
    assert.strictEqual(res.status, 200);
    assert.ok(capturedUrl.includes('/templates?page=2&limit=50'));
    mock.reset();
  });

  await t.test('GET /api/templates forwards upstream 403', async () => {
    mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));

    const req = new Request('http://localhost/api/templates', { method: 'GET' });
    const res = await TemplatesGet(req);
    assert.strictEqual(res.status, 403);
    mock.reset();
  });

  await t.test('POST /api/templates returns 415 on invalid Content-Type', async () => {
    const req = new Request('http://localhost/api/templates', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'text/plain',
      },
      body: 'plain text',
    });
    const res = await TemplatesPost(req);
    assert.strictEqual(res.status, 415);
  });

  await t.test('POST /api/templates forwards 400 Bad Request on invalid payload', async () => {
    mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'Invalid config' }), { status: 400 }));

    const req = new Request('http://localhost/api/templates', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: '' }),
    });
    const res = await TemplatesPost(req);
    assert.strictEqual(res.status, 400);
    const data = await res.json();
    assert.strictEqual(data.message, 'Invalid config');
    mock.reset();
  });

  await t.test('POST /api/templates forwards 403 Forbidden for non-superadmin', async () => {
    mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'Forbidden resource' }), { status: 403 }));

    const req = new Request('http://localhost/api/templates', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Test' }),
    });
    const res = await TemplatesPost(req);
    assert.strictEqual(res.status, 403);
    mock.reset();
  });

  await t.test('POST /api/templates returns 201 on success', async () => {
    const created = { id: 'tpl-1', name: 'Created', themeCode: 'GENERIC' };
    mock.method(global, 'fetch', async () => new Response(JSON.stringify(created), { status: 201 }));

    const req = new Request('http://localhost/api/templates', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Created', themeCode: 'GENERIC' }),
    });
    const res = await TemplatesPost(req);
    assert.strictEqual(res.status, 201);
    const data = await res.json();
    assert.deepStrictEqual(data, created);
    mock.reset();
  });

  await t.test('GET /api/templates/[templateId] forwards 404 Not Found', async () => {
    mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 }));

    const req = new Request('http://localhost/api/templates/non-existent', { method: 'GET' });
    const res = await TemplateDetailGet(req, { params: Promise.resolve({ templateId: 'non-existent' }) });
    assert.strictEqual(res.status, 404);
    mock.reset();
  });

  await t.test('GET /api/templates/[templateId] returns 200 on success', async () => {
    const tpl = { id: 'tpl-1', name: 'Template 1' };
    mock.method(global, 'fetch', async () => new Response(JSON.stringify(tpl), { status: 200 }));

    const req = new Request('http://localhost/api/templates/tpl-1', { method: 'GET' });
    const res = await TemplateDetailGet(req, { params: Promise.resolve({ templateId: 'tpl-1' }) });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.deepStrictEqual(data, tpl);
    mock.reset();
  });

  await t.test('PATCH /api/templates/[templateId] forwards 403 Forbidden', async () => {
    mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));

    const req = new Request('http://localhost/api/templates/tpl-1', {
      method: 'PATCH',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Updated' }),
    });
    const res = await TemplateDetailPatch(req, { params: Promise.resolve({ templateId: 'tpl-1' }) });
    assert.strictEqual(res.status, 403);
    mock.reset();
  });

  await t.test('PATCH /api/templates/[templateId] returns 200 on success', async () => {
    const updated = { id: 'tpl-1', name: 'Updated Name' };
    mock.method(global, 'fetch', async () => new Response(JSON.stringify(updated), { status: 200 }));

    const req = new Request('http://localhost/api/templates/tpl-1', {
      method: 'PATCH',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Updated Name' }),
    });
    const res = await TemplateDetailPatch(req, { params: Promise.resolve({ templateId: 'tpl-1' }) });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.deepStrictEqual(data, updated);
    mock.reset();
  });

  await t.test('POST /api/templates/uploads/tickets forwards JSON with Bearer token', async () => {
    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody = '';
    mock.method(global, 'fetch', async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get('authorization') || '';
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ mode: 'blob', files: [] }), { status: 201 });
    });

    const payload = JSON.stringify({ files: [] });
    const req = new Request('http://localhost:3001/api/templates/uploads/tickets', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: payload,
    });
    const res = await TicketsPost(req);
    assert.strictEqual(res.status, 201);
    assert.ok(capturedUrl.endsWith('/templates/uploads/tickets'));
    assert.strictEqual(capturedAuth, 'Bearer mock-token');
    assert.strictEqual(capturedBody, payload);
    assert.deepStrictEqual(await res.json(), { mode: 'blob', files: [] });
    mock.reset();
  });

  await t.test('POST /api/templates/package forwards application/json body verbatim without formData parsing', async () => {
    let capturedBody = '';
    let capturedContentType = '';
    mock.method(global, 'fetch', async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      capturedContentType = headers.get('content-type') || '';
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ id: 'tpl-staged-1' }), { status: 201 });
    });

    const body = JSON.stringify({ manifest: '{"name":"Demo"}', assets: '[]' });
    const req = new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body,
    });
    const res = await PackagePost(req);
    assert.strictEqual(res.status, 201);
    assert.strictEqual(capturedContentType, 'application/json');
    assert.strictEqual(capturedBody, body);
    mock.reset();
  });

  await t.test('POST /api/templates/package and /[templateId]/assets reject JSON larger than 512 KB with 413', async () => {
    const oversized = JSON.stringify({ manifest: 'x'.repeat(513 * 1024), assets: '[]' });

    const pkgReq = new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: oversized,
    });
    const pkgRes = await PackagePost(pkgReq);
    assert.strictEqual(pkgRes.status, 413);

    const assetsReq = new Request(
      'http://localhost:3001/api/templates/11111111-2222-4333-8444-555555555555/assets',
      {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3001',
          'content-type': 'application/json',
        },
        body: oversized,
      },
    );
    const assetsRes = await AssetsPost(assetsReq, {
      params: Promise.resolve({ templateId: '11111111-2222-4333-8444-555555555555' }),
    });
    assert.strictEqual(assetsRes.status, 413);
  });

  await t.test('GET /api/template-assets/[assetId] forwards 302 redirect Location with redirect: manual without reading body', async () => {
    const blobUrl = 'https://store.public.blob.vercel-storage.com/media/11111111-2222-4333-8444-555555555555.mp4';
    let capturedRedirect: RequestRedirect | undefined;
    mock.method(global, 'fetch', async (_url: string, init?: RequestInit) => {
      capturedRedirect = init?.redirect;
      return new Response(null, {
        status: 302,
        headers: {
          location: blobUrl,
          'cache-control': 'public, max-age=86400',
        },
      });
    });

    const req = new Request(
      'http://localhost:3001/api/template-assets/11111111-2222-4333-8444-555555555555',
      { method: 'GET' },
    );
    const res = await AssetGet(req, {
      params: Promise.resolve({ assetId: '11111111-2222-4333-8444-555555555555' }),
    });
    assert.strictEqual(capturedRedirect, 'manual');
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), blobUrl);
    mock.reset();
  });
});
