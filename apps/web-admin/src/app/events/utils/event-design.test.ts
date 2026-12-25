import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LocalAssetBlob } from '../../templates/components/studio/use-studio-assets';
import type { AutosaveApi } from '../../templates/utils/autosave';
import type { TemplateConfigV1 } from '../../templates/utils/template-studio-model';
import { VERSION_CONFLICT_MESSAGE } from '../../templates/utils/studio-versions';
import { createPresetConfig, getPresetIds } from '../../templates/utils/template-studio-model';
import { loadLiveDesign } from './load-live-design';
import {
  assetListChanged,
  currentAssetList,
  designErrorMessage,
  designSummary,
  designVersionLabel,
  draftAssetList,
  planDesignSave,
  publishedMessage,
  restoreDesignVersion,
  runDesignSave,
  STUDIO_OFF_MESSAGE,
  type EventDesignView,
} from './event-design';

const blob = new Blob(['x']);
const local = (slot: LocalAssetBlob['slot'], order: number, extra: Partial<LocalAssetBlob> = {}): LocalAssetBlob => ({
  slot,
  order,
  blob,
  dirty: false,
  ...extra,
});
const ref = (slot: string, order: number, assetId: string) => ({ slot, order, assetId });
const config = { layoutMode: 'blocks' } as unknown as TemplateConfigV1;

test('a save uploads first, so the asset list already has the ids', () => {
  assert.deepEqual(planDesignSave({ hasDraft: false, hasDirtyAssets: true, publish: true }), [
    'uploadAssets',
    'createDraft',
    'saveDraft',
    'publish',
  ]);
  assert.deepEqual(planDesignSave({ hasDraft: true, hasDirtyAssets: false, publish: false }), ['saveDraft']);
  assert.deepEqual(planDesignSave({ hasDraft: true, hasDirtyAssets: false, publish: true }), ['saveDraft', 'publish']);
});

test('the asset list names stored files only, never the catalog thumbnail', () => {
  assert.deepEqual(
    draftAssetList([
      local('music', 0, { id: 'm' }),
      local('image', 1, { id: 'b' }),
      local('image', 0, { id: 'a' }),
      local('thumbnail', 0, { id: 't' }),
      local('image', 2, { dirty: true }),
    ]),
    [ref('image', 0, 'a'), ref('image', 1, 'b'), ref('music', 0, 'm')],
  );
});

test('a file that did not load stays in the design', () => {
  const saved = [ref('image', 0, 'a'), ref('video', 0, 'v'), ref('music', 0, 'm')];
  const list = currentAssetList(saved, [local('image', 0, { id: 'a' })], new Set());
  assert.deepEqual(list, [ref('image', 0, 'a'), ref('music', 0, 'm'), ref('video', 0, 'v')]);
  assert.equal(assetListChanged(saved, list), false);
});

test('a new song or a removed video alone is a change', () => {
  const saved = [ref('music', 0, 'm'), ref('video', 0, 'v')];
  const newSong = currentAssetList(saved, [local('music', 0, { id: 'm2' })], new Set());
  assert.deepEqual(newSong, [ref('music', 0, 'm2'), ref('video', 0, 'v')]);
  assert.equal(assetListChanged(saved, newSong), true);
  const removed = currentAssetList(saved, [local('music', 0, { id: 'm' })], new Set(['video:0']));
  assert.deepEqual(removed, [ref('music', 0, 'm')]);
  assert.equal(assetListChanged(saved, removed), true);
  assert.equal(assetListChanged(saved, [...saved].reverse()), false);
});

test('a file waiting for its upload hides the stored one at the same place', () => {
  const saved = [ref('music', 0, 'm')];
  assert.deepEqual(currentAssetList(saved, [local('music', 0, { dirty: true })], new Set()), []);
});

test('what the user reads after publishing depends on the event', () => {
  assert.equal(
    publishedMessage(3, 'PUBLISHED'),
    'Desain ditayangkan (versi 3). Tamu melihatnya saat membuka undangan.',
  );
  assert.equal(publishedMessage(3, 'DRAFT'), 'Desain siap. Tamu baru bisa membukanya setelah acara dipublikasikan.');
});

test('the version label tells a draft from the live design', () => {
  const published = { id: 'p', versionNo: 2 };
  assert.equal(
    designVersionLabel({ draft: { id: 'd', versionNo: 3, updatedAt: '' }, published }),
    'Draf versi 3',
  );
  assert.equal(designVersionLabel({ draft: null, published }), 'Sesuai versi tayang 2');
});

