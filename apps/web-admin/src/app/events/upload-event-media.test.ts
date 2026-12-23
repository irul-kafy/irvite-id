import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIRECT_UPLOAD_MAX_BYTES,
  uploadEventMedia,
} from './[eventId]/components/upload-event-media';

const MP3_HEAD = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0]);
const file = (bytes: number) =>
  new File([MP3_HEAD, new Uint8Array(bytes - MP3_HEAD.length)], 'lagu.mp3');
const upload = (bytes: number) => ({
  file: file(bytes),
  type: 'AUDIO' as const,
  slot: 'bg-music',
  order: 0,
});

type Call = { url: string; body: unknown };
function fakeApi(answers: Array<Response | Error>) {
  const calls: Call[] = [];
  const fetchFn = async (url: unknown, init?: RequestInit) => {
    calls.push({
      url: String(url),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
    });
    const answer = answers.shift();
    if (!answer) throw new Error('unexpected request');
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}
const json = (body: unknown, status = 200) => Response.json(body, { status });
const BLOB = { mode: 'blob', storageKey: 'media/k.mp3', clientToken: 'ct', ticket: 'tk' };

test('a small file is sent in the request as before', async () => {
  const { calls, fetchFn } = fakeApi([json({ id: 'm' }, 201)]);
  await uploadEventMedia('e1', upload(1000), { fetch: fetchFn });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/events/e1/media');
  assert.equal((calls[0].body as FormData).get('slot'), 'bg-music');
});

test('a big file goes to Blob, then is registered with its ticket', async () => {
  const { calls, fetchFn } = fakeApi([json(BLOB), json({ id: 'm' }, 201)]);
  const puts: unknown[][] = [];
  const put = (async (...args: unknown[]) => (puts.push(args), {})) as never;
  const big = upload(DIRECT_UPLOAD_MAX_BYTES + 1);
  await uploadEventMedia('e1', big, { fetch: fetchFn, put });
  assert.deepEqual(calls[0], {
    url: '/api/events/e1/media/upload-ticket',
    body: {
      type: 'AUDIO',
      slot: 'bg-music',
      order: 0,
      contentType: 'audio/mpeg',
      size: big.file.size,
    },
  });
  assert.equal(puts[0][0], 'media/k.mp3');
  assert.deepEqual(puts[0][2], {
    access: 'public',
    token: 'ct',
    contentType: 'audio/mpeg',
    multipart: false,
  });
  assert.deepEqual(calls[1], { url: '/api/events/e1/media/register', body: { ticket: 'tk' } });
});

test('without Blob storage a big file still goes through the request', async () => {
  const { calls, fetchFn } = fakeApi([json({ mode: 'direct' }), json({ id: 'm' }, 201)]);
  await uploadEventMedia('e1', upload(DIRECT_UPLOAD_MAX_BYTES + 1), { fetch: fetchFn });
  assert.equal(calls[1].url, '/api/events/e1/media');
});

test('a lost answer on register is asked again once', async () => {
  const { calls, fetchFn } = fakeApi([json(BLOB), new Error('offline'), json({ id: 'm' }, 201)]);
  const put = (async () => ({})) as never;
  await uploadEventMedia('e1', upload(DIRECT_UPLOAD_MAX_BYTES + 1), { fetch: fetchFn, put });
  assert.equal(calls.length, 3);
});

test('failures reach the operator with a clear message', async () => {
  const big = upload(DIRECT_UPLOAD_MAX_BYTES + 1);
  await assert.rejects(
    uploadEventMedia('e1', big, { fetch: fakeApi([json({ message: 'Slot penuh' }, 409)]).fetchFn }),
    /Slot penuh/,
  );
  await assert.rejects(
    uploadEventMedia('e1', big, { fetch: fakeApi([json({})]).fetchFn }),
    /Gagal menyiapkan unggahan/,
  );
  const put = (async () => {
    throw new Error('x');
  }) as never;
  await assert.rejects(
    uploadEventMedia('e1', big, { fetch: fakeApi([json(BLOB)]).fetchFn, put }),
    /Unggahan ke penyimpanan gagal/,
  );
});
