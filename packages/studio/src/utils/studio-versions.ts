/**
 * Studio save/publish through template versions (pure decisions; the hook only sequences fetches).
 * "Simpan draft" writes a DRAFT version, never templates.config; "Tayangkan" publishes that draft.
 */

export type TemplateVersionStatus = 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'ARCHIVED';

/** One row of GET /templates/:id/versions (no config). */
export interface VersionSummary {
  id: string;
  versionNo: number;
  status: TemplateVersionStatus;
  updatedAt: string;
}

export interface EditingDraft {
  id: string;
  versionNo: number;
  /** The draft's updatedAt as last seen: sent back as expectedUpdatedAt (optimistic concurrency). */
  updatedAt: string;
}

export interface PublishedRef {
  id: string;
  versionNo: number;
}

export interface EditingSource {
  draft: EditingDraft | null;
  published: PublishedRef | null;
}

function latest(versions: readonly VersionSummary[], status: TemplateVersionStatus): VersionSummary | null {
  return versions
    .filter((ver) => ver.status === status)
    .reduce<VersionSummary | null>((best, ver) => (!best || ver.versionNo > best.versionNo ? ver : best), null);
}

/**
 * Which version the studio edits: the latest DRAFT, unless it is older than the latest PUBLISHED one
 * (a stale draft built on an outdated config). Without a draft the studio edits templates.config,
 * which publish keeps equal to the latest PUBLISHED config.
 */
export function pickEditingSource(versions: readonly VersionSummary[]): EditingSource {
  const published = latest(versions, 'PUBLISHED');
  const draft = latest(versions, 'DRAFT');
  const usableDraft = draft && (!published || draft.versionNo > published.versionNo) ? draft : null;
  return {
    draft: usableDraft ? { id: usableDraft.id, versionNo: usableDraft.versionNo, updatedAt: usableDraft.updatedAt } : null,
    published: published ? { id: published.id, versionNo: published.versionNo } : null,
  };
}

/** Small top-bar status (Indonesian). */
export function describeVersionStatus(source: EditingSource): string {
  if (source.draft) return `Draft v${source.draft.versionNo} · belum ditayangkan`;
  if (source.published) return `Sesuai versi tayang v${source.published.versionNo}`;
  return 'Belum ada versi tayang';
}

export type StudioSaveStep =
  | 'createPackage'
  | 'createDraft'
  | 'saveDraft'
  | 'patchTemplateFields'
  | 'uploadAssets'
  | 'publishVersion'
  | 'setAvailable';

export interface PlanStudioSaveArgs {
  mode: 'create' | 'edit';
  isSuperAdmin: boolean;
  /** "Tayangkan" pressed (ignored for non-super-admins). */
  publish: boolean;
  /** Edit mode: a current DRAFT version exists. */
  hasDraft: boolean;
  /** Edit mode: non-config template fields (name) differ from the stored ones. */
  fieldsChanged: boolean;
  /** Edit mode: local assets not yet uploaded. */
  hasDirtyAssets: boolean;
  /** Template status is already AVAILABLE. */
  isAvailable: boolean;
}

/** Ordered requests for one save. Config only ever goes to a version (or the create package). */
export function planStudioSave(args: PlanStudioSaveArgs): StudioSaveStep[] {
  const publish = args.publish && args.isSuperAdmin;
  const publishSteps: StudioSaveStep[] = publish
    ? ['publishVersion', ...(args.isAvailable ? [] : (['setAvailable'] as StudioSaveStep[]))]
    : [];

  if (args.mode === 'create') {
    // The package carries config + assets; a new draft copies templates.config.
    return publish ? ['createPackage', 'createDraft', ...publishSteps] : ['createPackage'];
  }

  const steps: StudioSaveStep[] = [];
  if (!args.hasDraft) steps.push('createDraft');
  steps.push('saveDraft');
  if (args.fieldsChanged) steps.push('patchTemplateFields');
  if (args.hasDirtyAssets) steps.push('uploadAssets');
  return [...steps, ...publishSteps];
}

export const VERSION_CONFLICT_MESSAGE =
  'Draft ini sudah diubah di tab/perangkat lain. Muat ulang untuk melihat versi terbaru.';

/** 409 from PATCH /versions/:id when expectedUpdatedAt is stale. */
export function isVersionConflict(status: number, body: unknown): boolean {
  return (
    status === 409 &&
    typeof body === 'object' &&
    body !== null &&
    (body as { code?: unknown }).code === 'VERSION_CONFLICT'
  );
}

export function publishedToast(versionNo: number): string {
  return `Template ditayangkan (v${versionNo}). Acara baru memakai versi ini.`;
}
