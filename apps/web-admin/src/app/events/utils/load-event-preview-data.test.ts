import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPreviewEvent, loadEventMedia } from './load-event-preview-data';

const photo = (id: string, order = 0) => ({ id, type: 'PHOTO', slot: 'gallery', order });

test('the preview gets the event data without keys or internal fields', () => {
  const blob = new Blob(['x'], { type: 'image/webp' });
  const result = buildPreviewEvent(
    {
      title: 'Rani & Dimas',
      eventDate: '2027-02-14T02:00:00.000Z',
      content: {
        partnerOneName: 'Rani',
        giftAccounts: [{ bankName: 'BCA' }],
        clientKey: 'rahasia',
        clientPortalEnabled: true,
        _schemaVersion: 1,
      },
    },
    [{ type: 'PHOTO', slot: 'gallery', order: 1, blob }],
  );
  assert.deepEqual(result.content, { partnerOneName: 'Rani', giftAccounts: [{ bankName: 'BCA' }] });
  assert.equal(result.title, 'Rani & Dimas');
  assert.equal(result.description, null);
  assert.equal(result.locationDetails, null);
  assert.equal(result.media.length, 1);
  assert.equal(result.media[0].blob, blob);
  assert.match(String(result.media[0].rev), /^r\d+$/);
});

test('an event without content still has a preview', () => {
  assert.deepEqual(buildPreviewEvent({ title: 'A', eventDate: '2027-01-01', content: null }, []).content, {});
});

test('media are loaded once and one broken photo does not drop the rest', async () => {
  const urls: string[] = [];
  const fetchFn = async (url: string) => {
    urls.push(url);
    return url.includes('rusak') ? new Response(null, { status: 404 }) : new Response('x');
  };
  const cache = new Map<string, Blob>();
  const first = await loadEventMedia('ev', [photo('a'), photo('rusak', 1), photo('b', 2)], cache, fetchFn);
  assert.deepEqual(first.map((m) => m.order), [0, 2]);
  assert.equal(urls[0], '/api/events/ev/media/a/file');
  urls.length = 0;
  const second = await loadEventMedia('ev', [photo('a', 5), photo('c')], cache, fetchFn);
  assert.deepEqual(urls, ['/api/events/ev/media/c/file']);
  assert.equal(second[0].blob, first[0].blob);
  assert.equal(second[0].order, 5);
  assert.deepEqual([...cache.keys()].sort(), ['a', 'c']);
});

test('at most four files load at the same time', async () => {
  let active = 0;
  let most = 0;
  const fetchFn = async () => {
    most = Math.max(most, (active += 1));
    await new Promise((resolve) => setTimeout(resolve, 1));
    active -= 1;
    return new Response('x');
  };
  const items = Array.from({ length: 10 }, (_, i) => photo(`p${i}`, i));
  assert.equal((await loadEventMedia('ev', items, new Map(), fetchFn)).length, 10);
  assert.equal(most, 4);
});
