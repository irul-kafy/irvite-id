/**
 * Initial studio state from a stored template. Pure.
 * A legacy config is converted to blocks for the editor only: the persisted baseline
 * stays the ORIGINAL config, so nothing changes in the DB until the user saves.
 */

import {
  createEditorSnapshot,
  hydrateCanvasElementsFromConfig,
  type EditorSnapshot,
  type TemplateConfigV1,
} from './template-studio-model';
import { FIXED_CATALOG_TEMPLATES } from './catalog-registry';
import { isBlocksConfig, legacyConfigToBlocks } from './legacy-to-blocks';

export interface InitialStudio {
  original: EditorSnapshot;
  editing: EditorSnapshot;
  converted: boolean;
}

export function buildStudioInitial(
  mode: 'create' | 'edit',
  storedName?: string,
  storedConfig?: TemplateConfigV1 | null,
): InitialStudio {
  const raw = storedConfig || FIXED_CATALOG_TEMPLATES[0].config;
  const name = storedName || (mode === 'create' ? 'Template Baru' : 'Untitled Template');
  if (isBlocksConfig(raw)) {
    const snap = createEditorSnapshot(name, raw);
    return { original: snap, editing: snap, converted: false };
  }
  const original = createEditorSnapshot(name, hydrateCanvasElementsFromConfig(raw));
  const editing = createEditorSnapshot(name, legacyConfigToBlocks(original.config));
  return { original, editing, converted: true };
}
