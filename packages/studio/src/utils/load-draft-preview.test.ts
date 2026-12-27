import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isTemplateId, loadDraftPreview } from './load-draft-preview';
import { createBlankStudioConfig } from './studio-initial';

const ID = '1c30a007-ad23-5bf8-9b3b-658b5f0bff85';

type Reply = { status?: number; json?: unknown; blob?: Blob };

function fakeFetch(routes: Record<string, Reply>) {
  const calls: string[] = [];
  const fetchFn = async (url: string) => {
    calls.push(url);
    const reply = routes[url];
    if (!reply) return new Response('{}', { status: 404 });
    if (reply.blob) return new Response(reply.blob, { status: reply.status ?? 200, headers: { 'content-type': reply.blob.type } });
    return new Response(JSON.stringify(reply.json ?? {}), { status: reply.status ?? 200 });
  };
  return { fetchFn, calls };
}

const config = (color: string) => {
  const base = createBlankStudioConfig();
  return { ...base, theme: { ...base.theme, primaryColor: color } };
};

describe('isTemplateId', () => {
  it('tells a stored template from a catalog slug', () => {
    assert.equal(isTemplateId(ID), true);
    assert.equal(isTemplateId('aetheria'), false);
    assert.equal(isTemplateId(''), false);
    assert.equal(isTemplateId(`${ID}/../x`), false);
  });
});

describe('loadDraftPreview', () => {
  const template = {
    name: 'Uji Musik',
    config: config('#111111'),
    assets: [{ id: 'a1', slot: 'music', order: 0, mimeType: 'audio/mpeg' }],
  };

  it('uses the latest draft and the stored assets', async () => {
    const { fetchFn } = fakeFetch({
      [`/api/templates/${ID}`]: { json: template },
      [`/api/templates/${ID}/versions?limit=100`]: {
        json: { data: [{ id: 'v2', versionNo: 2, status: 'DRAFT', updatedAt: '2026-12-24T00:00:00Z' }] },
      },
      [`/api/templates/${ID}/versions/v2`]: { json: { config: config('#222222') } },
      ['/api/template-assets/a1']: { blob: new Blob(['ID3'], { type: 'audio/mpeg' }) },
    });
    const res = await loadDraftPreview(ID, fetchFn);
    assert.equal(res.status, 'ok');
    if (res.status !== 'ok') return;
    assert.equal(res.name, 'Uji Musik');
    assert.equal(res.snapshot.config.theme.primaryColor, '#222222');
    assert.deepEqual(res.assets.map((a) => [a.slot, a.order, a.blob.type]), [['music', 0, 'audio/mpeg']]);
    assert.equal(res.failedAssets, 0);
  });

  it('falls back to the template config without a draft, and counts assets that fail', async () => {
    const { fetchFn } = fakeFetch({
      [`/api/templates/${ID}`]: { json: template },
      [`/api/templates/${ID}/versions?limit=100`]: { json: { data: [] } },
    });
    const res = await loadDraftPreview(ID, fetchFn);
    assert.equal(res.status, 'ok');
    if (res.status !== 'ok') return;
    assert.equal(res.snapshot.config.theme.primaryColor, '#111111');
    assert.equal(res.assets.length, 0);
    assert.equal(res.failedAssets, 1);
  });

  it('reports a missing template and an ended session', async () => {
    assert.equal((await loadDraftPreview(ID, fakeFetch({}).fetchFn)).status, 'notFound');
    const gone = fakeFetch({ [`/api/templates/${ID}`]: { status: 401 } });
    assert.equal((await loadDraftPreview(ID, gone.fetchFn)).status, 'unauthorized');
  });

  it('fails loudly when the versions or the draft cannot be read', async () => {
    const noVersions = fakeFetch({
      [`/api/templates/${ID}`]: { json: template },
      [`/api/templates/${ID}/versions?limit=100`]: { status: 500 },
    });
    await assert.rejects(loadDraftPreview(ID, noVersions.fetchFn), /500/);
    const noDraft = fakeFetch({
      [`/api/templates/${ID}`]: { json: template },
      [`/api/templates/${ID}/versions?limit=100`]: {
        json: { data: [{ id: 'v1', versionNo: 1, status: 'DRAFT', updatedAt: '2026-12-24T00:00:00Z' }] },
      },
      [`/api/templates/${ID}/versions/v1`]: { status: 500 },
    });
    await assert.rejects(loadDraftPreview(ID, noDraft.fetchFn), /500/);
  });
});
