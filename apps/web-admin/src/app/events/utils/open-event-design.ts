import type { StudioShellProps } from '../../templates/components/studio/studio-shell';
import type { StudioAssetItem } from '../../templates/components/studio/use-studio-assets';
import type { TemplateConfigV1 } from '../../templates/utils/template-studio-model';
import { userFacingError } from '../../templates/utils/user-facing-error';
import { designErrorMessage, eventDesignUrl } from './event-design';

export type DesignLock = 'ARCHIVED' | 'CODED_TEMPLATE' | 'NO_TEMPLATE';

export interface DesignVersionView {
  id: string;
  versionNo: number;
  updatedAt: string;
  publishedAt: string | null;
  config: TemplateConfigV1;
  assets: StudioAssetItem[];
}

/** GET /events/:id/design */
export interface EventDesignView {
  eventStatus: string;
  lock: DesignLock | null;
  origin: { templateId: string | null; templateName: string | null };
  published: DesignVersionView | null;
  draft: (DesignVersionView & { changed: boolean }) | null;
  legacy: { config: TemplateConfigV1 | null; assets: StudioAssetItem[] } | null;
}

export const DESIGN_LOCK_MESSAGES: Record<DesignLock, string> = {
  ARCHIVED: 'Acara ini diarsipkan. Pulihkan dulu untuk mengedit desainnya.',
  CODED_TEMPLATE: 'Template ini tidak bisa diedit di studio.',
  NO_TEMPLATE: 'Acara ini belum memakai template studio.',
};

export const STUDIO_OFF_MESSAGE = 'Studio sedang dimatikan. Hubungi admin teknis untuk menyalakannya.';
const LOAD_FAILED = 'Desain gagal dimuat. Muat ulang halaman.';

export type OpenedDesign =
  | { status: 'ok'; initialData: NonNullable<StudioShellProps['initialData']> }
  | { status: 'refused'; message: string }
  | { status: 'unauthorized' };

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * What the studio opens for an event: its draft, else its live design. Only an older event without
 * a design of its own is written to: it gets its copy and a draft first.
 */
export async function openEventDesign(eventId: string, fetchFn: FetchFn): Promise<OpenedDesign> {
  try {
    const readDesign = () => fetchFn(eventDesignUrl(eventId), { cache: 'no-store' });
    const [flagRes, first] = await Promise.all([fetchFn('/api/studio-config'), readDesign()]);
    let res = first;
    if (res.status === 401) return { status: 'unauthorized' };
    if (res.status === 403 || res.status === 404) {
      return { status: 'refused', message: 'Acara tidak ditemukan, atau bukan acara yang Anda pegang.' };
    }
    if (!res.ok) return { status: 'refused', message: LOAD_FAILED };
    let view = (await res.json()) as EventDesignView;
    if (view.lock) return { status: 'refused', message: DESIGN_LOCK_MESSAGES[view.lock] };
    const flags = flagRes.ok ? ((await flagRes.json()) as { templateStudioV2?: boolean }) : {};
    if (!flags.templateStudioV2) return { status: 'refused', message: STUDIO_OFF_MESSAGE };

    if (!view.published && !view.draft) {
      const created = await fetchFn(eventDesignUrl(eventId, '/draft'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'current' }),
      });
      if (created.status === 401) return { status: 'unauthorized' };
      // 409: another tab made the copy a moment ago; read what it made.
      if (!created.ok && created.status !== 409) {
        const body = (await created.json().catch(() => null)) as { message?: unknown } | null;
        return { status: 'refused', message: designErrorMessage(body?.message, 'Desain acara ini belum bisa disiapkan. Coba lagi.') };
      }
      res = await readDesign();
      if (!res.ok) return { status: 'refused', message: LOAD_FAILED };
      view = (await res.json()) as EventDesignView;
    }

    const { draft, published } = view;
    const source = draft ?? published;
    if (!source) return { status: 'refused', message: LOAD_FAILED };
    return {
      status: 'ok',
      initialData: {
        name: 'Desain undangan',
        themeCode: 'GENERIC',
        status: view.eventStatus,
        config: source.config,
        assets: source.assets,
        versions: {
          draft: draft ? { id: draft.id, versionNo: draft.versionNo, updatedAt: draft.updatedAt } : null,
          published: published ? { id: published.id, versionNo: published.versionNo } : null,
        },
      },
    };
  } catch (error) {
    return { status: 'refused', message: userFacingError(error, LOAD_FAILED) };
  }
}
