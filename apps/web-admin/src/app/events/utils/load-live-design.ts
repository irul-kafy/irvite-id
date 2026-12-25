import type { PreviewBridgeAsset } from '../../templates/components/studio/use-preview-bridge';
import { loadStoredAssets } from '../../templates/utils/load-stored-assets';
import { selectPreviewAssets } from '../../templates/utils/preview-assets';
import { studioEndpoints, templateAssetFile } from '../../templates/utils/studio-target';
import { createEditorSnapshot, type EditorSnapshot } from '../../templates/utils/template-studio-model';
import type { EventDesignView } from './event-design';

export interface LiveDesign {
  snapshot: EditorSnapshot;
  assets: PreviewBridgeAsset[];
  /** Files that could not be read; the preview shows without them. */
  failed: number;
}

/** What guests of this event see now, for the preview. Null when it is not a studio design. */
export async function loadLiveDesign(
  eventId: string,
  { published, legacy }: EventDesignView,
  fetchFn: (url: string, init?: RequestInit) => Promise<Response>,
  signal?: AbortSignal,
): Promise<LiveDesign | null> {
  const live = published ?? legacy;
  if (!live?.config) return null;
  // As stored, not upgraded the way the studio opens it: this is what guests get.
  const snapshot = createEditorSnapshot('Desain undangan', live.config);
  // An older event without a design of its own still shows the files of its template.
  const assetFile = published ? studioEndpoints({ kind: 'event', eventId }).assetFile : templateAssetFile;
  const { loaded, failed } = await loadStoredAssets(live.assets, fetchFn, signal, assetFile);
  const assets = selectPreviewAssets(snapshot.config, loaded).assets.map(({ slot, order, blob }) => ({ slot, order, blob }));
  return { snapshot, assets, failed };
}
