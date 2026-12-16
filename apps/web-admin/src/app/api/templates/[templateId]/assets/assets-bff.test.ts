/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import http from 'node:http';

const originalRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function(id: string) {
  if (id === 'next/headers') {
    return { cookies: async () => ({ get: () => ({ value: 'token' }), delete: () => {} }) };
  }
  return originalRequire.apply(this, arguments);
};

const { POST } = require('./route');
const { ASSET_PROXY_MAX_REQUEST_BYTES } = require('../../upload-limits');

const TEMPLATE_ID = '0b0e8a52-7c1e-4f55-9b0a-6f5f1d1f2a3b';
const context = { params: Promise.resolve({ templateId: TEMPLATE_ID }) };

test('asset upload BFF', async (t) => {
  await t.test('allows 36 MB per request: one 30 MB video + poster + overhead', async () => {
    assert.equal(ASSET_PROXY_MAX_REQUEST_BYTES, 36 * 1024 * 1024);
    const tooBig = await POST(new Request(`http://localhost:3001/api/templates/${TEMPLATE_ID}/assets`, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': String(36 * 1024 * 1024 + 1),
      },
      body: '--x--',
    }), context);
    assert.equal(tooBig.status, 413);
  });

  await t.test('refuses a chunked body (no Content-Length) with 411 before parsing the form', async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new TextEncoder().encode('--x--'));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const response = await POST(new Request(`http://localhost:3001/api/templates/${TEMPLATE_ID}/assets`, {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', 'content-type': 'multipart/form-data; boundary=x' },
      body: stream,
      duplex: 'half',
    } as RequestInit), context);
    assert.equal(response.status, 411);
    assert.match((await response.json()).message, /requires a Content-Length/);
    assert.equal(pulled, 0, 'body was not read');
  });

  await t.test('refuses a non-numeric Content-Length with 411', async () => {
    const response = await POST(new Request(`http://localhost:3001/api/templates/${TEMPLATE_ID}/assets`, {
      method: 'POST',
      headers: { origin: 'http://localhost:3001', 'content-type': 'multipart/form-data; boundary=x', 'content-length': 'abc' },
      body: '--x--',
    }), context);
    assert.equal(response.status, 411);
  });

  await t.test('forwards a video with a Content-Length upstream (the API answers 411 without one)', async () => {
    const seen: { contentLength?: string; transferEncoding?: string; bytes: number; url?: string } = { bytes: 0 };
    const server = http.createServer((req, res) => {
      seen.url = req.url;
      seen.contentLength = req.headers['content-length'];
      seen.transferEncoding = req.headers['transfer-encoding'] as string | undefined;
      req.on('data', (chunk: Buffer) => { seen.bytes += chunk.length; });
      req.on('end', () => {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end('{"assets":[]}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const previous = process.env.INTERNAL_API_URL;
    process.env.INTERNAL_API_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const form = new FormData();
      form.append('asset_0', new Blob([new Uint8Array(256 * 1024)], { type: 'video/mp4' }), 'v.mp4');
      form.append('asset_1', new Blob([new Uint8Array(1024)], { type: 'image/webp' }), 'p.webp');
      form.append('assets', JSON.stringify([
        { fieldName: 'asset_0', slot: 'video', order: 0 },
        { fieldName: 'asset_1', slot: 'videoPoster', order: 0 },
      ]));
      const encoded = new Response(form);
      const body = await encoded.arrayBuffer();
      const response = await POST(new Request(`http://localhost:3001/api/templates/${TEMPLATE_ID}/assets`, {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3001',
          'content-type': encoded.headers.get('content-type')!,
          'content-length': String(body.byteLength),
        },
        body,
      }), context);
      assert.equal(response.status, 201);
      assert.equal(seen.url, `/templates/${TEMPLATE_ID}/assets`);
      assert.ok(seen.contentLength, 'content-length header present');
      assert.equal(Number(seen.contentLength), seen.bytes);
      assert.ok(seen.bytes > 256 * 1024);
      assert.equal(seen.transferEncoding, undefined);
    } finally {
      if (previous === undefined) delete process.env.INTERNAL_API_URL;
      else process.env.INTERNAL_API_URL = previous;
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

test('upload routes answer the proxy preview-unconfigured 503 themselves', async () => {
  const { POST: packagePost } = require('../../package/route');
  const saved = { VERCEL_ENV: process.env.VERCEL_ENV, PREVIEW_API_URL: process.env.PREVIEW_API_URL };
  process.env.VERCEL_ENV = 'preview';
  delete process.env.PREVIEW_API_URL;
  try {
    const init = { method: 'POST', headers: { origin: 'http://localhost:3001', 'content-type': 'multipart/form-data; boundary=x' }, body: '--x--' };
    const asset = await POST(new Request(`http://localhost:3001/api/templates/${TEMPLATE_ID}/assets`, init), context);
    const pkg = await packagePost(new Request('http://localhost:3001/api/templates/package', init));
    for (const res of [asset, pkg]) {
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { message: 'API preview tidak dikonfigurasi', error: 'API preview tidak dikonfigurasi' });
    }
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
