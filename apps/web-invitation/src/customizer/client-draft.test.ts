import test from 'node:test';
import assert from 'node:assert/strict';
import { packDraftState, restoreDraftState } from './client-draft';
import type { ClientCustomizationState, CustomPhotoItem } from './template-customizer';

const defaults: ClientCustomizationState = {
  partnerOneName: 'Lyra',
  partnerTwoName: 'Elian',
  partnerOneFullName: 'Lyra',
  partnerTwoFullName: 'Elian',
  partnerOneFamily: '',
  partnerTwoFamily: '',
  timeZone: 'Asia/Jakarta',
  openingText: '',
  quoteText: '',
  prayerText: '',
  prayerSource: '',
  closingText: '',
  stories: [{ year: '2022', title: 'Awal', description: 'Contoh' }],
  ceremonies: [
    {
      title: 'Akad Nikah',
      startDateTime: '2027-06-20T08:00',
      endDateTime: '',
      venue: 'Contoh',
      address: 'Contoh',
      mapsUrl: '',
    },
  ],
  giftAccounts: [],
  heroPhoto: null,
  bridePhoto: null,
  groomPhoto: null,
  storyPhoto: null,
  closingPhoto: null,
  qrisPhoto: null,
  galleryPhotos: [],
};

const uploaded = (slot: CustomPhotoItem['slot'], size: number): CustomPhotoItem => ({
  slot,
  previewUrl: 'blob:http://localhost/abc',
  dataUrl: `data:image/jpeg;base64,${'A'.repeat(size)}`,
  originalPreviewUrl: 'blob:http://localhost/original',
  originalDataUrl: `data:image/jpeg;base64,${'B'.repeat(size * 3)}`,
  fileName: `${slot}.jpg`,
  order: 0,
});

const keepSize = async (dataUrl: string) => dataUrl;

test('a saved photo keeps only its compressed copy', async () => {
  const packed = await packDraftState(
    { ...defaults, heroPhoto: uploaded('hero', 100), galleryPhotos: [uploaded('gallery', 50)] },
    keepSize,
  );

  const json = JSON.stringify(packed);
  assert.ok(!json.includes('blob:'), 'blob addresses die with the tab');
  assert.ok(!json.includes('originalDataUrl'), 'originals are too big to store');
  assert.equal(packed.heroPhoto?.dataUrl, uploaded('hero', 100).dataUrl);
  assert.equal(packed.galleryPhotos.length, 1);
});

test('photos are shrunk until the draft fits one request', async () => {
  const halve = async (dataUrl: string) => dataUrl.slice(0, Math.ceil(dataUrl.length / 8));
  const packed = await packDraftState(
    {
      ...defaults,
      heroPhoto: uploaded('hero', 3_000_000),
      galleryPhotos: [uploaded('gallery', 3_000_000), uploaded('gallery', 3_000_000)],
    },
    halve,
  );

  assert.ok(JSON.stringify(packed).length < 4_000_000);
});

test('reopening a draft brings back its text and photos', async () => {
  const edited: ClientCustomizationState = {
    ...defaults,
    partnerOneName: 'Ujiwati',
    timeZone: 'Asia/Makassar',
    stories: [{ year: '2025', title: 'Lamaran', description: 'Di rumah' }],
    heroPhoto: uploaded('hero', 100),
  };
  const stored = JSON.parse(JSON.stringify(await packDraftState(edited, keepSize)));

  const restored = restoreDraftState(defaults, stored);

  assert.equal(restored.partnerOneName, 'Ujiwati');
  assert.equal(restored.timeZone, 'Asia/Makassar');
  assert.deepEqual(restored.stories, edited.stories);
  assert.equal(restored.heroPhoto?.previewUrl, edited.heroPhoto?.dataUrl);
  assert.equal(restored.heroPhoto?.dataUrl, edited.heroPhoto?.dataUrl);
});

// The uncropped original is not stored, so "Hapus Editan" would have nothing to go back to
test('a reopened photo offers no undo of its crop', async () => {
  const stored = await packDraftState(
    { ...defaults, heroPhoto: { ...uploaded('hero', 100), isCropped: true } },
    keepSize,
  );

  assert.equal(restoreDraftState(defaults, stored).heroPhoto?.isCropped, undefined);
});

test('unusable stored data falls back to the template content', () => {
  assert.deepEqual(restoreDraftState(defaults, null), defaults);

  const restored = restoreDraftState(defaults, {
    partnerOneName: 42,
    timeZone: 'Mars/Olympus',
    ceremonies: [],
    stories: 'bukan daftar',
    heroPhoto: { slot: 'hero', previewUrl: 'blob:http://localhost/gone', order: 0 },
    galleryPhotos: [null, 'x'],
  });

  assert.deepEqual(restored, defaults);
});
