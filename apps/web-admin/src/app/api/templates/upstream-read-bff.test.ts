/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test, { mock } from 'node:test';
import assert from 'node:assert';
import Module from 'node:module';

const origRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function(id: string) {
  if (id === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) => (name === 'auth_token' ? { value: 'mock-token' } : undefined),
        delete: () => {},
      }),
    };
  }
  return origRequire.apply(this, arguments);
};

const { POST: TicketsPost } = require('./uploads/tickets/route');
const { POST: PackagePost } = require('./package/route');
const { POST: AssetsPost } = require('./[templateId]/assets/route');

const TEMPLATE_ID = '11111111-2222-4333-8444-555555555555';
const ORIGIN = 'http://localhost:3001';

/** Upstream answered 2xx, then the timeout fired while its body was still being read. */
function timedOutWhileReading(): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"mode":'));
    },
    pull(controller) {
      controller.error(new DOMException('The operation timed out.', 'TimeoutError'));
    },
  });
  return new Response(body, { status: 201, headers: { 'content-type': 'application/json' } });
}

function jsonRequest(path: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ files: [] }),
  });
}

function multipartAssetsRequest(): Request {
  const form = new FormData();
  form.append('assets', '[]');
  form.append('asset_0', new File([new Uint8Array(8)], 'a.png', { type: 'image/png' }));
  const encoded = new Response(form);
  return new Request(`${ORIGIN}/api/templates/${TEMPLATE_ID}/assets`, {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': encoded.headers.get('content-type')!,
      'content-length': '512',
    },
    body: encoded.body,
    duplex: 'half',
  } as RequestInit);
}

const assetsContext = { params: Promise.resolve({ templateId: TEMPLATE_ID }) };

const routes: Array<[string, () => Promise<Response>]> = [
  ['tickets', () => TicketsPost(jsonRequest('/api/templates/uploads/tickets'))],
  ['package (JSON)', () => PackagePost(jsonRequest('/api/templates/package'))],
  ['assets (JSON)', () => AssetsPost(jsonRequest(`/api/templates/${TEMPLATE_ID}/assets`), assetsContext)],
  ['assets (multipart)', () => AssetsPost(multipartAssetsRequest(), assetsContext)],
];

test('BFF upstream body reads', async (t) => {
  for (const [name, call] of routes) {
    await t.test(`${name}: a timeout while reading the upstream body is a 504`, async () => {
      mock.method(global, 'fetch', async () => timedOutWhileReading());
      try {
        const res = await call();
        assert.strictEqual(res.status, 504);
        assert.match((await res.json()).message, /timed out/);
      } finally {
        mock.reset();
      }
    });

    await t.test(`${name}: a 2xx upstream body that is not JSON is a 502, not a success`, async () => {
      mock.method(global, 'fetch', async () => new Response('<html>oops</html>', { status: 200 }));
      try {
        const res = await call();
        assert.strictEqual(res.status, 502);
        assert.deepStrictEqual(await res.json(), { message: 'Invalid API response' });
      } finally {
        mock.reset();
      }
    });

    await t.test(`${name}: an upstream 401 clears the auth cookie`, async () => {
      mock.method(global, 'fetch', async () =>
        new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }),
      );
      try {
        const res = await call();
        assert.strictEqual(res.status, 401);
        assert.match(res.headers.get('set-cookie') ?? '', /auth_token=;/);
      } finally {
        mock.reset();
      }
    });
  }
});
