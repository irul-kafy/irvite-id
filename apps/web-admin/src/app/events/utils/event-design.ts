import type { LocalAssetBlob } from '../../templates/components/studio/use-studio-assets';
import { AUTOSAVE_ERROR_LABEL, type AutosaveApi } from '../../templates/utils/autosave';
import { assetKey } from '../../templates/utils/load-stored-assets';
import { friendlyPackageError } from '../../templates/utils/package-assets';
import {
  VERSION_CONFLICT_MESSAGE,
  isVersionConflict,
  type EditingDraft,
  type EditingSource,
} from '../../templates/utils/studio-versions';
import type { TemplateConfigV1 } from '../../templates/utils/template-studio-model';

/** One file of a design: which stored file sits at which place. */
export interface DesignAssetRef {
  slot: string;
  order: number;
  assetId: string;
}

export type DesignSaveStep = 'uploadAssets' | 'createDraft' | 'saveDraft' | 'publish';

export function eventDesignUrl(eventId: string, suffix = ''): string {
  return `/api/events/${encodeURIComponent(eventId)}/design${suffix}`;
}

/** Uploads come first: the draft's asset list needs the ids the server gives them. */
export function planDesignSave(args: { hasDraft: boolean; hasDirtyAssets: boolean; publish: boolean }): DesignSaveStep[] {
  const steps: DesignSaveStep[] = [];
  if (args.hasDirtyAssets) steps.push('uploadAssets');
  if (!args.hasDraft) steps.push('createDraft');
  steps.push('saveDraft');
  if (args.publish) steps.push('publish');
  return steps;
}

const byPosition = (a: DesignAssetRef, b: DesignAssetRef) => a.slot.localeCompare(b.slot) || a.order - b.order;

/** The stored files among these, as the draft lists them. The thumbnail belongs to the catalog. */
export function draftAssetList(assets: readonly LocalAssetBlob[]): DesignAssetRef[] {
  return assets
    .flatMap(({ id, slot, order, dirty }) => (id && !dirty && slot !== 'thumbnail' ? [{ slot, order, assetId: id }] : []))
    .sort(byPosition);
}

/**
 * The files the design has now: those in the studio, plus saved ones that are not loaded (still
 * loading, or the network failed). Only a file the user removed or replaced leaves the design.
 */
export function currentAssetList(
  saved: readonly DesignAssetRef[],
  assets: readonly LocalAssetBlob[],
  removed: ReadonlySet<string>,
): DesignAssetRef[] {
  const taken = new Set(assets.map((a) => assetKey(a.slot, a.order)));
  const notLoaded = saved.filter((a) => {
    const key = assetKey(a.slot, a.order);
    return !removed.has(key) && !taken.has(key);
  });
  return [...draftAssetList(assets), ...notLoaded].sort(byPosition);
}

export function assetListKey(list: readonly DesignAssetRef[]): string {
  return [...list].sort(byPosition).map((a) => `${a.slot}:${a.order}:${a.assetId}`).join('|');
}

export function assetListChanged(saved: readonly DesignAssetRef[], current: readonly DesignAssetRef[]): boolean {
  return assetListKey(saved) !== assetListKey(current);
}

export function publishedMessage(versionNo: number, eventStatus: string): string {
  return eventStatus === 'PUBLISHED'
    ? `Desain ditayangkan (versi ${versionNo}). Tamu melihatnya saat membuka undangan.`
    : 'Desain siap. Tamu baru bisa membukanya setelah acara dipublikasikan.';
}

/** Small top-bar status. */
export function designVersionLabel({ draft, published }: EditingSource): string {
  if (draft) return `Draf versi ${draft.versionNo} · belum ditayangkan`;
  return published ? `Sesuai versi tayang ${published.versionNo}` : 'Belum ada versi tayang';
}

