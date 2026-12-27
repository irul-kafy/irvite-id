import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_DESIGN_LOCK_MESSAGES,
  openClientDesign,
  type ClientEventDesignView,
} from './open-client-design';

const sampleConfig = {
  version: 1,
  theme: {
    primaryColor: '#19382c',
    secondaryColor: '#c5a365',
    backgroundColor: '#f6f4ef',
    textColor: '#181e1b',
  },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
  sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
};

function designView(overrides: Partial<ClientEventDesignView> = {}): ClientEventDesignView {
  return {
    eventStatus: 'DRAFT',
    lock: null,
    origin: { kind: 'blank', templateId: null, templateName: null },
    published: null,
    draft: null,
    originDesign: null,
    legacy: null,
    ...overrides,
  };
}

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('openClientDesign', () => {
  it('returns unauthorized on 401', async () => {
    const out = await openClientDesign('ev-1', async () => jsonRes({ message: 'x' }, 401));
    assert.deepEqual(out, { status: 'unauthorized' });
  });

  it('refuses 403 and 404 responses', async () => {
    for (const status of [403, 404]) {
      const out = await openClientDesign('ev-1', async () => jsonRes({ message: 'x' }, status));
      assert.equal(out.status, 'refused');
    }
  });

  it('maps each lock reason to its Indonesian message', async () => {
    for (const lock of ['CODED_TEMPLATE', 'ARCHIVED', 'EXPIRED'] as const) {
      const out = await openClientDesign('ev-1', async () => jsonRes(designView({ lock })));
      assert.deepEqual(out, {
        status: 'refused',
        message: CLIENT_DESIGN_LOCK_MESSAGES[lock],
      });
    }
  });

  it('returns initialData directly when a draft exists without calling POST /draft', async () => {
    const calls: string[] = [];
    const out = await openClientDesign('ev-1', async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return jsonRes(
        designView({
          draft: {
            id: 'v-1',
            versionNo: 1,
            config: sampleConfig as never,
            assets: [],
            updatedAt: '2026-12-27T00:00:00.000Z',
            changed: false,
            source: { kind: 'blank', templateId: null, templateName: null },
          },
        }),
      );
    });
    assert.equal(out.status, 'ok');
    assert.equal(calls.length, 1);
    assert.equal(calls[0], 'GET /api/client/events/ev-1/design');
  });

  it('creates an initial current draft when only legacy data exists and reloads', async () => {
    const calls: { method: string; url: string; body?: string }[] = [];
    let getCount = 0;
    const out = await openClientDesign('ev-1', async (url, init) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body ? String(init.body) : undefined });
      if (method === 'POST') return jsonRes({ id: 'v-new' }, 201);
      getCount += 1;
      if (getCount === 1) {
        return jsonRes(designView({ legacy: { config: sampleConfig as never, assets: [] } }));
      }
      return jsonRes(
        designView({
          draft: {
            id: 'v-new',
            versionNo: 1,
            config: sampleConfig as never,
            assets: [],
            updatedAt: '2026-12-27T00:00:00.000Z',
            changed: false,
            source: { kind: 'template', templateId: 't-1', templateName: 'Template' },
          },
        }),
      );
    });
    assert.equal(out.status, 'ok');
    assert.deepEqual(
      calls.map((c) => `${c.method} ${c.url}`),
      [
        'GET /api/client/events/ev-1/design',
        'POST /api/client/events/ev-1/design/draft',
        'GET /api/client/events/ev-1/design',
      ],
    );
    assert.deepEqual(JSON.parse(calls[1].body ?? '{}'), { from: 'current' });
  });
});
