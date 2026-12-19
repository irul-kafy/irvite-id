/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

const originalRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function(id: string) {
  if (id === 'next/headers') {
    return { cookies: async () => ({ get: () => ({ value: 'token' }), delete: () => {} }) };
  }
  return originalRequire.apply(this, arguments);
};

const { POST } = require('./route');

test('template package BFF', async (t) => {
  await t.test('rejects a foreign mutation origin', async () => {
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'multipart/form-data; boundary=x' },
      body: '--x--',
    }));
    assert.equal(response.status, 403);
  });

  await t.test('forwards a valid multipart draft package with bearer auth', async () => {
    let capturedAuthorization = '';
    let receivedForm = false;
    mock.method(global, 'fetch', async (_url: string | URL | Request, init?: RequestInit) => {
      capturedAuthorization = new Headers(init?.headers).get('authorization') || '';
      receivedForm = init?.body instanceof FormData;
      return new Response(JSON.stringify({ id: 'template-1', status: 'HIDDEN' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const form = new FormData();
    form.append('manifest', JSON.stringify({ schemaVersion: 1 }));
    form.append('assets', '[]');
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001' },
      body: form,
    }));
    assert.equal(response.status, 201);
    assert.equal(capturedAuthorization, 'Bearer token');
    assert.equal(receivedForm, true);
    mock.reset();
  });
});

test('template package BFF limits match the API package limits', async (t) => {
  const { PACKAGE_PROXY_LIMITS } = require('../upload-limits');
  await t.test('41 files, 150 MB of assets, manifest room for a 256 KB config', () => {
    assert.equal(PACKAGE_PROXY_LIMITS.files, 41);
    assert.equal(PACKAGE_PROXY_LIMITS.totalAssetBytes, 150 * 1024 * 1024);
    assert.equal(PACKAGE_PROXY_LIMITS.manifestBytes, 288 * 1024);
    assert.ok(PACKAGE_PROXY_LIMITS.requestBytes > 150 * 1024 * 1024 + 288 * 1024);
  });

  await t.test('forwards a package of 13 files (above the old 12-file cap)', async () => {
    let forwardedFiles = 0;
    mock.method(global, 'fetch', async (_url: string | URL | Request, init?: RequestInit) => {
      forwardedFiles = [...(init?.body as FormData).values()].filter((v) => v instanceof File).length;
      return new Response(JSON.stringify({ id: 'template-1' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    });
    const form = new FormData();
    form.append('manifest', JSON.stringify({ schemaVersion: 1 }));
    form.append('assets', '[]');
    for (let i = 0; i < 13; i++) form.append(`asset_${i}`, new Blob(['x'], { type: 'image/png' }), `a${i}.png`);
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001' },
      body: form,
    }));
    assert.equal(response.status, 201);
    assert.equal(forwardedFiles, 13);
    mock.reset();
  });

  await t.test('forwards a full template package of 41 files', async () => {
    let forwardedFiles = 0;
    mock.method(global, 'fetch', async (_url: string | URL | Request, init?: RequestInit) => {
      forwardedFiles = [...(init?.body as FormData).values()].filter((v) => v instanceof File).length;
      return new Response(JSON.stringify({ id: 'template-1' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    });
    const form = new FormData();
    form.append('manifest', JSON.stringify({ schemaVersion: 1 }));
    form.append('assets', '[]');
    for (let i = 0; i < 41; i++) form.append(`asset_${i}`, new Blob(['x'], { type: 'image/png' }), `a${i}.png`);
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001' },
      body: form,
    }));
    assert.equal(response.status, 201);
    assert.equal(forwardedFiles, 41);
    mock.reset();
  });

  await t.test('caps a chunked body (no Content-Length) with its bounded reader', async () => {
    const chunk = new Uint8Array(4 * 1024 * 1024);
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
      },
    }, { highWaterMark: 0 });
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', 'content-type': 'multipart/form-data; boundary=x' },
      body: stream,
      duplex: 'half',
    } as RequestInit));
    assert.equal(response.status, 413);
    assert.ok(pulled * chunk.byteLength <= PACKAGE_PROXY_LIMITS.requestBytes + 2 * chunk.byteLength, 'stopped reading at the cap');
  });

  await t.test('refuses 42 files', async () => {
    const form = new FormData();
    form.append('manifest', JSON.stringify({ schemaVersion: 1 }));
    form.append('assets', '[]');
    for (let i = 0; i < 42; i++) form.append(`asset_${i}`, new Blob(['x'], { type: 'image/png' }), `a${i}.png`);
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001' },
      body: form,
    }));
    assert.equal(response.status, 413);
  });

  await t.test('accepts a manifest above 64 KB (blocks configs reach 256 KB)', async () => {
    mock.method(global, 'fetch', async () =>
      new Response(JSON.stringify({ id: 'template-1' }), { status: 201, headers: { 'Content-Type': 'application/json' } }));
    const form = new FormData();
    form.append('manifest', JSON.stringify({ schemaVersion: 1, pad: 'x'.repeat(100 * 1024) }));
    form.append('assets', '[]');
    const response = await POST(new Request('http://localhost:3001/api/templates/package', {
      method: 'POST',
      headers: { origin: 'http://localhost:3001' },
      body: form,
    }));
    assert.equal(response.status, 201);
    mock.reset();
  });

  await t.test('sends a Content-Length upstream (the API answers 411 without one)', async () => {
    const http = require('node:http');
    const seen: { contentLength?: string; transferEncoding?: string; bytes: number } = { bytes: 0 };
    const server = http.createServer((req: any, res: any) => {
      seen.contentLength = req.headers['content-length'];
      seen.transferEncoding = req.headers['transfer-encoding'];
      req.on('data', (chunk: Buffer) => { seen.bytes += chunk.length; });
      req.on('end', () => {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end('{"id":"t"}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const previous = process.env.INTERNAL_API_URL;
    process.env.INTERNAL_API_URL = `http://127.0.0.1:${server.address().port}`;
    try {
      const form = new FormData();
      form.append('manifest', JSON.stringify({ schemaVersion: 1 }));
      form.append('assets', '[]');
      form.append('asset_0', new Blob([new Uint8Array(64 * 1024)], { type: 'video/mp4' }), 'v.mp4');
      const response = await POST(new Request('http://localhost:3001/api/templates/package', {
        method: 'POST',
        headers: { origin: 'http://localhost:3001' },
        body: form,
      }));
      assert.equal(response.status, 201);
      assert.ok(seen.contentLength, 'content-length header present');
      assert.equal(Number(seen.contentLength), seen.bytes);
      assert.equal(seen.transferEncoding, undefined);
    } finally {
      if (previous === undefined) delete process.env.INTERNAL_API_URL;
      else process.env.INTERNAL_API_URL = previous;
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
