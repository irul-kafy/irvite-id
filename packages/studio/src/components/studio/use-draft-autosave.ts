'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AUTOSAVE_DELAY_MS,
  autosaveOutcome,
  createAutosaveScheduler,
  shouldArmAutosave,
  shouldFlushOnUnmount,
  type AutosaveDecision,
  type AutosaveOutcome,
  type AutosaveResult,
  type AutosaveScheduler,
  type AutosaveState,
} from '../../utils/autosave';
import { shouldFlushOnVisibilityChange } from '../../utils/mobile-studio';

/** 401 anywhere in a save sequence: a manual save sends the user to /login, autosave only says so. */
export class UnauthorizedError extends Error {}

/** One autosave run: whether it may send anything, and how. */
export interface AutosaveRun {
  decision: AutosaveDecision;
  send(): Promise<AutosaveResult>;
}

export interface DraftAutosaveOptions {
  enabled: boolean;
  /** A manual save is running (React state; `savingRef` is set by the manual save itself). */
  saving: boolean;
  /** Something autosave can store differs from the last save. */
  dirty: boolean;
  /** False until the first edit: opening the studio is not an edit. */
  edited: boolean;
  /** A new value on every edit restarts the wait. */
  trigger: unknown;
  /** Reads the newest state (called after the wait, possibly after unmount). */
  prepare(flags: { saving: boolean; conflict: boolean }): AutosaveRun;
  onBanner(message: string): void;
}

/**
 * Saves the draft 2 s after the last edit, one request sequence at a time. What is saved, and
 * how, comes from `prepare`; this hook owns the timing, the single retry and the conflict stop.
 */
export function useDraftAutosave({ enabled, saving, dirty, edited, trigger, prepare, onBanner }: DraftAutosaveOptions) {
  const [autosaveState, setAutosaveStateRaw] = useState<AutosaveState>({ status: 'idle' });
  const autosaveStateRef = useRef<AutosaveState>(autosaveState);
  const savingRef = useRef(false);
  const conflictRef = useRef(false);
  const retryUsedRef = useRef(false);
  const schedulerRef = useRef<AutosaveScheduler | null>(null);
  // A save flushed on unmount still runs, but must not touch React state any more.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const setAutosaveState = useCallback((next: AutosaveState) => {
    autosaveStateRef.current = next;
    if (mountedRef.current) setAutosaveStateRaw(next);
  }, []);

  const runAutosave = async () => {
    if (!enabled) return;
    const { decision, send } = prepare({ saving: savingRef.current, conflict: conflictRef.current });
    if (decision.action === 'blocked') {
      setAutosaveState({ status: 'blocked', message: decision.reason });
      return;
    }
    if (decision.action === 'skip') return;

    setAutosaveState({ status: 'saving' });
    const retried = retryUsedRef.current;
    let outcome: AutosaveOutcome;
    try {
      const result = await send();
      if (!result.ok && !result.conflict) console.error('[studio] autosave failed', result.message);
      outcome = autosaveOutcome(result, retried);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) console.error('[studio] autosave failed', err);
      outcome = autosaveOutcome(err instanceof UnauthorizedError ? { unauthorized: true } : { thrown: true }, retried);
    }
    if (outcome.conflict) {
      // Same handling as the manual save: stop, never retry or overwrite the other tab's draft.
      conflictRef.current = true;
      schedulerRef.current?.cancel();
    }
    if (!mountedRef.current) return;
    if (outcome.banner) onBanner(outcome.banner);
    setAutosaveState(outcome.state);
    if (outcome.state.status === 'saved') retryUsedRef.current = false;
    if (outcome.retryInMs !== null) {
      retryUsedRef.current = true;
      schedulerRef.current?.retryLater(
        outcome.retryInMs,
        () =>
          mountedRef.current &&
          autosaveStateRef.current.status === 'error' &&
          !conflictRef.current &&
          !savingRef.current,
      );
    }
  };
  const runAutosaveRef = useRef(runAutosave);
  useEffect(() => {
    runAutosaveRef.current = runAutosave;
  });

  const getScheduler = useCallback(() => {
    if (!schedulerRef.current) {
      schedulerRef.current = createAutosaveScheduler({
        delayMs: AUTOSAVE_DELAY_MS,
        run: () => runAutosaveRef.current(),
      });
    }
    return schedulerRef.current;
  }, []);
  // Leaving the studio in-app (no beforeunload) with an edit still waiting: send it instead of dropping
  // it. The run re-checks everything (assets, validation, size) and no longer updates React state.
  useEffect(
    () => () => {
      const scheduler = schedulerRef.current;
      if (!scheduler) return;
      if (shouldFlushOnUnmount({ pending: true, saving: savingRef.current, conflict: conflictRef.current })) {
        scheduler.flushPendingNow();
      } else {
        scheduler.cancel();
      }
    },
    [],
  );

  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // Flush pending edits when mobile browsers background/switch apps (Tahap 4c).
  useEffect(() => {
    const flushNow = () => {
      if (
        !enabled ||
        !shouldFlushOnVisibilityChange({
          visibilityState: 'hidden',
          dirty: dirtyRef.current,
          saving: savingRef.current,
          conflict: conflictRef.current,
        })
      ) {
        return;
      }
      if (schedulerRef.current) {
        schedulerRef.current.flushPendingNow();
      } else {
        void runAutosaveRef.current();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
    };
  }, [enabled]);

  // Edit stopped for 2 s → save the draft. Re-armed when a manual save ends with newer edits.
  useEffect(() => {
    const arm = shouldArmAutosave({
      mode: enabled ? 'edit' : 'create',
      saving,
      configDirty: dirty,
      conflict: conflictRef.current,
      isOpenedSnapshot: !edited,
    });
    if (!arm) return;
    retryUsedRef.current = false;
    getScheduler().touch();
  }, [enabled, saving, dirty, edited, trigger, getScheduler]);

  return { autosaveState, setAutosaveState, savingRef, conflictRef, mountedRef, getScheduler };
}
