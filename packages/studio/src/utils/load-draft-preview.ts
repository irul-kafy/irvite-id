import type { StudioAssetItem } from '../components/studio/use-studio-persistence';
import type { PreviewBridgeAsset } from '../components/studio/use-preview-bridge';
import type { EditorSnapshot, TemplateConfigV1 } from './template-studio-model';
import { loadStoredAssets } from './load-stored-assets';
import { selectPreviewAssets } from './preview-assets';
import { buildStudioInitial } from './studio-initial';
import { pickEditingSource, type VersionSummary } from './studio-versions';

/**
 * "Pratinjau" from the studio: a stored template is addressed by its id, a catalog demo by its
 * slug. This loads what the studio would open for that id (latest draft and stored files), so
 * the preview page can show it. Read-only.
 */

export type DraftPreview =
  | { status: 'ok'; name: string; snapshot: EditorSnapshot; assets: PreviewBridgeAsset[]; failedAssets: number }
  | { status: 'notFound' }
  | { status: 'unauthorized' };

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const TEMPLATE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTemplateId(value: string): boolean {
  return TEMPLATE_ID.test(value);
}

interface TemplateDetail {
  name: string;
  config?: TemplateConfigV1 | null;
  assets?: StudioAssetItem[];
}

export async function loadDraftPreview(templateId: string, fetchFn: FetchFn, signal?: AbortSignal): Promise<DraftPreview> {
  const base = `/api/templates/${encodeURIComponent(templateId)}`;
  const get = (url: string) => fetchFn(url, { signal });

  const templateRes = await get(base);
  if (templateRes.status === 401) return { status: 'unauthorized' };
  if (templateRes.status === 403 || templateRes.status === 404) return { status: 'notFound' };
  if (!templateRes.ok) throw new Error(`GET template answered ${templateRes.status}`);
  const template = (await templateRes.json()) as TemplateDetail;

  const versionsRes = await get(`${base}/versions?limit=100`);
  if (versionsRes.status === 401) return { status: 'unauthorized' };
  if (!versionsRes.ok) throw new Error(`GET versions answered ${versionsRes.status}`);
  const versionList = (await versionsRes.json()) as { data?: VersionSummary[] };
  const { draft } = pickEditingSource(Array.isArray(versionList.data) ? versionList.data : []);

  let config = template.config;
  if (draft) {
    const draftRes = await get(`${base}/versions/${encodeURIComponent(draft.id)}`);
    if (draftRes.status === 401) return { status: 'unauthorized' };
    if (!draftRes.ok) throw new Error(`GET draft version answered ${draftRes.status}`);
    config = ((await draftRes.json()) as { config?: TemplateConfigV1 }).config ?? config;
  }

  const snapshot = buildStudioInitial('edit', template.name, config).editing;
  const { loaded, failed } = await loadStoredAssets(template.assets ?? [], fetchFn, signal);
  const assets = selectPreviewAssets(snapshot.config, loaded).assets.map(({ slot, order, blob }) => ({ slot, order, blob }));
  return { status: 'ok', name: template.name, snapshot, assets, failedAssets: failed };
}
