/**
 * Studio draft autosave (Fase C2). Pure parts only: the debounce scheduler, the decision whether a
 * run may send anything, and the draft request sequence. The hook wires them to React state.
 *
 * Autosave never uploads assets and never publishes: it runs the edit-mode draft steps of
 * planStudioSave (createDraft, saveDraft, patchTemplateFields) and nothing else.
 */
import type { TemplateConfigV1 } from './template-studio-model';
import {
  VERSION_CONFLICT_MESSAGE,
  isVersionConflict,
  planStudioSave,
  type EditingDraft,
  type StudioSaveStep,
} from './studio-versions';
import { friendlyPackageError } from './package-assets';

export const AUTOSAVE_DELAY_MS = 2000;

export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'blocked' | 'error';

export interface AutosaveState {
  status: AutosaveStatus;
  /** blocked: the reason; error: a specific message (e.g. the version conflict). */
  message?: string;
}

export const AUTOSAVE_DIRTY_ASSETS_REASON = 'ada aset belum diunggah, simpan manual';
export const AUTOSAVE_ERROR_LABEL = 'Gagal menyimpan, coba lagi';
export const AUTOSAVE_SAVED_LABEL = 'Tersimpan otomatis';
export const AUTOSAVE_SAVING_LABEL = 'Menyimpan…';

/** Top-bar label, or null to fall back to the regular save status. */
export function autosaveLabel(state: AutosaveState): string | null {
  switch (state.status) {
    case 'saving':
      return AUTOSAVE_SAVING_LABEL;
    case 'saved':
      return AUTOSAVE_SAVED_LABEL;
    case 'blocked':
      return `Belum tersimpan: ${state.message ?? ''}`.trim();
    case 'error':
      return state.message ?? AUTOSAVE_ERROR_LABEL;
    default:
      return null;
  }
}

/** An edit after the last run (or before the first) shows as pending until the next run decides. */
export function displayAutosaveStatus(state: AutosaveState, snapshotDirty: boolean): AutosaveState {
  if (snapshotDirty && (state.status === 'idle' || state.status === 'saved')) return { status: 'pending' };
  return state;
}

// ── Decision ──

export interface AutosaveDecisionArgs {
  mode: 'create' | 'edit';
  /** A manual save or publish is running. */
  saving: boolean;
  /** A 409 stopped autosave; only a reload (or a manual save) moves on. */
  conflict: boolean;
  /** The snapshot differs from the last saved one. */
  snapshotChanged: boolean;
  validationError: string | null;
  sizeError: string | null;
  /** Local assets not yet uploaded (only the manual save uploads them). */
  hasDirtyAssets: boolean;
}

export type AutosaveDecision = { action: 'run' } | { action: 'skip' } | { action: 'blocked'; reason: string };

export function decideAutosave(args: AutosaveDecisionArgs): AutosaveDecision {
  if (args.mode !== 'edit' || args.saving || args.conflict || !args.snapshotChanged) return { action: 'skip' };
  // The config may point at an asset order that is only on this device: saving it would leave the
  // draft referencing a missing file, so the user saves manually (which uploads the asset too).
  if (args.hasDirtyAssets) return { action: 'blocked', reason: AUTOSAVE_DIRTY_ASSETS_REASON };
  if (args.validationError) return { action: 'blocked', reason: args.validationError };
  if (args.sizeError) return { action: 'blocked', reason: args.sizeError };
  return { action: 'run' };
}

/** The draft steps of planStudioSave: never uploadAssets, publishVersion or setAvailable. */
export function autosaveSteps(args: { hasDraft: boolean; nameChanged: boolean }): StudioSaveStep[] {
  const allowed: ReadonlySet<StudioSaveStep> = new Set(['createDraft', 'saveDraft', 'patchTemplateFields']);
  return planStudioSave({
    mode: 'edit',
    isSuperAdmin: false,
    publish: false,
    hasDraft: args.hasDraft,
    fieldsChanged: args.nameChanged,
    hasDirtyAssets: false,
    isAvailable: false,
  }).filter((step) => allowed.has(step));
}

// ── Draft request sequence ──

/** Same contract as the hook's callApi: resolves on HTTP errors, may throw on 401. */
export type AutosaveApi = (
  url: string,
  method: 'POST' | 'PATCH',
  body: unknown,
) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

