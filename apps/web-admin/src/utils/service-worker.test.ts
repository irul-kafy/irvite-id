import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://admin.example.test';
const PAGE = '/events/1/scanner';
const CHUNK = '/_next/static/chunks/app-abc123.js';

type FakeRequest = { url: string; method: string; mode: string };
type Network = (url: string) => Promise<Response>;

function setup(saved: Record<string, string>, network: Network) {
  const store = new Map(Object.entries(saved).map(([path, body]) => [ORIGIN + path, body]));
  const fetched: string[] = [];
  const timers: Array<() => void> = [];
  const listeners: Record<string, (event: unknown) => void> = {};
  const toUrl = (key: string | FakeRequest) =>
    new URL(typeof key === 'string' ? key : key.url, ORIGIN).href;
  const match = async (key: string | FakeRequest) => {
    const body = store.get(toUrl(key));
    return body === undefined ? undefined : new Response(body);
  };
  const cache = {
    match,
    addAll: async () => {},
    put: async (key: string | FakeRequest, res: Response) => {
      store.set(toUrl(key), await res.text());
    },
  };
  const fetchFake = (request: FakeRequest) => {
    fetched.push(request.url);
    return network(request.url);
  };
  vm.runInNewContext(SOURCE, {
    URL,
    Response,
    Promise,
    fetch: fetchFake,
    caches: { open: async () => cache, match, keys: async () => [], delete: async () => true },
    setTimeout: (fn: () => void) => timers.push(fn),
    clearTimeout: () => {},
    self: {
      location: new URL(ORIGIN + '/sw.js'),
      addEventListener: (type: string, fn: (event: unknown) => void) => (listeners[type] = fn),
      skipWaiting: () => {},
      clients: { claim: () => {} },
    },
  });

  function request(url: string, mode = 'navigate', method = 'GET') {
    let response: Promise<Response> | undefined;
    const pending: Promise<unknown>[] = [];
    listeners.fetch({
      request: { url: new URL(url, ORIGIN).href, method, mode },
      respondWith: (value: Promise<Response>) => (response = Promise.resolve(value)),
      waitUntil: (value: Promise<unknown>) => pending.push(value),
    });
    return { response, settle: () => Promise.all(pending) };
  }
  return { store, fetched, timers, request };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const offline: Network = () => Promise.reject(new TypeError('Failed to fetch'));

test('halaman yang pernah dibuka langsung menampilkan versi server terbaru', async () => {
  const sw = setup({ [PAGE]: 'versi lama' }, async () => new Response('versi baru'));
  const { response, settle } = sw.request(PAGE);
  assert.equal(await (await response!).text(), 'versi baru');
  await settle();
  assert.equal(sw.store.get(ORIGIN + PAGE), 'versi baru');
});

test('data navigasi Next (RSC) juga memakai versi server terbaru', async () => {
  const url = `${PAGE}?_rsc=abc`;
  const sw = setup({ [url]: 'lama' }, async () => new Response('baru'));
  assert.equal(await (await sw.request(url, 'cors').response!).text(), 'baru');
});

test('saat offline, halaman tersimpan tetap terbuka', async () => {
  const sw = setup({ [PAGE]: 'scanner tersimpan' }, offline);
  assert.equal(await (await sw.request(PAGE).response!).text(), 'scanner tersimpan');
});

test('saat offline, halaman yang belum tersimpan jatuh ke daftar event', async () => {
  const sw = setup({ '/events': 'daftar event' }, offline);
  assert.equal(await (await sw.request(PAGE).response!).text(), 'daftar event');
  const onlyRoot = setup({ '/': 'beranda' }, offline);
  assert.equal(await (await onlyRoot.request(PAGE).response!).text(), 'beranda');
});

test('saat offline tanpa salinan apa pun, permintaan gagal sebagai error jaringan', async () => {
  const sw = setup({}, offline);
  await assert.rejects(sw.request(`${PAGE}?_rsc=abc`, 'cors').response!, TypeError);
});

test('sinyal lemah: salinan dipakai setelah batas waktu, versi baru tetap disimpan', async () => {
  let answer!: (res: Response) => void;
  const sw = setup({ [PAGE]: 'tersimpan' }, () => new Promise((resolve) => (answer = resolve)));
  const { response, settle } = sw.request(PAGE);
  await tick();
  assert.equal(sw.timers.length, 1);
  sw.timers[0]();
  assert.equal(await (await response!).text(), 'tersimpan');
  answer(new Response('versi baru'));
  await settle();
  assert.equal(sw.store.get(ORIGIN + PAGE), 'versi baru');
});

test('sinyal lemah tanpa salinan: tetap menunggu server', async () => {
  let answer!: (res: Response) => void;
  const sw = setup({}, () => new Promise((resolve) => (answer = resolve)));
  const { response } = sw.request(PAGE);
  await tick();
  sw.timers.forEach((fire) => fire());
  await tick();
  answer(new Response('akhirnya'));
  assert.equal(await (await response!).text(), 'akhirnya');
});

test('pengalihan ke login dan error server diteruskan tanpa menimpa salinan', async () => {
  for (const status of [307, 500]) {
    const sw = setup({ [PAGE]: 'tersimpan' }, async () => new Response(null, { status }));
    const { response, settle } = sw.request(PAGE);
    assert.equal((await response!).status, status);
    await settle();
    assert.equal(sw.store.get(ORIGIN + PAGE), 'tersimpan');
  }
});

test('berkas build ber-hash diambil dari salinan tanpa memanggil server', async () => {
  const sw = setup({ [CHUNK]: 'chunk' }, async () => new Response('lain'));
  assert.equal(await (await sw.request(CHUNK, 'no-cors').response!).text(), 'chunk');
  assert.deepEqual(sw.fetched, []);
});

test('berkas build yang belum tersimpan diambil lalu disimpan', async () => {
  const sw = setup({}, async () => new Response('chunk'));
  const { response, settle } = sw.request(CHUNK, 'no-cors');
  assert.equal(await (await response!).text(), 'chunk');
  await settle();
  assert.equal(sw.store.get(ORIGIN + CHUNK), 'chunk');
});

test('API, selain GET, dan domain lain tidak disentuh', () => {
  const sw = setup({}, offline);
  assert.equal(sw.request('/api/events', 'cors').response, undefined);
  assert.equal(sw.request('/events', 'cors', 'POST').response, undefined);
  assert.equal(sw.request('https://lain.example.test/a.png', 'no-cors').response, undefined);
});

test('response di-clone sinkron sebelum dibaca konsumen dan timeout+reject tidak bocor', async () => {
  const sw = setup({}, async () => new Response('isi-baru'));
  const { response, settle } = sw.request(CHUNK, 'no-cors');
  const res = await response!;
  assert.equal(await res.text(), 'isi-baru');
  await settle();
  assert.equal(sw.store.get(ORIGIN + CHUNK), 'isi-baru');

  let fail!: (err: unknown) => void;
  const slowFail = setup({ [PAGE]: 'lama' }, () => new Promise((_, reject) => (fail = reject)));
  const r2 = slowFail.request(PAGE);
  await tick();
  slowFail.timers[0]();
  assert.equal(await (await r2.response!).text(), 'lama');
  fail(new TypeError('network drop'));
  await tick();
  await r2.settle();
});