test('messages of the design API are shown, unknown English ones are not', (t) => {
  t.mock.method(console, 'error', () => {});
  const missing = 'Desain memakai foto, tapi berkasnya tidak ada. Unggah berkasnya atau hapus elemennya dulu.';
  assert.equal(designErrorMessage(missing, 'Gagal.'), missing);
  assert.equal(designErrorMessage('assets must be an array', 'Gagal.'), 'Gagal.');
  assert.equal(designErrorMessage(undefined, 'Gagal.'), 'Gagal.');
});

function fakeApi(answers: Array<{ status?: number; data?: Record<string, unknown> }>) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const api: AutosaveApi = async (url, method, body) => {
    calls.push({ url, method, body });
    const { status = 200, data = {} } = answers[calls.length - 1] ?? {};
    return { ok: status < 400, status, data };
  };
  return { api, calls };
}

test('a full save creates the draft, stores config with the uploaded ids, then publishes', async () => {
  const { api, calls } = fakeApi([
    { data: { id: 'd1', versionNo: 2, updatedAt: 't1' } },
    { data: { id: 'd1', versionNo: 2, updatedAt: 't2' } },
    { data: { id: 'd1', versionNo: 2, updatedAt: 't3', eventStatus: 'PUBLISHED' } },
  ]);
  const drafts: unknown[] = [];
  const saved: unknown[] = [];
  const result = await runDesignSave({
    eventId: 'ev 1',
    steps: ['uploadAssets', 'createDraft', 'saveDraft', 'publish'],
    config,
    assets: [],
    draft: null,
    api,
    uploadAssets: async () => [ref('music', 0, 'm2')],
    onDraft: (draft) => drafts.push(draft),
    onSaved: (assets) => saved.push(assets),
  });
  assert.deepEqual(result, { ok: true, published: { id: 'd1', versionNo: 2, eventStatus: 'PUBLISHED' } });
  assert.deepEqual(calls, [
    { url: '/api/events/ev%201/design/draft', method: 'POST', body: { from: 'current' } },
    {
      url: '/api/events/ev%201/design/draft',
      method: 'PATCH',
      body: { config, assets: [ref('music', 0, 'm2')], expectedUpdatedAt: 't1' },
    },
    { url: '/api/events/ev%201/design/draft/publish', method: 'POST', body: { expectedUpdatedAt: 't2' } },
  ]);
  assert.deepEqual(drafts, [
    { id: 'd1', versionNo: 2, updatedAt: 't1' },
    { id: 'd1', versionNo: 2, updatedAt: 't2' },
    null,
  ]);
  assert.deepEqual(saved, [[ref('music', 0, 'm2')]]);
});

test('a new draft names the live version this tab opened', async () => {
  const { api, calls } = fakeApi([{ data: { id: 'd1', versionNo: 5, updatedAt: 't1' } }]);
  await runDesignSave({
    eventId: 'e',
    steps: ['createDraft'],
    config,
    assets: [],
    draft: null,
    publishedId: 'v4',
    api,
    onDraft: () => {},
    onSaved: () => {},
  });
  assert.deepEqual(calls[0].body, { from: 'current', expectedPublishedId: 'v4' });
});

test('a switched-off studio is named instead of "try again"', () => {
  assert.equal(designErrorMessage('Template Studio V2 belum diaktifkan.', 'Coba lagi.'), STUDIO_OFF_MESSAGE);
});

test('a conflict at any step stops the save', async () => {
  const conflict = { status: 409, data: { code: 'VERSION_CONFLICT', currentUpdatedAt: 't9' } };
  const draft = { id: 'd1', versionNo: 2, updatedAt: 't1' };
  for (const [steps, start] of [
    [['createDraft', 'saveDraft'], null],
    [['saveDraft', 'publish'], draft],
  ] as const) {
    const { api, calls } = fakeApi([conflict]);
    const result = await runDesignSave({
      eventId: 'e',
      steps,
      config,
      assets: [],
      draft: start,
      api,
      onDraft: () => {},
      onSaved: () => assert.fail('nothing was saved'),
    });
    assert.deepEqual(result, { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE });
    assert.equal(calls.length, 1);
  }
});

test('a refused publish says the draft is safe and why it failed', async (t) => {
  t.mock.method(console, 'error', () => {});
  const reason = 'Desain memakai foto, tapi berkasnya tidak ada. Unggah berkasnya atau hapus elemennya dulu.';
  const { api } = fakeApi([{ data: { updatedAt: 't2' } }, { status: 400, data: { message: reason } }]);
  let saved = 0;
  const result = await runDesignSave({
    eventId: 'e',
    steps: ['saveDraft', 'publish'],
    config,
    assets: [],
    draft: { id: 'd1', versionNo: 2, updatedAt: 't1' },
    api,
    onDraft: () => {},
    onSaved: () => (saved += 1),
  });
  assert.deepEqual(result, { ok: false, conflict: false, message: `Draf tersimpan, tetapi belum tayang. ${reason}` });
  assert.equal(saved, 1);
});