export type AutosaveResult = { ok: true } | { ok: false; conflict: boolean; message: string };

export interface RunAutosaveDraftArgs {
  templateId: string;
  config: TemplateConfigV1;
  name: string;
  nameChanged: boolean;
  draft: EditingDraft | null;
  api: AutosaveApi;
  /** Called as soon as the draft row changes (created or saved), so a later save uses it. */
  onDraft: (draft: EditingDraft) => void;
}

function versionsUrl(templateId: string, suffix = ''): string {
  return `/api/templates/${encodeURIComponent(templateId)}/versions${suffix}`;
}

export async function runAutosaveDraft(args: RunAutosaveDraftArgs): Promise<AutosaveResult> {
  const { templateId, api } = args;
  let draft = args.draft;
  for (const step of autosaveSteps({ hasDraft: draft !== null, nameChanged: args.nameChanged })) {
    if (step === 'createDraft') {
      const res = await api(versionsUrl(templateId, '/draft'), 'POST', {});
      if (!res.ok) {
        return { ok: false, conflict: false, message: friendlyPackageError(res.data.message, AUTOSAVE_ERROR_LABEL) };
      }
      draft = { id: String(res.data.id), versionNo: Number(res.data.versionNo), updatedAt: String(res.data.updatedAt) };
      args.onDraft(draft);
    } else if (step === 'saveDraft') {
      if (!draft) return { ok: false, conflict: false, message: AUTOSAVE_ERROR_LABEL };
      const res = await api(versionsUrl(templateId, `/${draft.id}`), 'PATCH', {
        config: args.config,
        expectedUpdatedAt: draft.updatedAt,
      });
      if (isVersionConflict(res.status, res.data)) {
        return { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE };
      }
      if (!res.ok) {
        return { ok: false, conflict: false, message: friendlyPackageError(res.data.message, AUTOSAVE_ERROR_LABEL) };
      }
      draft = { ...draft, updatedAt: String(res.data.updatedAt) };
      args.onDraft(draft);
    } else if (step === 'patchTemplateFields') {
      const res = await api(`/api/templates/${encodeURIComponent(templateId)}`, 'PATCH', { name: args.name });
      if (!res.ok) {
        return { ok: false, conflict: false, message: friendlyPackageError(res.data.message, AUTOSAVE_ERROR_LABEL) };
      }
    }
  }
  return { ok: true };
}

// ── Scheduler ──

export interface AutosaveSchedulerOptions {
  delayMs: number;
  /** Must handle its own errors; a throw is swallowed so later runs still happen. */
  run: () => Promise<void>;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export interface AutosaveScheduler {
  /** An edit happened: (re)start the debounce. */
  touch(): void;
  /** Run the pending save now; resolves when no run is left. */
  flush(): Promise<void>;
  /** Drop the pending save (a running one finishes). */
  cancel(): void;
  /** cancel(), then wait for a running save: what a manual save does before its own requests. */
  settle(): Promise<void>;
  isRunning(): boolean;
}

/**
 * Debounced, single-flight runner: run() never overlaps itself, and edits made while it runs
 * collapse into exactly one follow-up run after it finishes.
 */
export function createAutosaveScheduler(opts: AutosaveSchedulerOptions): AutosaveScheduler {
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let timer: unknown = null;
  let running: Promise<void> | null = null;
  let again = false;

  const clearPending = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const start = () => {
    if (running) {
      again = true;
      return;
    }
    again = false;
    running = (async () => {
      try {
        await opts.run();
      } catch {
        // run() reports its own errors; keep the scheduler alive.
      } finally {
        running = null;
        if (again && timer === null) start();
      }
    })();
  };

  const idle = async () => {
    while (running) await running;
  };

  return {
    touch() {
      clearPending();
      timer = setTimer(() => {
        timer = null;
        start();
      }, opts.delayMs);
    },
    async flush() {
      const hadPending = timer !== null;
      clearPending();
      if (hadPending) start();
      await idle();
    },
    cancel() {
      clearPending();
      again = false;
    },
    async settle() {
      clearPending();
      again = false;
      await idle();
    },
    isRunning: () => running !== null,
  };
}
