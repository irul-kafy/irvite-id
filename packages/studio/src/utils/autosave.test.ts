import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOSAVE_DELAY_MS,
  AUTOSAVE_DIRTY_ASSETS_REASON,
  AUTOSAVE_ERROR_LABEL,
  AUTOSAVE_NAME_REASON,
  AUTOSAVE_RETRY_MS,
  AUTOSAVE_SESSION_EXPIRED_MESSAGE,
  autosaveConfigDirty,
  autosaveLabel,
  autosaveOutcome,
  shouldArmAutosave,
  shouldFlushOnUnmount,
  snapshotAfterAutosave,
  autosaveSteps,
  createAutosaveScheduler,
  decideAutosave,
  displayAutosaveStatus,
  runAutosaveDraft,
  type AutosaveApi,
  type AutosaveDecisionArgs,
} from './autosave';
import { VERSION_CONFLICT_MESSAGE, type EditingDraft } from './studio-versions';

/** Manual clock: timers fire only when advance() passes their due time. */
function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { due: number; fn: () => void }>();
  return {
    setTimer: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { due: now + ms, fn });
      return id;
    },
    clearTimer: (id: unknown) => {
      timers.delete(id as number);
    },
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].due - b[1].due)) {
        if (t.due <= now) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    pending: () => timers.size,
  };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const tick = () => new Promise<void>((r) => setImmediate(r));

test('AUTOSAVE_DELAY_MS is two seconds', () => {
  assert.equal(AUTOSAVE_DELAY_MS, 2000);
});

test('scheduler: three touches within one second → one run two seconds after the last', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  timers.advance(400);
  s.touch();
  timers.advance(400);
  s.touch();
  timers.advance(1999);
  assert.equal(runs, 0);
  timers.advance(1);
  await tick();
  assert.equal(runs, 1);
  timers.advance(10_000);
  await tick();
  assert.equal(runs, 1);
});

test('scheduler: touch during a run → exactly one more run after it finishes, never parallel', async () => {
  const timers = fakeTimers();
  let active = 0;
  let maxActive = 0;
  let runs = 0;
  const gates: Array<ReturnType<typeof deferred>> = [];
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      const gate = deferred();
      gates.push(gate);
      await gate.promise;
      active -= 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  timers.advance(2000);
  await tick();
  assert.equal(runs, 1);
  assert.equal(s.isRunning(), true);

  // Several edits while the first run is in flight.
  s.touch();
  timers.advance(2000);
  s.touch();
  timers.advance(2000);
  await tick();
  assert.equal(runs, 1, 'no second run while the first is running');

  gates[0].resolve();
  await tick();
  await tick();
  assert.equal(runs, 2, 'one follow-up run');
  gates[1].resolve();
  await tick();
  await tick();
  assert.equal(runs, 2);
  assert.equal(maxActive, 1);
  assert.equal(s.isRunning(), false);
});

test('scheduler: flush runs the pending save right away and resolves when done', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  await s.flush();
  assert.equal(runs, 1);
  assert.equal(timers.pending(), 0);
  // Nothing pending: flush is a no-op.
  await s.flush();
  assert.equal(runs, 1);
});

test('scheduler: cancel drops the pending save', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  s.cancel();
  timers.advance(5000);
  await tick();
  assert.equal(runs, 0);
});

test('scheduler: settle cancels the pending save and waits for the running one, without a follow-up', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const gate = deferred();
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
      await gate.promise;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  timers.advance(2000);
  await tick();
  s.touch(); // would schedule a follow-up
  let settled = false;
  const p = s.settle().then(() => {
    settled = true;
  });
  await tick();
  assert.equal(settled, false, 'waits for the running save');
  gate.resolve();
  await p;
  assert.equal(settled, true);
  timers.advance(10_000);
  await tick();
  assert.equal(runs, 1, 'the follow-up was cancelled');
});

test('scheduler: a throwing run does not break later runs', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 10,
    run: async () => {
      runs += 1;
      if (runs === 1) throw new Error('boom');
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  await s.flush();
  s.touch();
  await s.flush();
  assert.equal(runs, 2);
});