const version = (versionNo: number, extra = {}) => ({
  id: `v${versionNo}`,
  versionNo,
  updatedAt: `t${versionNo}`,
  publishedAt: '2026-12-25T07:10:00.000Z',
  config: createPresetConfig(getPresetIds()[0]),
  assets: [],
  ...extra,
});
const view = (extra: Partial<EventDesignView> = {}): EventDesignView => ({
  eventStatus: 'PUBLISHED',
  lock: null,
  origin: { templateId: 't', templateName: 'Senja Danau' },
  published: version(3),
  draft: null,
  legacy: null,
  ...extra,
});

test('the design tab says where the design comes from and what guests see', () => {
  assert.deepEqual(designSummary(view()), {
    origin: 'Asal: Senja Danau (template studio)',
    live: 'Tayang: versi 3 · 25 Des 2026, 14.10',
    draft: null,
    canEdit: true,
    notice: null,
  });
  assert.equal(
    designSummary(view({ draft: { ...version(4), changed: true } })).draft,
    'Draf: ada perubahan yang belum ditayangkan',
  );
  assert.equal(designSummary(view({ draft: { ...version(4), changed: false } })).draft, null);
});

test('an event that still follows its template says so', () => {
  const summary = designSummary(view({ published: null, legacy: { config: null, assets: [] } }));
  assert.equal(summary.live, 'Tayang: desain asli template');
  assert.equal(summary.canEdit, true);
});

test('coded, deleted and archived origins cannot be edited', () => {
  const coded = designSummary(view({ lock: 'CODED_TEMPLATE', published: null, origin: { templateId: 't', templateName: 'Ivory' } }));
  assert.equal(coded.origin, 'Asal: Ivory (template bawaan)');
  assert.equal(coded.canEdit, false);
  assert.equal(coded.notice, 'Template ini tidak bisa diedit di studio.');
  const none = { templateId: null, templateName: null };
  assert.equal(designSummary(view({ lock: 'NO_TEMPLATE', origin: none })).origin, 'Asal: template sudah dihapus');
  assert.equal(
    designSummary(view({ lock: 'NO_TEMPLATE', origin: none, published: null })).origin,
    'Asal: belum memilih template',
  );
  assert.equal(designSummary(view({ lock: 'ARCHIVED' })).canEdit, false);
});

test('restoring copies an old version into the draft', async (t) => {
  t.mock.method(console, 'error', () => {});
  const draft = { ...version(4), changed: true };
  const ok = fakeApi([{ status: 201, data: { id: 'd' } }]);
  assert.deepEqual(await restoreDesignVersion('e', { id: 'v1', versionNo: 1 }, draft, ok.api), {
    ok: true,
    message: 'Versi 1 disalin ke draf. Periksa di studio, lalu tayangkan.',
  });
  assert.deepEqual(ok.calls, [
    {
      url: '/api/events/e/design/draft',
      method: 'POST',
      body: { from: 'version', versionId: 'v1', expectedUpdatedAt: 't4' },
    },
  ]);
  const withoutDraft = fakeApi([{ status: 201 }]);
  await restoreDesignVersion('e', { id: 'v1', versionNo: 1 }, null, withoutDraft.api);
  assert.deepEqual(withoutDraft.calls[0].body, { from: 'version', versionId: 'v1' });
  const conflict = fakeApi([{ status: 409, data: { code: 'VERSION_CONFLICT' } }]);
  assert.deepEqual(await restoreDesignVersion('e', { id: 'v1', versionNo: 1 }, draft, conflict.api), {
    ok: false,
    message: 'Draf desain ini baru saja diubah di tab atau perangkat lain. Periksa lagi, lalu ulangi.',
  });
});

test('the live preview shows the published files, or those of the template for an older event', async () => {
  const asset = { id: 'a1', slot: 'music' as const, order: 0, mimeType: 'audio/mpeg' };
  const urls: string[] = [];
  const fetchFn = async (url: string) => {
    urls.push(url);
    return new Response(new Blob(['x'], { type: 'audio/mpeg' }));
  };
  const own = await loadLiveDesign('e', view({ published: version(3, { assets: [asset] }) }), fetchFn);
  assert.deepEqual(own?.assets.map((a) => a.slot), ['music']);
  assert.deepEqual(own?.snapshot.config, version(3).config, 'shown as stored, not upgraded by the studio');
  await loadLiveDesign('e', view({ published: null, legacy: { config: version(1).config, assets: [asset] } }), fetchFn);
  assert.deepEqual(urls, ['/api/events/e/design/assets/a1/file', '/api/template-assets/a1']);
  assert.equal(await loadLiveDesign('e', view({ published: null }), fetchFn), null);
});