/** "25 Des 2026, 14.10" */
export function formatDateTime(iso: string, timeZone = 'Asia/Jakarta'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  const format = (zone: string) => {
    const part = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('id-ID', { ...options, timeZone: zone }).format(date);
    return `${part({ day: 'numeric', month: 'short', year: 'numeric' })}, ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
  };
  try {
    return format(timeZone);
  } catch {
    return format('Asia/Jakarta');
  }
}

/** How the design API starts the messages it writes for the user. */
const DESIGN_API_MESSAGE = /^(Desain|Acara ini|Template ini|Ada berkas|Ada dua berkas|Total berkas|Posisi berkas|Versi desain) /;

export function designErrorMessage(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && DESIGN_API_MESSAGE.test(raw) ? raw : friendlyPackageError(raw, fallback);
}

export interface DesignSaveRequest {
  eventId: string;
  steps: readonly DesignSaveStep[];
  config: TemplateConfigV1;
  assets: readonly DesignAssetRef[];
  draft: EditingDraft | null;
  api: AutosaveApi;
  /** Stores the new files; resolves to the asset list with their ids. */
  uploadAssets?: () => Promise<DesignAssetRef[]>;
  /** Called as soon as the draft row changes; null once it is published. */
  onDraft(draft: EditingDraft | null): void;
  /** The config and this asset list are stored in the draft. */
  onSaved(assets: readonly DesignAssetRef[]): void;
}

export type DesignSaveResult =
  | { ok: true; published: { id: string; versionNo: number; eventStatus: string } | null }
  | { ok: false; conflict: boolean; message: string };

/** The requests of one save, in order. HTTP errors become a result; a lost session or network throws. */
export async function runDesignSave(request: DesignSaveRequest): Promise<DesignSaveResult> {
  const { eventId, api } = request;
  let { draft, assets } = request;
  let published: { id: string; versionNo: number; eventStatus: string } | null = null;

  const refused = (step: DesignSaveStep, res: Awaited<ReturnType<AutosaveApi>>, fallback: string, prefix = '') => {
    if (isVersionConflict(res.status, res.data)) {
      return { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE } as const;
    }
    console.error(`[studio] event design ${step} failed`, res.status, res.data.message);
    return { ok: false, conflict: false, message: prefix + designErrorMessage(res.data.message, fallback) } as const;
  };

  for (const step of request.steps) {
    if (step === 'uploadAssets') {
      if (request.uploadAssets) assets = await request.uploadAssets();
      continue;
    }
    if (step === 'createDraft') {
      const res = await api(eventDesignUrl(eventId, '/draft'), 'POST', { from: 'current' });
      if (!res.ok) return refused(step, res, 'Gagal membuat draf desain. Coba lagi.');
      draft = { id: String(res.data.id), versionNo: Number(res.data.versionNo), updatedAt: String(res.data.updatedAt) };
      request.onDraft(draft);
      continue;
    }
    if (!draft) return { ok: false, conflict: false, message: AUTOSAVE_ERROR_LABEL };
    if (step === 'saveDraft') {
      const res = await api(eventDesignUrl(eventId, '/draft'), 'PATCH', {
        config: request.config,
        assets,
        expectedUpdatedAt: draft.updatedAt,
      });
      if (!res.ok) return refused(step, res, 'Gagal menyimpan draf. Periksa isian lalu coba lagi.');
      draft = { ...draft, updatedAt: String(res.data.updatedAt) };
      request.onDraft(draft);
      request.onSaved(assets);
      continue;
    }
    const res = await api(eventDesignUrl(eventId, '/draft/publish'), 'POST', { expectedUpdatedAt: draft.updatedAt });
    if (!res.ok) return refused(step, res, 'Coba tayangkan lagi.', 'Draf tersimpan, tetapi belum tayang. ');
    published = {
      id: String(res.data.id),
      versionNo: Number(res.data.versionNo),
      eventStatus: String(res.data.eventStatus),
    };
    draft = null;
    request.onDraft(null);
  }
  return { ok: true, published };
}
