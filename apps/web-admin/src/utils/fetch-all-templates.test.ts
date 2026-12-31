import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAllTemplates } from './fetch-all-templates';

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

test('fetchAllTemplates returns items from a single page', async () => {
  const urls: string[] = [];
  const items = await fetchAllTemplates<{ id: string }>(undefined, async (input) => {
    urls.push(String(input));
    return jsonRes({ data: [{ id: 'a' }, { id: 'b' }], meta: { lastPage: 1 } });
  });
  assert.deepEqual(urls, ['/api/templates?page=1&limit=100']);
  assert.deepEqual(items, [{ id: 'a' }, { id: 'b' }]);
});

test('fetchAllTemplates fetches all pages and deduplicates by id', async () => {
  const urls: string[] = [];
  const items = await fetchAllTemplates<{ id: string }>(undefined, async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.includes('page=1')) {
      return jsonRes({ data: [{ id: '1' }, { id: '2' }], meta: { lastPage: 3 } });
    }
    if (url.includes('page=2')) {
      return jsonRes({ data: [{ id: '2' }, { id: '3' }], meta: { lastPage: 3 } });
    }
    return jsonRes({ data: [{ id: '4' }], meta: { lastPage: 3 } });
  });
  assert.deepEqual(urls, [
    '/api/templates?page=1&limit=100',
    '/api/templates?page=2&limit=100',
    '/api/templates?page=3&limit=100',
  ]);
  assert.deepEqual(items, [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }]);
});

test('fetchAllTemplates throws on non-OK HTTP status', async () => {
  await assert.rejects(
    fetchAllTemplates(undefined, async () => jsonRes({ message: 'err' }, 500)),
    /500/,
  );
});
