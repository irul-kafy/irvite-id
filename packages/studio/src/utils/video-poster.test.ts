import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSTER_FAILED_MESSAGE,
  VIDEO_LIMIT_MESSAGE,
  VIDEO_NETWORK_MESSAGE,
  POSTER_ENCODINGS,
  VideoUploadError,
  acceptablePoster,
  takenVideoOrders,
  videoTotalError,
  videoUploadErrorMessage,
  nextFreeVideoOrder,
  posterSize,
  posterSeekTime,
  videoElementFromAsset,
  videoSourceError,
} from './video-poster';

const MB = 1024 * 1024;
const file = (type: string, size = 10) => ({ name: 'v', type, size });

test('videoSourceError accepts MP4/WebM up to 30 MB', () => {
  assert.equal(videoSourceError(file('video/mp4')), null);
  assert.equal(videoSourceError(file('video/webm')), null);
  assert.equal(videoSourceError(file('video/mp4', 30 * MB)), null);
  assert.equal(videoSourceError(file('video/mp4', 30 * MB + 1)), 'Ukuran video maksimal 30 MB.');
  assert.equal(videoSourceError(file('video/quicktime')), 'Format video harus MP4 atau WebM.');
  assert.equal(videoSourceError(file('image/png')), 'Format video harus MP4 atau WebM.');
  assert.equal(videoSourceError(file('')), 'Format video harus MP4 atau WebM.');
  // Type is checked first.
  assert.equal(videoSourceError(file('video/x-matroska', 40 * MB)), 'Format video harus MP4 atau WebM.');
});

test('nextFreeVideoOrder takes the lowest free order of 0..2', () => {
  assert.equal(nextFreeVideoOrder(new Set()), 0);
  assert.equal(nextFreeVideoOrder(new Set([0])), 1);
  assert.equal(nextFreeVideoOrder(new Set([0, 2])), 1);
  assert.equal(nextFreeVideoOrder(new Set([1, 2])), 0);
  assert.equal(nextFreeVideoOrder(new Set([0, 1, 2])), null);
  assert.equal(VIDEO_LIMIT_MESSAGE, 'Maksimal 3 video per template.');
  assert.equal(POSTER_FAILED_MESSAGE, 'Sampul video gagal dibuat. Coba file lain.');
});

test('videoElementFromAsset: 240 wide, height from the aspect, autoplay cover', () => {
  assert.deepEqual(videoElementFromAsset(1, { w: 1920, h: 1080 }), {
    kind: 'video',
    label: 'Video 2',
    videoAssetOrder: 1,
    videoMode: 'autoplay',
    videoFit: 'cover',
    width: 240,
    heightPx: 135,
  });
  assert.equal(videoElementFromAsset(0, { w: 1080, h: 1920 }).heightPx, 427);
  // Unknown size: 16:9 box rather than a square.
  const unknown = videoElementFromAsset(0, null);
  assert.equal(unknown.width, 240);
  assert.equal(unknown.heightPx, 135);
});

test('posterSize caps the width at 1280 and keeps the aspect', () => {
  assert.deepEqual(posterSize(1920, 1080), { width: 1280, height: 720 });
  assert.deepEqual(posterSize(720, 1280), { width: 720, height: 1280 });
  assert.deepEqual(posterSize(3840, 2160), { width: 1280, height: 720 });
  assert.equal(posterSize(0, 1080), null);
  assert.equal(posterSize(Number.NaN, 10), null);
});

test('posterSeekTime is 0.1 s, or earlier for very short clips', () => {
  assert.equal(posterSeekTime(10), 0.1);
  assert.equal(posterSeekTime(0.1), 0.05);
  assert.equal(posterSeekTime(Number.NaN), 0.1);
  assert.equal(posterSeekTime(Number.POSITIVE_INFINITY), 0.1);
});

const blobOf = (bytes: number) => new Blob([new Uint8Array(bytes)]);

test('videoTotalError refuses a video that pushes the template past 150 MB', () => {
  const existing = [
    { slot: 'image', order: 0, blob: blobOf(100 * MB) },
    { slot: 'video', order: 1, blob: blobOf(25 * MB) },
  ];
  assert.equal(videoTotalError(existing, 0, blobOf(20 * MB), blobOf(1 * MB)), null);
  assert.match(videoTotalError(existing, 0, blobOf(30 * MB), blobOf(1 * MB)) ?? '', /150 MB/);
});

test('videoTotalError does not count the video and poster being replaced', () => {
  const existing = [
    { slot: 'image', order: 0, blob: blobOf(100 * MB) },
    { slot: 'video', order: 0, blob: blobOf(30 * MB) },
    { slot: 'videoPoster', order: 0, blob: blobOf(1 * MB) },
  ];
  assert.equal(videoTotalError(existing, 0, blobOf(30 * MB), blobOf(1 * MB)), null);
});

test('videoUploadErrorMessage keeps our messages and hides browser network text', () => {
  assert.equal(videoUploadErrorMessage(new VideoUploadError('Ukuran video maksimal 30 MB.')), 'Ukuran video maksimal 30 MB.');
  assert.equal(videoUploadErrorMessage(new TypeError('Failed to fetch')), VIDEO_NETWORK_MESSAGE);
  assert.equal(videoUploadErrorMessage('boom'), 'Upload video gagal. Coba lagi.');
  // A code bug is not a lost connection.
  assert.equal(videoUploadErrorMessage(new TypeError("Cannot read properties of null (reading 'x')")), 'Upload video gagal. Coba lagi.');
});

test('acceptablePoster takes only a non-empty poster of the asked type within 5 MB', () => {
  const MB5 = 5 * 1024 * 1024;
  const sized = (bytes: number, type: string) => ({ size: bytes, type }) as Blob;
  assert.equal(acceptablePoster(sized(1000, 'image/webp'), 'image/webp'), true);
  assert.equal(acceptablePoster(sized(1000, 'image/png'), 'image/webp'), false); // no WebP encoder
  assert.equal(acceptablePoster(sized(MB5 + 1, 'image/webp'), 'image/webp'), false); // too big: try the next
  assert.equal(acceptablePoster(sized(0, 'image/jpeg'), 'image/jpeg'), false);
  assert.equal(acceptablePoster(null, 'image/jpeg'), false);
});

test('POSTER_ENCODINGS fall back from WebP to smaller JPEGs', () => {
  assert.equal(POSTER_ENCODINGS[0].type, 'image/webp');
  assert.ok(POSTER_ENCODINGS.slice(1).every((e) => e.type === 'image/jpeg'));
  assert.ok(POSTER_ENCODINGS[POSTER_ENCODINGS.length - 1].quality < POSTER_ENCODINGS[1].quality);
});

test('takenVideoOrders: shown videos, stored ones still loading, minus the ones removed', () => {
  const stored = [
    { id: 'a', slot: 'video' as const, order: 0, mimeType: 'video/mp4' },
    { id: 'b', slot: 'video' as const, order: 1, mimeType: 'video/mp4' },
    { id: 'p', slot: 'videoPoster' as const, order: 0, mimeType: 'image/webp' },
  ];
  assert.deepEqual([...takenVideoOrders([2], stored, new Set())].sort(), [0, 1, 2]);
  // Removing stored video 1 frees its order for a new upload.
  assert.deepEqual([...takenVideoOrders([], stored, new Set([1]))].sort(), [0]);
  // A video shown in the preview holds its order even if that order was removed earlier.
  assert.deepEqual([...takenVideoOrders([1], stored, new Set([1]))].sort(), [0, 1]);
});
