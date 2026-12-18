import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOSAVE_DELAY_MS,
  AUTOSAVE_DIRTY_ASSETS_REASON,
  AUTOSAVE_ERROR_LABEL,
  autosaveLabel,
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

test('autosaveSteps: only draft steps, never uploads or publish', () => {
  assert.deepEqual(autosaveSteps({ hasDraft: true, nameChanged: false }), ['saveDraft']);
  assert.deepEqual(autosaveSteps({ hasDraft: false, nameChanged: true }), [
    'createDraft',
    'saveDraft',
    'patchTemplateFields',
  ]);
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

test('displayAutosaveStatus: a new edit after an autosave shows as pending', () => {
  assert.deepEqual(displayAutosaveStatus({ status: 'saved' }, true), { status: 'pending' });
  assert.deepEqual(displayAutosaveStatus({ status: 'idle' }, true), { status: 'pending' });
  assert.deepEqual(displayAutosaveStatus({ status: 'saved' }, false), { status: 'saved' });
  assert.deepEqual(displayAutosaveStatus({ status: 'blocked', message: 'x' }, true), { status: 'blocked', message: 'x' });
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
    name: 'Nama',
    nameChanged: false,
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

test('runAutosaveDraft: no draft → creates one, saves it, and patches the name when it changed', async () => {
  const server = fakeServer({ draft: null });
  const result = await runAutosaveDraft({
    templateId: 'tpl',
    config,
    name: 'Baru',
    nameChanged: true,
    draft: null,
    api: server.api,
    onDraft: () => {},
  });
  assert.equal(result.ok, true);
  assert.deepEqual(
    server.calls.map((c) => `${c.method} ${c.url}`),
    ['POST /api/templates/tpl/versions/draft', 'PATCH /api/templates/tpl/versions/d1', 'PATCH /api/templates/tpl'],
  );
  assert.deepEqual(server.calls[2].body, { name: 'Baru' });
});

test('runAutosaveDraft: 409 → conflict result with the manual-save message, no retry', async () => {
  const server = fakeServer({ draft: { id: 'd1', versionNo: 2, updatedAt: 'other-tab' } });
  const result = await runAutosaveDraft({
    templateId: 'tpl',
    config,
    name: 'Nama',
    nameChanged: true,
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
    name: 'Nama',
    nameChanged: false,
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
        templateId: 'tpl', config, name: 'n', nameChanged: false, draft: server.row(), api: server.api, onDraft: () => {},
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
    await runAutosaveDraft({ templateId: 'tpl', config, name: 'n', nameChanged: false, draft: server.row(), api: server.api, onDraft: () => {} });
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
        name: 'n',
        nameChanged: false,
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
