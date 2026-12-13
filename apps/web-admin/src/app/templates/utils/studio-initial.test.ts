import test from 'node:test';
import assert from 'node:assert';
import { buildStudioInitial, createBlankStudioConfig } from './studio-initial';
import { validateBlocks } from './studio-blocks';
import { createEditorSnapshot, validateEditorState, buildTemplatePayload, createPresetConfig, getPresetIds, isEditorDirty, type TemplateConfigV1 } from './template-studio-model';

test('legacy template: converted for editing only, baseline stays the stored config', () => {
  const stored = createPresetConfig(getPresetIds()[0]) as TemplateConfigV1;
  const before = JSON.stringify(stored);
  const init = buildStudioInitial('edit', 'Lama', stored);
  assert.strictEqual(init.converted, true);
  assert.strictEqual(init.editing.config.layoutMode, 'blocks');
  assert.notStrictEqual(init.original.config.layoutMode, 'blocks');
  assert.strictEqual(init.original.config.blocks, undefined);
  // Leaving without saving: the baseline is not dirty and still serializes to the legacy shape.
  assert.strictEqual(isEditorDirty(init.original, init.original), false);
  const payload = buildTemplatePayload(init.original, 'edit', 'GENERIC');
  assert.notStrictEqual(payload.config.layoutMode, 'blocks');
  assert.strictEqual(JSON.stringify(stored), before, 'stored config object is not mutated');
  // The converted editor state counts as a change, so only an explicit save writes blocks.
  assert.strictEqual(isEditorDirty(init.original, init.editing), true);
});

test('blocks template opens as-is', () => {
  const legacy = buildStudioInitial('edit', 'X', createPresetConfig(getPresetIds()[0]) as TemplateConfigV1);
  const init = buildStudioInitial('edit', 'X', legacy.editing.config);
  assert.strictEqual(init.converted, false);
  assert.strictEqual(init.original, init.editing);
});

test('revision-1 blocks config is upgraded in the editor only', () => {
  const legacy = buildStudioInitial('edit', 'X', createPresetConfig(getPresetIds()[0]) as TemplateConfigV1);
  const rev1 = { ...legacy.editing.config, renderRevision: undefined } as TemplateConfigV1;
  delete rev1.renderRevision;
  const before = JSON.stringify(rev1);
  const init = buildStudioInitial('edit', 'X', rev1);
  assert.strictEqual(init.editing.config.renderRevision, 2);
  assert.strictEqual(init.converted, false);
  assert.strictEqual(JSON.stringify(init.original.config), before);
  assert.strictEqual(init.original.config.renderRevision, undefined);
});

test('converted legacy config is stamped revision 2 and keeps its motion', () => {
  const init = buildStudioInitial('edit', 'Lama', createPresetConfig(getPresetIds()[0]) as TemplateConfigV1);
  assert.strictEqual(init.editing.config.renderRevision, 2);
  assert.strictEqual(init.original.config.renderRevision, undefined);
});

test('createBlankStudioConfig: cover + custom, revision 2, passes full studio validation', () => {
  const cfg = createBlankStudioConfig();
  assert.strictEqual(cfg.layoutMode, 'blocks');
  assert.strictEqual(cfg.renderRevision, 2);
  assert.deepStrictEqual(cfg.blocks?.map((b) => b.kind), ['cover', 'custom']);
  assert.strictEqual(cfg.blocks?.[1].label, 'Bagian Baru');
  for (const b of cfg.blocks ?? []) assert.deepStrictEqual(b.elements, []);
  assert.deepStrictEqual(validateBlocks(cfg), []);
  const result = validateEditorState(createEditorSnapshot('Template Baru', cfg));
  assert.deepStrictEqual(result.errors, []);
  assert.strictEqual(result.valid, true);
  assert.strictEqual(buildStudioInitial('create').editing.config.blocks?.length, 2);
});