const base: AutosaveDecisionArgs = {
  mode: 'edit',
  saving: false,
  conflict: false,
  snapshotChanged: true,
  validationError: null,
  sizeError: null,
  hasDirtyAssets: false,
};

test('decideAutosave: edit mode with a valid change → run', () => {
  assert.deepEqual(decideAutosave(base), { action: 'run' });
});

test('decideAutosave: create mode, manual save running, conflict or unchanged snapshot → skip', () => {
  assert.equal(decideAutosave({ ...base, mode: 'create' }).action, 'skip');
  assert.equal(decideAutosave({ ...base, saving: true }).action, 'skip');
  assert.equal(decideAutosave({ ...base, conflict: true }).action, 'skip');
  assert.equal(decideAutosave({ ...base, snapshotChanged: false }).action, 'skip');
});

test('decideAutosave: invalid config or over the size limit → blocked with the reason', () => {
  assert.deepEqual(decideAutosave({ ...base, validationError: 'Nama template wajib diisi' }), {
    action: 'blocked',
    reason: 'Nama template wajib diisi',
  });
  assert.deepEqual(decideAutosave({ ...base, sizeError: 'Desain terlalu besar' }), {
    action: 'blocked',
    reason: 'Desain terlalu besar',
  });
});

test('decideAutosave: assets not yet uploaded → blocked, save manually', () => {
  assert.deepEqual(decideAutosave({ ...base, hasDirtyAssets: true }), {
    action: 'blocked',
    reason: AUTOSAVE_DIRTY_ASSETS_REASON,
  });
  assert.equal(AUTOSAVE_DIRTY_ASSETS_REASON, 'ada aset belum diunggah, simpan manual');
});

test('autosaveSteps: only draft steps, never the name, uploads or publish', () => {
  assert.deepEqual(autosaveSteps({ hasDraft: true }), ['saveDraft']);
  assert.deepEqual(autosaveSteps({ hasDraft: false }), ['createDraft', 'saveDraft']);
});

test('autosaveLabel: Indonesian top-bar labels', () => {
  assert.equal(autosaveLabel({ status: 'idle' }), null);
  assert.equal(autosaveLabel({ status: 'pending' }), null);
  assert.equal(autosaveLabel({ status: 'saving' }), 'Menyimpan…');
  assert.equal(autosaveLabel({ status: 'saved' }), 'Tersimpan otomatis');
  assert.equal(autosaveLabel({ status: 'blocked', message: 'Nama template wajib diisi' }), 'Belum tersimpan: Nama template wajib diisi');
  assert.equal(autosaveLabel({ status: 'error' }), AUTOSAVE_ERROR_LABEL);
  assert.equal(AUTOSAVE_ERROR_LABEL, 'Gagal menyimpan, coba lagi');
  assert.equal(autosaveLabel({ status: 'error', message: VERSION_CONFLICT_MESSAGE }), VERSION_CONFLICT_MESSAGE);
});

const clean = { configDirty: false, nameDirty: false, hasDirtyAssets: false };

test('displayAutosaveStatus: a new edit after an autosave shows as pending', () => {
  const edited = { ...clean, configDirty: true };
  assert.deepEqual(displayAutosaveStatus({ status: 'saved' }, edited), { status: 'pending' });
  assert.deepEqual(displayAutosaveStatus({ status: 'idle' }, edited), { status: 'pending' });
  assert.deepEqual(displayAutosaveStatus({ status: 'saved' }, clean), { status: 'saved' });
  assert.deepEqual(displayAutosaveStatus({ status: 'blocked', message: 'x' }, edited), { status: 'blocked', message: 'x' });
});

// ── runAutosaveDraft ──

type Call = { url: string; method: string; body: Record<string, unknown> };

