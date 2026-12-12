import test from 'node:test';
import assert from 'node:assert';
import { buildStudioInitial } from './studio-initial';
import { buildTemplatePayload, createPresetConfig, getPresetIds, isEditorDirty, type TemplateConfigV1 } from './template-studio-model';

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
