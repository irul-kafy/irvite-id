/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

let token: string | undefined = 'token';
const originalRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function (id: string) {
  if (id === 'next/headers') {
    return { cookies: async () => ({ get: () => (token ? { value: token } : undefined), delete: () => {} }) };
  }
  return originalRequire.apply(this, arguments);
};

const design = require('./route');
const versions = require('./versions/route');
const draft = require('./draft/route');
const publish = require('./draft/publish/route');
const tickets = require('./uploads/tickets/route');
const assets = require('./assets/route');
const assetFile = require('./assets/[assetId]/file/route');

const EVENT = '0b0e8a52-7c1e-4f55-9b0a-6f5f1d1f2a3b';
const ASSET = '1b0e8a52-7c1e-4f55-9b0a-6f5f1d1f2a3b';
const ORIGIN = 'http://localhost:3001';
const BASE = `${ORIGIN}/api/events/${EVENT}/design`;
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve({ eventId: EVENT, ...params }) });
const json = (body: unknown, origin = ORIGIN, method = 'POST') =>
  new Request(BASE, {
    method,
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

interface Call { url: string; init: RequestInit }

async function withApi(answer: () => Response, run: (calls: Call[]) => Promise<void>) {
  const calls: Call[] = [];
  const realFetch = globalThis.fetch;
  const previous = process.env.INTERNAL_API_URL;
  process.env.INTERNAL_API_URL = 'http://api.test';
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return answer();
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = realFetch;
    if (previous === undefined) delete process.env.INTERNAL_API_URL;
    else process.env.INTERNAL_API_URL = previous;
  }
}

const writes: Array<[string, () => Promise<Response>]> = [
  ['draft', () => draft.POST(json({ from: 'current' }, 'https://evil.example'), ctx())],
  ['save', () => draft.PATCH(json({}, 'https://evil.example', 'PATCH'), ctx())],
  ['publish', () => publish.POST(json({}, 'https://evil.example'), ctx())],
  ['tickets', () => tickets.POST(json({ files: [] }, 'https://evil.example'), ctx())],
  ['assets', () => assets.POST(json({ assets: '[]' }, 'https://evil.example'), ctx())],
];

test('event design proxy', async (t) => {
  await t.test('refuses writes from another site', async () => {
    await withApi(() => Response.json({}), async (calls) => {
      for (const [name, run] of writes) assert.equal((await run()).status, 403, name);
      assert.equal(calls.length, 0);
    });
  });

  await t.test('asks for a login', async () => {
    token = undefined;
    try {
      await withApi(() => Response.json({}), async (calls) => {
        const answers: Response[] = [
          await design.GET(new Request(BASE), ctx()),
          await versions.GET(new Request(BASE), ctx()),
          await draft.POST(json({}), ctx()),
          await tickets.POST(json({}), ctx()),
          await assets.POST(json({}), ctx()),
          await assetFile.GET(new Request(BASE), ctx({ assetId: ASSET })),
        ];
        assert.deepEqual(answers.map((a) => a.status), [401, 401, 401, 401, 401, 401]);
        assert.equal(calls.length, 0);
      });
    } finally {
      token = 'token';
    }
  });

  await t.test('refuses ids that are not UUIDs', async () => {
    const bad = { params: Promise.resolve({ eventId: '../users', assetId: ASSET }) };
    await withApi(() => Response.json({}), async (calls) => {
      const answers: Response[] = [
        await design.GET(new Request(BASE), bad),
        await draft.POST(json({}), bad),
        await tickets.POST(json({}), bad),
        await assets.POST(json({}), bad),
        await assetFile.GET(new Request(BASE), bad),
        await assetFile.GET(new Request(BASE), ctx({ assetId: '../x' })),
      ];
      assert.deepEqual(answers.map((a) => a.status), [400, 400, 400, 400, 400, 400]);
      assert.equal(calls.length, 0);
    });
  });

  await t.test('sends every route to its API address with the token', async () => {
    await withApi(() => Response.json({ ok: true }), async (calls) => {
      await design.GET(new Request(BASE), ctx());
      await versions.GET(new Request(BASE), ctx());
      await draft.POST(json({ from: 'current' }), ctx());
      await draft.PATCH(json({ config: {} }, ORIGIN, 'PATCH'), ctx());
      await publish.POST(json({ expectedUpdatedAt: 'x' }), ctx());
      await tickets.POST(json({ files: [] }), ctx());
      await assets.POST(json({ assets: '[]' }), ctx());
      const root = `/events/${EVENT}/design`;
      assert.deepEqual(
        calls.map(({ url, init }) => `${init.method ?? 'GET'} ${new URL(url).pathname}`),
        [
          `GET ${root}`,
          `GET ${root}/versions`,
          `POST ${root}/draft`,
          `PATCH ${root}/draft`,
          `POST ${root}/draft/publish`,
          `POST ${root}/uploads/tickets`,
          `POST ${root}/assets`,
        ],
      );
      for (const { init } of calls) {
        assert.equal(new Headers(init.headers).get('authorization'), 'Bearer token');
      }
      assert.equal(calls[2].init.body, '{"from":"current"}');
    });
  });

  await t.test('passes a conflict through unchanged', async () => {
    const body = { code: 'VERSION_CONFLICT', message: 'x', currentUpdatedAt: '2026-12-25T00:00:00.000Z' };
    await withApi(() => Response.json(body, { status: 409 }), async () => {
      const answer: Response = await draft.PATCH(json({}, ORIGIN, 'PATCH'), ctx());
      assert.equal(answer.status, 409);
      assert.deepEqual(await answer.json(), body);
    });
  });

  await t.test('files: forwards token and Range, relays 206 and the store redirect', async () => {
    const request = new Request(BASE, { headers: { range: 'bytes=0-9' } });
    await withApi(
      () => new Response('0123456789', {
        status: 206,
        headers: { 'content-type': 'image/png', 'content-range': 'bytes 0-9/100' },
      }),
      async (calls) => {
        const answer: Response = await assetFile.GET(request, ctx({ assetId: ASSET }));
        assert.equal(answer.status, 206);
        assert.equal(answer.headers.get('content-range'), 'bytes 0-9/100');
        assert.match(answer.headers.get('cache-control') ?? '', /^private/);
        const headers = new Headers(calls[0].init.headers);
        assert.equal(headers.get('range'), 'bytes=0-9');
        assert.equal(headers.get('authorization'), 'Bearer token');
        assert.equal(new URL(calls[0].url).pathname, `/events/${EVENT}/design/assets/${ASSET}/file`);
      },
    );
    await withApi(
      () => new Response(null, { status: 302, headers: { location: 'https://store.example/a.png' } }),
      async () => {
        const answer: Response = await assetFile.GET(request, ctx({ assetId: ASSET }));
        assert.equal(answer.status, 302);
        assert.equal(answer.headers.get('location'), 'https://store.example/a.png');
        assert.match(answer.headers.get('cache-control') ?? '', /^private/);
      },
    );
  });

  await t.test('uploads: refuses more than 36 MB', async () => {
    const answer: Response = await assets.POST(new Request(BASE, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': String(36 * 1024 * 1024 + 1),
      },
      body: '--x--',
    }), ctx());
    assert.equal(answer.status, 413);
  });
});
