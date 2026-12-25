import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LocalAssetBlob } from '../../templates/components/studio/use-studio-assets';
import type { AutosaveApi } from '../../templates/utils/autosave';
import type { TemplateConfigV1 } from '../../templates/utils/template-studio-model';
import { VERSION_CONFLICT_MESSAGE } from '../../templates/utils/studio-versions';
import {
  assetListChanged,
  currentAssetList,
  designErrorMessage,
  designVersionLabel,
  draftAssetList,
  planDesignSave,
  publishedMessage,
  runDesignSave,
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
    'Draf versi 3 · belum ditayangkan',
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
