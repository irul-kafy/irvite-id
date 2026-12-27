import type { StudioShellProps } from 'studio';
import type { EditingSource } from 'studio/utils/studio-versions';
import type { StudioAssetItem } from 'studio/components/studio/use-studio-assets';
import type { TemplateConfigV1 } from 'studio/utils/template-studio-model';
import { userFacingError } from 'studio/utils/user-facing-error';

export type ClientDesignLock = 'ARCHIVED' | 'CODED_TEMPLATE' | 'EXPIRED';

export interface ClientDesignVersionView {
  id: string;
  versionNo: number;
  config: TemplateConfigV1;
  assets: StudioAssetItem[];
  updatedAt: string;
}

export interface ClientEventDesignView {
  eventStatus: string;
  lock: ClientDesignLock | null;
  origin: { kind: 'template' | 'blank' | 'none'; templateId: string | null; templateName: string | null };
  published: ClientDesignVersionView | null;
  draft: (ClientDesignVersionView & {
    changed: boolean;
    source: { kind: 'template' | 'blank' | 'none'; templateId: string | null; templateName: string | null };
  }) | null;
  originDesign: { config: TemplateConfigV1; assets: StudioAssetItem[] } | null;
  legacy: { config: TemplateConfigV1 | null; assets: StudioAssetItem[] } | null;
}

export const CLIENT_DESIGN_LOCK_MESSAGES: Record<ClientDesignLock, string> = {
  ARCHIVED: 'Undangan ini sedang diarsipkan, jadi desainnya tidak bisa diubah.',
  CODED_TEMPLATE: 'Design bawaan ini diedit lewat menu Isi, bukan di Studio.',
  EXPIRED: 'Masa aktif undangan sudah habis, jadi desainnya hanya bisa dilihat.',
};

const LOAD_FAILED = 'Desain gagal dimuat. Coba muat ulang halaman ini.';

export const clientDesignUrl = (eventId: string, suffix = '') =>
  `/api/client/events/${encodeURIComponent(eventId)}/design${suffix}`;

export type OpenedClientDesign =
  | { status: 'ok'; initialData: NonNullable<StudioShellProps['initialData']>; versions: EditingSource }
  | { status: 'refused'; message: string }
  | { status: 'unauthorized' };

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Loads a client event's design; creates a first draft only if a legacy GENERIC event has none yet. */
export async function openClientDesign(
  eventId: string,
  fetchFn: FetchFn = fetch,
): Promise<OpenedClientDesign> {
  try {
    const read = () => fetchFn(clientDesignUrl(eventId), { cache: 'no-store' });
    let res = await read();
    if (res.status === 401) return { status: 'unauthorized' };
    if (res.status === 403 || res.status === 404) {
      return { status: 'refused', message: 'Undangan tidak ditemukan.' };
    }
    if (!res.ok) return { status: 'refused', message: LOAD_FAILED };

    let view = (await res.json()) as ClientEventDesignView;
    if (view.lock) {
      return { status: 'refused', message: CLIENT_DESIGN_LOCK_MESSAGES[view.lock] };
    }

    if (!view.published && !view.draft && !view.legacy) {
      return {
        status: 'refused',
        message: 'Undangan ini belum punya desain Studio.',
      };
    }

    if (!view.published && !view.draft) {
      const created = await fetchFn(clientDesignUrl(eventId, '/draft'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'current' }),
      });
      if (created.status === 401) return { status: 'unauthorized' };
      if (!created.ok && created.status !== 409) {
        const body = (await created.json().catch(() => null)) as { message?: unknown } | null;
        return {
          status: 'refused',
          message: typeof body?.message === 'string' && body.message ? body.message : LOAD_FAILED,
        };
      }
      res = await read();
      if (!res.ok) return { status: 'refused', message: LOAD_FAILED };
      view = (await res.json()) as ClientEventDesignView;
    }

    const { draft, published } = view;
    const source = draft ?? published;
    if (!source) return { status: 'refused', message: LOAD_FAILED };

    const versions: EditingSource = {
      draft: draft ? { id: draft.id, versionNo: draft.versionNo, updatedAt: draft.updatedAt } : null,
      published: published ? { id: published.id, versionNo: published.versionNo } : null,
    };

    return {
      status: 'ok',
      versions,
      initialData: {
        name: 'Desain undangan',
        themeCode: 'GENERIC',
        status: view.eventStatus,
        config: source.config,
        assets: source.assets,
        versions,
        origin: view.originDesign
          ? {
              name: (draft?.source ?? view.origin).templateName,
              ...view.originDesign,
            }
          : undefined,
      },
    };
  } catch (error) {
    return { status: 'refused', message: userFacingError(error, LOAD_FAILED) };
  }
}