/** Fake versions API with one draft row and optimistic concurrency on updatedAt. */
function fakeServer(opts: { draft: EditingDraft | null; slowPatch?: Promise<void> }) {
  let row = opts.draft ? { ...opts.draft } : null;
  let stamp = 100;
  let inFlight = 0;
  let maxInFlight = 0;
  const calls: Call[] = [];
  const api: AutosaveApi = async (url, method, body) => {
    calls.push({ url, method, body: body as Record<string, unknown> });
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      if (method === 'POST' && url.endsWith('/versions/draft')) {
        row = { id: 'd1', versionNo: 2, updatedAt: `t${stamp++}` };
        return { ok: true, status: 201, data: { ...row } };
      }
      if (method === 'PATCH' && url.includes('/versions/')) {
        if (opts.slowPatch) await opts.slowPatch;
        const expected = (body as { expectedUpdatedAt?: string }).expectedUpdatedAt;
        if (!row || expected !== row.updatedAt) {
          return { ok: false, status: 409, data: { code: 'VERSION_CONFLICT' } };
        }
        row = { ...row, updatedAt: `t${stamp++}` };
        return { ok: true, status: 200, data: { updatedAt: row.updatedAt } };
      }
      return { ok: true, status: 200, data: {} };
    } finally {
      inFlight -= 1;
    }
  };
  return { api, calls, maxInFlight: () => maxInFlight, row: () => row };
}

const config = { layoutMode: 'blocks' } as unknown as Parameters<typeof runAutosaveDraft>[0]['config'];

test('runAutosaveDraft: existing draft → one PATCH with expectedUpdatedAt, returns the new updatedAt', async () => {
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 't1' } });
  const seen: EditingDraft[] = [];
  const result = await runAutosaveDraft({
    templateId: 'tpl',
    config,
    draft: { id: 'd1', versionNo: 2, updatedAt: 't1' },
    api: server.api,
    onDraft: (d) => seen.push(d),
  });
  assert.equal(result.ok, true);
  assert.equal(server.calls.length, 1);
  assert.equal(server.calls[0].method, 'PATCH');
  assert.equal(server.calls[0].url, '/api/templates/tpl/versions/d1');
  assert.equal(server.calls[0].body.expectedUpdatedAt, 't1');
  assert.equal(seen.at(-1)?.updatedAt, 't100');
});

test('runAutosaveDraft: no draft → creates one and saves it; never patches the template name', async () => {
  const server = fakeServer({ draft: null });
  const result = await runAutosaveDraft({
    templateId: 'tpl',
    config,
    draft: null,
    api: server.api,
    onDraft: () => {},
  });
  assert.equal(result.ok, true);
  assert.deepEqual(
    server.calls.map((c) => `${c.method} ${c.url}`),
    ['POST /api/templates/tpl/versions/draft', 'PATCH /api/templates/tpl/versions/d1'],
  );
});

test('runAutosaveDraft: 409 → conflict result with the manual-save message, no retry', async () => {
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 'other-tab' } });
  const result = await runAutosaveDraft({
    templateId: 'tpl',
    config,
    draft: { id: 'd1', versionNo: 2, updatedAt: 't1' },
    api: server.api,
    onDraft: () => {},
  });
  assert.deepEqual(result, { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE });
  assert.equal(server.calls.length, 1, 'no name patch and no retry after a conflict');
});

test('runAutosaveDraft: other HTTP failure → error result', async () => {
  const api: AutosaveApi = async () => ({ ok: false, status: 500, data: {} });
  const result = await runAutosaveDraft({
    templateId: 'tpl',
    config,
    draft: { id: 'd1', versionNo: 2, updatedAt: 't1' },
    api,
    onDraft: () => {},
  });
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.conflict, false);
});

test('Review Focus 2: blocked snapshot sends no request', async () => {
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 't1' } });
  const timers = fakeTimers();
  const statuses: string[] = [];
  const s = createAutosaveScheduler({
    delayMs: 2000,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    run: async () => {
      const decision = decideAutosave({ ...base, sizeError: 'Desain terlalu besar untuk disimpan (maks 256 KB).' });
      if (decision.action !== 'run') {
        statuses.push(decision.action);
        return;
      }
      await runAutosaveDraft({
        templateId: 'tpl', config, draft: server.row(), api: server.api, onDraft: () => {},
      });
    },
  });
  s.touch();
  await s.flush();
  assert.deepEqual(statuses, ['blocked']);
  assert.equal(server.calls.length, 0);
});

