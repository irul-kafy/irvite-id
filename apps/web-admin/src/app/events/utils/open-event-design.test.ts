import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openEventDesign } from './open-event-design';

const version = (id: string, versionNo: number, extra = {}) => ({
  id,
  versionNo,
  updatedAt: `t-${id}`,
  publishedAt: null,
  config: { from: id },
  assets: [{ id: `a-${id}`, slot: 'image', order: 0, mimeType: 'image/webp' }],
  ...extra,
});
const view = (extra = {}) => ({
  eventStatus: 'PUBLISHED',
  lock: null,
  origin: { kind: 'template', templateId: 't', templateName: 'Senja' },
  originDesign: null,
  published: null,
  draft: null,
  legacy: null,
  ...extra,
});

type Answer = { status?: number; body?: unknown };
function server(answers: Record<string, Answer | Answer[]>) {
  const calls: string[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    calls.push(key);
    const known = answers[key];
    const answer = Array.isArray(known) ? (known.shift() ?? {}) : known;
    if (!answer) throw new Error(`unexpected ${key}`);
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  };
  return { calls, fetchFn };
}
const ON = { 'GET /api/studio-config': { body: { templateStudioV2: true } } };
const DESIGN = 'GET /api/events/e1/design';
const DRAFT = 'POST /api/events/e1/design/draft';

test('an event with its own design opens without writing anything', async () => {
  const { calls, fetchFn } = server({ ...ON, [DESIGN]: { body: view({ published: version('p', 2) }) } });
  const opened = await openEventDesign('e1', fetchFn);
  assert.equal(opened.status, 'ok');
  assert.ok(opened.status === 'ok');
  assert.deepEqual(opened.initialData.config, { from: 'p' });
  assert.deepEqual(opened.initialData.versions, { draft: null, published: { id: 'p', versionNo: 2 } });
  assert.equal(calls.some((c) => c.startsWith('POST')), false);
});

test('the draft is what the studio opens when there is one', async () => {
  const { fetchFn } = server({
    ...ON,
    [DESIGN]: { body: view({ published: version('p', 2), draft: version('d', 3, { changed: true }) }) },
  });
  const opened = await openEventDesign('e1', fetchFn);
  assert.ok(opened.status === 'ok');
  assert.deepEqual(opened.initialData.config, { from: 'd' });
  assert.equal(opened.initialData.assets?.[0].id, 'a-d');
  assert.deepEqual(opened.initialData.versions?.draft, { id: 'd', versionNo: 3, updatedAt: 't-d' });
});

test('an older event gets its own copy first; another tab doing the same is fine', async () => {
  for (const answer of [{ status: 201 }, { status: 409, body: { code: 'VERSION_CONFLICT' } }]) {
    const { calls, fetchFn } = server({
      ...ON,
      [DESIGN]: [
        { body: view({ legacy: { config: {}, assets: [] } }) },
        { body: view({ published: version('p', 1), draft: version('d', 2, { changed: false }) }) },
      ],
      [DRAFT]: answer,
    });
    const opened = await openEventDesign('e1', fetchFn);
    assert.ok(opened.status === 'ok');
    assert.equal(opened.initialData.versions?.draft?.id, 'd');
    assert.equal(calls.filter((c) => c === DRAFT).length, 1);
  }
});

test('a locked event, the studio switch and a foreign event are refused in plain words', async (t) => {
  t.mock.method(console, 'error', () => {});
  const refused = async (answers: Record<string, Answer>) => {
    const { calls, fetchFn } = server({ ...ON, ...answers });
    const opened = await openEventDesign('e1', fetchFn);
    assert.equal(calls.includes(DRAFT), false);
    assert.ok(opened.status === 'refused');
    return opened.message;
  };
  assert.match(await refused({ [DESIGN]: { body: view({ lock: 'ARCHIVED' }) } }), /diarsipkan/);
  assert.match(await refused({ [DESIGN]: { body: view({ lock: 'CODED_TEMPLATE' }) } }), /tidak bisa diedit di studio/);
  assert.match(await refused({ ...ON, [DESIGN]: { body: view() } }), /belum punya desain.*Ganti desain/);
  assert.match(await refused({ [DESIGN]: { status: 404 } }), /tidak ditemukan/);
  assert.match(await refused({ [DESIGN]: { status: 500 } }), /gagal dimuat/);
  assert.match(
    await refused({ 'GET /api/studio-config': { body: { templateStudioV2: false } }, [DESIGN]: { body: view() } }),
    /dimatikan/,
  );
});

test('a lost session goes to the login page, a lost connection says so', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.deepEqual(await openEventDesign('e1', server({ ...ON, [DESIGN]: { status: 401 } }).fetchFn), {
    status: 'unauthorized',
  });
  const offline = await openEventDesign('e1', async () => {
    throw new TypeError('Failed to fetch');
  });
  assert.ok(offline.status === 'refused');
  assert.match(offline.message, /Koneksi/);
});

test('the studio also gets the design this one started from', async () => {
  const source = { kind: 'template', templateId: 'k', templateName: 'Kebun Pagi' };
  const originDesign = { config: { from: 'awal' }, assets: [] };
  const open = async (extra: object) => {
    const { fetchFn } = server({ ...ON, [DESIGN]: { body: view({ published: version('p', 1), ...extra }) } });
    const opened = await openEventDesign('e1', fetchFn);
    assert.ok(opened.status === 'ok');
    return opened.initialData.origin;
  };
  assert.deepEqual(await open({ originDesign }), { name: 'Senja', ...originDesign });
  assert.deepEqual(await open({ originDesign, draft: version('d', 2, { changed: true, source }) }), { name: 'Kebun Pagi', ...originDesign });
  assert.equal(await open({}), null);
});
