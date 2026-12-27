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
import { createBlock } from './studio-blocks';
import { upgradeToRevision2 } from './render-revision';

export interface InitialStudio {
  original: EditorSnapshot;
  editing: EditorSnapshot;
  converted: boolean;
}

/**
 * A blank "Buat baru" template: catalog theme/typography/sampleData, blocks cover + custom, both empty.
 * `sections` stays as in the catalog config for revision 1 compatibility (validation there still
 * requires an enabled eventDetails entry); revision 2 no longer requires it.
 */
export function createBlankStudioConfig(): TemplateConfigV1 {
  const base = FIXED_CATALOG_TEMPLATES[0].config;
  return {
    ...JSON.parse(JSON.stringify(base)),
    layoutMode: 'blocks',
    renderRevision: 2,
    blocks: [createBlock('cover'), createBlock('custom')],
  } as TemplateConfigV1;
}

export function buildStudioInitial(
  mode: 'create' | 'edit',
  storedName?: string,
  storedConfig?: TemplateConfigV1 | null,
): InitialStudio {
  const raw = storedConfig || (mode === 'create' ? createBlankStudioConfig() : FIXED_CATALOG_TEMPLATES[0].config);
  const name = storedName || (mode === 'create' ? 'Template Baru' : 'Untitled Template');
  if (isBlocksConfig(raw)) {
    const snap = createEditorSnapshot(name, raw);
    const upgraded = upgradeToRevision2(snap.config, 'blocks');
    const editing = upgraded === snap.config ? snap : { ...snap, config: upgraded };
    // `converted` only drives the legacy-conversion banner; a revision upgrade is silent.
    return { original: snap, editing, converted: false };
  }
  const original = createEditorSnapshot(name, hydrateCanvasElementsFromConfig(raw));
  const editing = createEditorSnapshot(name, upgradeToRevision2(legacyConfigToBlocks(original.config), 'legacy'));
  return { original, editing, converted: true };
}
