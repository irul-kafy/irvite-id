import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPreviewEvent, parsePreviewEvent } from './preview-event-data';
import { buildPreviewData } from './preview-sample-data';

const photo = (type = 'image/jpeg', size = 10) => new Blob([new Uint8Array(size)], { type });

const event = (extra: Record<string, unknown> = {}) => ({
  title: 'The Wedding of Budi & Sari',
  description: null,
  eventDate: '2027-02-14T02:00:00.000Z',
  locationDetails: 'Gedung Serbaguna, Bandung',
  content: { partnerOneName: 'Budi', partnerTwoName: 'Sari' },
  media: [
    { type: 'PHOTO', slot: 'hero', order: 0, blob: photo(), rev: 'h' },
    { type: 'PHOTO', slot: 'gallery', order: 0, blob: photo() },
    { type: 'PHOTO', slot: 'qris', order: 0, blob: photo('image/png') },
    { type: 'AUDIO', slot: 'bg-music', order: 0, blob: photo('audio/mpeg') },
  ],
  ...extra,
});

test('a complete event is accepted', () => {
  const parsed = parsePreviewEvent(event());
  assert.equal(parsed?.title, 'The Wedding of Budi & Sari');
  assert.equal(parsed?.media.length, 4);
  assert.equal(parsed?.media[0].rev, 'h');
});

test('a wrong event is refused as a whole', () => {
  for (const bad of [
    null,
    'x',
    event({ eventDate: 'besok' }),
    event({ eventDate: undefined }),
    event({ title: 5 }),
    event({ content: [] }),
    event({ media: 'x' }),
  ]) {
    assert.equal(parsePreviewEvent(bad), null);
  }
});

test('one wrong file is dropped, the rest stays', () => {
  const good = { type: 'PHOTO', slot: 'gallery', order: 1, blob: photo() };
  const parsed = parsePreviewEvent(event({
    media: [
      null,
      { ...good, blob: 'https://evil.example/x.jpg' },
      { ...good, blob: photo('text/html') },
      { ...good, blob: photo('image/svg+xml') },
      { ...good, order: -1 },
      { ...good, slot: '' },
      { ...good, type: 'SCRIPT' },
      { type: 'AUDIO', slot: 'bg-music', order: 0, blob: photo('image/png') },
      good,
    ],
  }));
  assert.deepEqual(parsed?.media.map((m) => `${m.slot}:${m.order}`), ['gallery:1']);
});

test('only the invitation fields of the content are used', () => {
  const parsed = parsePreviewEvent(event({
    content: {
      partnerOneName: 'Budi',
      giftAccounts: [{ bankName: 'BCA' }],
      clientKey: 'secret',
      integrations: { x: 1 },
      adminNote: 'x',
    },
  }));
  assert.deepEqual(parsed?.content, { partnerOneName: 'Budi', giftAccounts: [{ bankName: 'BCA' }] });
});

test('the event replaces the sample couple everywhere', () => {
  const sample = buildPreviewData();
  const parsed = parsePreviewEvent(event())!;
  const urls = ['blob:hero', 'blob:gallery', 'blob:qris', 'blob:music'];
  const data = applyPreviewEvent(sample, parsed, urls);
  assert.equal(data.event.title, 'The Wedding of Budi & Sari');
  assert.equal(data.event.eventDate, '2027-02-14T02:00:00.000Z');
  assert.equal(data.event.locationDetails, 'Gedung Serbaguna, Bandung');
  assert.equal(data.event.description, null);
  assert.deepEqual(data.event.content, { partnerOneName: 'Budi', partnerTwoName: 'Sari' });
  // Same order as the API: by slot, then by order.
  assert.deepEqual(data.media.map((m) => m.src), ['blob:music', 'blob:gallery', 'blob:hero', 'blob:qris']);
  assert.equal(data.mediaBySlot?.hero[0].src, 'blob:hero');
  assert.equal(data.mediaBySlot?.gallery[0].src, 'blob:gallery');
  assert.doesNotMatch(JSON.stringify(data), /Reza|Amira|Mulia/);
  // The guest stays a sample: a real guest name never enters the studio.
  assert.equal(data.guest.name, sample.guest.name);
  // Open as for a guest; RsvpForm never sends an answer given under the preview code.
  assert.equal(data.rsvp.canRespond, true);
});

test('an event without photos shows none', () => {
  const data = applyPreviewEvent(buildPreviewData(), parsePreviewEvent(event({ media: [] }))!, []);
  assert.deepEqual(data.media, []);
  assert.deepEqual(data.mediaBySlot, {});
});

test('photos come out in their own order', () => {
  const parsed = parsePreviewEvent(event({
    media: [2, 0, 1].map((order) => ({ type: 'PHOTO', slot: 'gallery', order, blob: photo() })),
  }))!;
  const data = applyPreviewEvent(buildPreviewData(), parsed, ['blob:c', 'blob:a', 'blob:b']);
  assert.deepEqual(data.mediaBySlot?.gallery.map((m) => m.src), ['blob:a', 'blob:b', 'blob:c']);
});