test('Review Focus 2: unchanged snapshot sends no request', async () => {
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 't1' } });
  const decision = decideAutosave({ ...base, snapshotChanged: false });
  if (decision.action === 'run') {
    await runAutosaveDraft({ templateId: 'tpl', config, draft: server.row(), api: server.api, onDraft: () => {} });
  }
  assert.equal(server.calls.length, 0);
});

test('Review Focus 1: manual save during an autosave waits for it and uses the fresh updatedAt (no parallel PATCH, no false 409)', async () => {
  const gate = deferred();
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 't1' }, slowPatch: gate.promise });
  // Shared "latest draft" ref, as the hook keeps it.
  const draftRef: { current: EditingDraft | null } = { current: { id: 'd1', versionNo: 2, updatedAt: 't1' } };
  const timers = fakeTimers();
  const s = createAutosaveScheduler({
    delayMs: 2000,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    run: async () => {
      await runAutosaveDraft({
        templateId: 'tpl',
        config,
        draft: draftRef.current,
        api: server.api,
        onDraft: (d) => {
          draftRef.current = d;
        },
      });
    },
  });
  s.touch();
  timers.advance(2000);
  await tick();
  assert.equal(s.isRunning(), true);

  // Manual save: settle first, then PATCH with the draft as it is AFTER the autosave.
  const manual = (async () => {
    await s.settle();
    const draft = draftRef.current!;
    return server.api(`/api/templates/tpl/versions/${draft.id}`, 'PATCH', { config, expectedUpdatedAt: draft.updatedAt });
  })();
  await tick();
  assert.equal(server.calls.length, 1, 'manual PATCH waits for the running autosave');
  gate.resolve();
  const res = await manual;
  assert.equal(res.ok, true, 'no false 409');
  assert.equal(server.calls.length, 2);
  assert.equal(server.calls[1].body.expectedUpdatedAt, 't100');
  assert.equal(server.maxInFlight(), 1);
});

test('topBarStatus: manual save wins, then the autosave label, then the save status', async () => {
  const { topBarStatus } = await import('../components/studio/studio-top-bar');
  assert.deepEqual(topBarStatus('saving', { status: 'blocked', message: 'x' }), { label: 'Menyimpan…', modifier: 'saving' });
  assert.deepEqual(topBarStatus('dirty', { status: 'saved' }), { label: 'Tersimpan otomatis', modifier: 'saved' });
  assert.deepEqual(topBarStatus('dirty', { status: 'blocked', message: AUTOSAVE_DIRTY_ASSETS_REASON }), {
    label: `Belum tersimpan: ${AUTOSAVE_DIRTY_ASSETS_REASON}`,
    modifier: 'blocked',
  });
  assert.deepEqual(topBarStatus('dirty', { status: 'pending' }), { label: 'Ada perubahan', modifier: 'dirty' });
  assert.deepEqual(topBarStatus('saved', undefined), { label: 'Tersimpan · baru saja', modifier: 'saved' });
});

// ── Review fixes (I1, I2, M1, M3–M6) ──

test('I1: POST /draft answering 409 VERSION_CONFLICT (another tab made the draft) → conflict, no PATCH', async () => {
  const calls: string[] = [];
  const api: AutosaveApi = async (url, method) => {
    calls.push(`${method} ${url}`);
    return { ok: false, status: 409, data: { code: 'VERSION_CONFLICT', message: 'Draf template ini sudah dibuat dari sesi lain.' } };
  };
  const result = await runAutosaveDraft({ templateId: 'tpl', config, draft: null, api, onDraft: () => {} });
  assert.deepEqual(result, { ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE });
  assert.deepEqual(calls, ['POST /api/templates/tpl/versions/draft']);
});

