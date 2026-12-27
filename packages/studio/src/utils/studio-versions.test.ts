import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION_CONFLICT_MESSAGE,
  describeVersionStatus,
  isVersionConflict,
  pickEditingSource,
  planStudioSave,
  publishedToast,
  type VersionSummary,
} from './studio-versions';

const v = (versionNo: number, status: VersionSummary['status'], updatedAt = `2026-12-1${versionNo % 10}T00:00:00.000Z`): VersionSummary => ({
  id: `v${versionNo}`,
  versionNo,
  status,
  updatedAt,
});

test('pickEditingSource: no versions → edit templates.config, nothing published', () => {
  assert.deepEqual(pickEditingSource([]), { draft: null, published: null });
});

test('pickEditingSource: latest DRAFT and latest PUBLISHED regardless of list order', () => {
  const source = pickEditingSource([v(1, 'ARCHIVED'), v(4, 'DRAFT'), v(2, 'PUBLISHED'), v(3, 'DRAFT')]);
  assert.deepEqual(source.draft, { id: 'v4', versionNo: 4, updatedAt: v(4, 'DRAFT').updatedAt });
  assert.deepEqual(source.published, { id: 'v2', versionNo: 2 });
});

test('pickEditingSource: only published → no draft', () => {
  const source = pickEditingSource([v(3, 'PUBLISHED'), v(2, 'ARCHIVED'), v(1, 'ARCHIVED')]);
  assert.equal(source.draft, null);
  assert.deepEqual(source.published, { id: 'v3', versionNo: 3 });
});

test('pickEditingSource: a DRAFT older than the published version is stale and ignored', () => {
  const source = pickEditingSource([v(5, 'PUBLISHED'), v(4, 'DRAFT')]);
  assert.equal(source.draft, null);
  assert.deepEqual(source.published, { id: 'v5', versionNo: 5 });
});

test('pickEditingSource: IN_REVIEW versions are not editable drafts', () => {
  const source = pickEditingSource([v(2, 'IN_REVIEW'), v(1, 'PUBLISHED')]);
  assert.equal(source.draft, null);
});

test('describeVersionStatus: Indonesian labels', () => {
  assert.equal(
    describeVersionStatus({ draft: { id: 'v3', versionNo: 3, updatedAt: 'x' }, published: { id: 'v2', versionNo: 2 } }),
    'Draft v3 · belum ditayangkan',
  );
  assert.equal(describeVersionStatus({ draft: null, published: { id: 'v2', versionNo: 2 } }), 'Sesuai versi tayang v2');
  assert.equal(describeVersionStatus({ draft: null, published: null }), 'Belum ada versi tayang');
});

test('planStudioSave: edit, Simpan draft without a draft → create draft then save it; never PATCH config', () => {
  assert.deepEqual(
    planStudioSave({ mode: 'edit', isSuperAdmin: true, publish: false, hasDraft: false, fieldsChanged: false, hasDirtyAssets: false, isAvailable: false }),
    ['createDraft', 'saveDraft'],
  );
});

test('planStudioSave: edit, Simpan draft with a draft → save it only', () => {
  assert.deepEqual(
    planStudioSave({ mode: 'edit', isSuperAdmin: false, publish: false, hasDraft: true, fieldsChanged: false, hasDirtyAssets: false, isAvailable: true }),
    ['saveDraft'],
  );
});

test('planStudioSave: edit, renamed + new assets → template fields and assets after the draft', () => {
  assert.deepEqual(
    planStudioSave({ mode: 'edit', isSuperAdmin: true, publish: false, hasDraft: true, fieldsChanged: true, hasDirtyAssets: true, isAvailable: false }),
    ['saveDraft', 'patchTemplateFields', 'uploadAssets'],
  );
});

test('planStudioSave: edit, Tayangkan → save steps, publish, then make available when needed', () => {
  assert.deepEqual(
    planStudioSave({ mode: 'edit', isSuperAdmin: true, publish: true, hasDraft: false, fieldsChanged: false, hasDirtyAssets: true, isAvailable: false }),
    ['createDraft', 'saveDraft', 'uploadAssets', 'publishVersion', 'setAvailable'],
  );
  assert.deepEqual(
    planStudioSave({ mode: 'edit', isSuperAdmin: true, publish: true, hasDraft: true, fieldsChanged: false, hasDirtyAssets: false, isAvailable: true }),
    ['saveDraft', 'publishVersion'],
  );
});

test('planStudioSave: a non-super-admin can never publish', () => {
  assert.deepEqual(
    planStudioSave({ mode: 'edit', isSuperAdmin: false, publish: true, hasDraft: true, fieldsChanged: false, hasDirtyAssets: false, isAvailable: false }),
    ['saveDraft'],
  );
  assert.deepEqual(
    planStudioSave({ mode: 'create', isSuperAdmin: false, publish: true, hasDraft: false, fieldsChanged: true, hasDirtyAssets: true, isAvailable: false }),
    ['createPackage'],
  );
});

test('planStudioSave: create → package POST; Tayangkan adds draft (copies config), publish, available', () => {
  assert.deepEqual(
    planStudioSave({ mode: 'create', isSuperAdmin: true, publish: false, hasDraft: false, fieldsChanged: true, hasDirtyAssets: true, isAvailable: false }),
    ['createPackage'],
  );
  assert.deepEqual(
    planStudioSave({ mode: 'create', isSuperAdmin: true, publish: true, hasDraft: false, fieldsChanged: true, hasDirtyAssets: true, isAvailable: false }),
    ['createPackage', 'createDraft', 'publishVersion', 'setAvailable'],
  );
});

test('isVersionConflict: only 409 VERSION_CONFLICT', () => {
  assert.equal(isVersionConflict(409, { code: 'VERSION_CONFLICT', message: 'x' }), true);
  assert.equal(isVersionConflict(409, { code: 'VERSION_NUMBER_CONFLICT' }), false);
  assert.equal(isVersionConflict(400, { code: 'VERSION_CONFLICT' }), false);
  assert.equal(isVersionConflict(409, null), false);
  assert.equal(
    VERSION_CONFLICT_MESSAGE,
    'Draft ini sudah diubah di tab/perangkat lain. Muat ulang untuk melihat versi terbaru.',
  );
});

test('publishedToast', () => {
  assert.equal(publishedToast(4), 'Template ditayangkan (v4). Acara baru memakai versi ini.');
});
