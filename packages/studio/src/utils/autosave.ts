/**
 * Studio draft autosave (Fase C2). Pure parts only: the debounce scheduler, the decision whether a
 * run may send anything, and the draft request sequence. The hook wires them to React state.
 *
 * Autosave never uploads assets, never renames the template and never publishes: it runs the
 * edit-mode draft steps of planStudioSave (createDraft, saveDraft) and nothing else. The template
 * name is not versioned (it changes the live catalog at once), so it waits for the manual save.
 */
import { isEditorDirty, type EditorSnapshot, type TemplateConfigV1 } from './template-studio-model';
import {
  VERSION_CONFLICT_MESSAGE,
  isVersionConflict,
  planStudioSave,
  type EditingDraft,
  type StudioSaveStep,
} from './studio-versions';
import { friendlyPackageError } from './package-assets';

export const AUTOSAVE_DELAY_MS = 2000;
/** One automatic retry after a non-conflict failure. */
export const AUTOSAVE_RETRY_MS = 10_000;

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
export const AUTOSAVE_NAME_REASON = 'nama template disimpan lewat tombol Simpan';
export const AUTOSAVE_SESSION_EXPIRED_MESSAGE = 'Sesi berakhir. Buka halaman masuk di tab baru, lalu simpan lagi.';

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

export interface AutosaveDirtiness {
  /** The design (config) differs from the last saved one: autosave will pick it up. */
  configDirty: boolean;
  /** The template name differs: only the manual save stores it. */
  nameDirty: boolean;
  /** Local assets not yet uploaded: only the manual save uploads them. */
  hasDirtyAssets: boolean;
}

/**
 * What the top bar shows. Never "Tersimpan otomatis" while something is still only in this browser,
 * and no stale "Belum tersimpan" / error label once nothing is left to save (undo back to saved).
 * A conflict stays visible: autosave is off until reload.
 */
export function displayAutosaveStatus(state: AutosaveState, dirt: AutosaveDirtiness): AutosaveState {
  const conflict = state.status === 'error' && state.message === VERSION_CONFLICT_MESSAGE;
  if (conflict || state.status === 'saving') return state;
  if (dirt.configDirty) return state.status === 'idle' || state.status === 'saved' ? { status: 'pending' } : state;
  // The design is saved; what is left only the manual save can store.
  if (dirt.hasDirtyAssets) return { status: 'blocked', message: AUTOSAVE_DIRTY_ASSETS_REASON };
  if (dirt.nameDirty) return { status: 'blocked', message: AUTOSAVE_NAME_REASON };
  // Nothing left to save.
  if (state.status === 'blocked' || state.status === 'error' || state.status === 'pending') return { status: 'idle' };
  return state;
}

/** Config-only comparison: a name change alone never triggers (or counts for) an autosave. */
export function autosaveConfigDirty(base: EditorSnapshot, snapshot: EditorSnapshot): boolean {
  return isEditorDirty({ name: base.name, config: base.config }, { name: base.name, config: snapshot.config });
}

/** The new "last saved" snapshot after an autosave: the config it sent, the name still unsaved. */
export function snapshotAfterAutosave(base: EditorSnapshot, sent: EditorSnapshot): EditorSnapshot {
  return { ...sent, name: base.name };
}

/** Whether an edit (re)arms the 2 s timer. Opening the studio (incl. legacy conversion) is not an edit. */
export function shouldArmAutosave(args: {
  mode: 'create' | 'edit';
  saving: boolean;
  configDirty: boolean;
  conflict: boolean;
  isOpenedSnapshot: boolean;
}): boolean {
  return args.mode === 'edit' && !args.saving && args.configDirty && !args.conflict && !args.isOpenedSnapshot;
}

/** On unmount (in-app navigation) a pending save is sent instead of dropped, unless something blocks it. */
export function shouldFlushOnUnmount(args: { pending: boolean; saving: boolean; conflict: boolean }): boolean {
  return args.pending && !args.saving && !args.conflict;
}

export interface AutosaveOutcome {
  state: AutosaveState;
  /** Turn autosave off for the session (409). */
  conflict: boolean;
  /** Also show this in the studio's error banner. */
  banner: string | null;
  /** Schedule the one automatic retry after this many ms (null: none). */
  retryInMs: number | null;
}

/**
 * How one autosave run ends. `retried`: this failure comes from the automatic retry already, so
 * there is no second one (the next edit or a manual save tries again).
 */
export function autosaveOutcome(
  result: AutosaveResult | { unauthorized: true } | { thrown: true },
  retried: boolean,
): AutosaveOutcome {
  if ('unauthorized' in result) {
    // No redirect: a client-side navigation to /login would drop the unsaved work.
    return { state: { status: 'error', message: AUTOSAVE_SESSION_EXPIRED_MESSAGE }, conflict: false, banner: null, retryInMs: null };
  }
  if ('ok' in result && result.ok) {
    return { state: { status: 'saved' }, conflict: false, banner: null, retryInMs: null };
  }
  if ('conflict' in result && result.conflict) {
    return { state: { status: 'error', message: result.message }, conflict: true, banner: result.message, retryInMs: null };
  }
  return { state: { status: 'error' }, conflict: false, banner: null, retryInMs: retried ? null : AUTOSAVE_RETRY_MS };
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

/** The draft steps of planStudioSave: never patchTemplateFields, uploadAssets, publishVersion or setAvailable. */
export function autosaveSteps(args: { hasDraft: boolean }): StudioSaveStep[] {
  const allowed: ReadonlySet<StudioSaveStep> = new Set(['createDraft', 'saveDraft']);
  return planStudioSave({
    mode: 'edit',
    isSuperAdmin: false,
    publish: false,
    hasDraft: args.hasDraft,
    fieldsChanged: false,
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
  for (const step of autosaveSteps({ hasDraft: draft !== null })) {
    if (step === 'createDraft') {
      const res = await api(versionsUrl(templateId, '/draft'), 'POST', {});
      // Another tab already started the draft: same handling as a stale PATCH, never a second draft.
      if (isVersionConflict(res.status, res.data)) {
        return { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE };
      }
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
        // Lets the API coalesce the activity-log row (one per draft per 10 minutes).
        autosave: true,
      });
      if (isVersionConflict(res.status, res.data)) {
        return { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE };
      }
      if (!res.ok) {
        return { ok: false, conflict: false, message: friendlyPackageError(res.data.message, AUTOSAVE_ERROR_LABEL) };
      }
      draft = { ...draft, updatedAt: String(res.data.updatedAt) };
      args.onDraft(draft);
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
  /** Start the pending save now without waiting (unmount); returns whether one was pending. */
  flushPendingNow(): boolean;
  /** Schedule one run after ms unless an edit already armed the timer; skipped if guard() is false then. */
  retryLater(ms: number, guard: () => boolean): void;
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
    flushPendingNow() {
      const hadPending = timer !== null;
      clearPending();
      if (hadPending) start();
      return hadPending;
    },
    retryLater(ms: number, guard: () => boolean) {
      if (timer !== null) return;
      timer = setTimer(() => {
        timer = null;
        if (guard()) start();
      }, ms);
    },
    async settle() {
      clearPending();
      again = false;
      await idle();
    },
    isRunning: () => running !== null,
  };
}