test('M2: the autosave PATCH carries autosave: true', async () => {
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 't1' } });
  await runAutosaveDraft({ templateId: 'tpl', config, draft: server.row(), api: server.api, onDraft: () => {} });
  assert.equal(server.calls[0].body.autosave, true);
});

test('I2 scenario A: saved + an asset only in the browser → blocked with the dirty-assets reason, never "Tersimpan otomatis"', () => {
  const shown = displayAutosaveStatus({ status: 'saved' }, { ...clean, hasDirtyAssets: true });
  assert.deepEqual(shown, { status: 'blocked', message: AUTOSAVE_DIRTY_ASSETS_REASON });
  assert.notEqual(autosaveLabel(shown), 'Tersimpan otomatis');
  assert.deepEqual(displayAutosaveStatus({ status: 'idle' }, { ...clean, hasDirtyAssets: true }), {
    status: 'blocked',
    message: AUTOSAVE_DIRTY_ASSETS_REASON,
  });
});

test('I2 scenario B: undo back to the saved state clears a stale blocked / error / pending label', () => {
  assert.deepEqual(displayAutosaveStatus({ status: 'blocked', message: 'Nama template wajib diisi' }, clean), { status: 'idle' });
  assert.deepEqual(displayAutosaveStatus({ status: 'error' }, clean), { status: 'idle' });
  assert.deepEqual(displayAutosaveStatus({ status: 'pending' }, clean), { status: 'idle' });
  assert.deepEqual(displayAutosaveStatus({ status: 'error', message: AUTOSAVE_SESSION_EXPIRED_MESSAGE }, clean), { status: 'idle' });
});

test('I2: a version conflict stays visible even when nothing is dirty', () => {
  const conflict = { status: 'error' as const, message: VERSION_CONFLICT_MESSAGE };
  assert.deepEqual(displayAutosaveStatus(conflict, clean), conflict);
  assert.deepEqual(displayAutosaveStatus(conflict, { configDirty: true, nameDirty: true, hasDirtyAssets: true }), conflict);
});

test('M3: a name-only change is not autosaved and says so', () => {
  const base = { name: 'Lama', config: { layoutMode: 'blocks' } } as never;
  const renamed = { name: 'Baru', config: { layoutMode: 'blocks' } } as never;
  assert.equal(autosaveConfigDirty(base, renamed), false);
  assert.deepEqual(displayAutosaveStatus({ status: 'saved' }, { ...clean, nameDirty: true }), {
    status: 'blocked',
    message: AUTOSAVE_NAME_REASON,
  });
  const edited = { name: 'Baru', config: { layoutMode: 'blocks', x: 1 } } as never;
  assert.equal(autosaveConfigDirty(base, edited), true);
  // After the autosave the name is still the old saved one, so it stays dirty for the manual save.
  assert.deepEqual(snapshotAfterAutosave(base, edited), { name: 'Lama', config: { layoutMode: 'blocks', x: 1 } });
});

test('M1: shouldArmAutosave only for a real design edit in edit mode', () => {
  const arm = { mode: 'edit' as const, saving: false, configDirty: true, conflict: false, isOpenedSnapshot: false };
  assert.equal(shouldArmAutosave(arm), true);
  assert.equal(shouldArmAutosave({ ...arm, mode: 'create' }), false);
  assert.equal(shouldArmAutosave({ ...arm, saving: true }), false);
  assert.equal(shouldArmAutosave({ ...arm, configDirty: false }), false);
  assert.equal(shouldArmAutosave({ ...arm, conflict: true }), false, '409 turns autosave off for the session');
  assert.equal(shouldArmAutosave({ ...arm, isOpenedSnapshot: true }), false, 'a legacy conversion on open is not an edit');
});

test('M1/M5/M6: autosaveOutcome maps each result', () => {
  assert.deepEqual(autosaveOutcome({ ok: true }, false), { state: { status: 'saved' }, conflict: false, banner: null, retryInMs: null });
  assert.deepEqual(autosaveOutcome({ ok: false, conflict: true, message: VERSION_CONFLICT_MESSAGE }, false), {
    state: { status: 'error', message: VERSION_CONFLICT_MESSAGE },
    conflict: true,
    banner: VERSION_CONFLICT_MESSAGE,
    retryInMs: null,
  });
  assert.equal(autosaveOutcome({ ok: false, conflict: false, message: 'x' }, false).retryInMs, AUTOSAVE_RETRY_MS);
  assert.equal(AUTOSAVE_RETRY_MS, 10_000);
  assert.equal(autosaveOutcome({ ok: false, conflict: false, message: 'x' }, true).retryInMs, null, 'only one retry');
  assert.equal(autosaveOutcome({ thrown: true }, false).retryInMs, AUTOSAVE_RETRY_MS);
  const expired = autosaveOutcome({ unauthorized: true }, false);
  assert.deepEqual(expired.state, { status: 'error', message: AUTOSAVE_SESSION_EXPIRED_MESSAGE });
  assert.equal(expired.retryInMs, null);
  assert.equal(AUTOSAVE_SESSION_EXPIRED_MESSAGE, 'Sesi berakhir. Buka halaman masuk di tab baru, lalu simpan lagi.');
});

test('M5: retryLater runs once after the delay when the guard still holds', async () => {
  const timers = fakeTimers();
  let runs = 0;
  let stillError = true;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.retryLater(AUTOSAVE_RETRY_MS, () => stillError);
  timers.advance(9_999);
  await tick();
  assert.equal(runs, 0);
  timers.advance(1);
  await s.flush();
  assert.equal(runs, 1);

  stillError = false;
  s.retryLater(AUTOSAVE_RETRY_MS, () => stillError);
  timers.advance(AUTOSAVE_RETRY_MS);
  await tick();
  assert.equal(runs, 1, 'no retry once the status is no longer error');
});

test('M5: an edit replaces a pending retry with the normal debounce', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.retryLater(AUTOSAVE_RETRY_MS, () => true);
  s.touch();
  assert.equal(timers.pending(), 1);
  timers.advance(2000);
  await tick();
  assert.equal(runs, 1);
  timers.advance(AUTOSAVE_RETRY_MS);
  await tick();
  assert.equal(runs, 1);
  // retryLater does not override an armed debounce either.
  s.touch();
  s.retryLater(AUTOSAVE_RETRY_MS, () => true);
  assert.equal(timers.pending(), 1);
});

test('M4: flushPendingNow starts a pending save without waiting; nothing pending → false', async () => {
  const timers = fakeTimers();
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  assert.equal(s.flushPendingNow(), false);
  s.touch();
  assert.equal(s.flushPendingNow(), true);
  assert.equal(timers.pending(), 0);
  await tick();
  assert.equal(runs, 1);
});

test('M4: flushPendingNow during a run queues exactly one follow-up (never two PATCHes in flight)', async () => {
  const timers = fakeTimers();
  const gate = deferred();
  let inFlight = 0;
  let maxInFlight = 0;
  let runs = 0;
  const s = createAutosaveScheduler({
    delayMs: 2000,
    run: async () => {
      runs += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (runs === 1) await gate.promise;
      inFlight -= 1;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  s.touch();
  timers.advance(2000);
  s.touch();
  assert.equal(s.flushPendingNow(), true);
  gate.resolve();
  await s.flush();
  assert.equal(runs, 2);
  assert.equal(maxInFlight, 1);
});

test('M4: shouldFlushOnUnmount', () => {
  assert.equal(shouldFlushOnUnmount({ pending: true, saving: false, conflict: false }), true);
  assert.equal(shouldFlushOnUnmount({ pending: false, saving: false, conflict: false }), false);
  assert.equal(shouldFlushOnUnmount({ pending: true, saving: true, conflict: false }), false);
  assert.equal(shouldFlushOnUnmount({ pending: true, saving: false, conflict: true }), false);
});
