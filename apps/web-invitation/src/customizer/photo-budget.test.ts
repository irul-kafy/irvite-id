import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAFT_PHOTO_BUDGET_CHARS, fitPhotosToBudget, type DraftPhoto } from './photo-budget';

const photo = (slot: string, size: number, order = 0): DraftPhoto => ({
  slot,
  order,
  dataUrl: 'x'.repeat(size),
});
const total = (photos: DraftPhoto[]) => photos.reduce((n, p) => n + p.dataUrl.length, 0);
/** Size follows area and quality, like a JPEG of a detailed picture. */
const reencode = async (_: string, dimension: number, quality: number) =>
  'y'.repeat(Math.round(dimension * dimension * 0.35 * quality));

test('photos within the budget are sent untouched', async () => {
  const photos = [photo('hero', 1_000_000), photo('gallery', 900_000)];
  let calls = 0;
  const result = await fitPhotosToBudget(photos, async (url) => (calls++, url));
  assert.deepEqual(result, photos);
  assert.equal(calls, 0);
});

test('fifteen heavy photos end up inside the budget, in the same slots and order', async () => {
  const photos = Array.from({ length: 15 }, (_, i) => photo('gallery', 1_200_000, i));
  const result = await fitPhotosToBudget(photos, reencode);
  assert.ok(total(result) <= DRAFT_PHOTO_BUDGET_CHARS, String(total(result)));
  assert.deepEqual(result.map((p) => p.order), photos.map((p) => p.order));
});

test('the QRIS code and small photos keep their quality', async () => {
  const photos = [photo('hero', 4_000_000), photo('qris', 900_000), photo('bride', 50_000)];
  const result = await fitPhotosToBudget(photos, reencode);
  assert.ok(total(result) <= DRAFT_PHOTO_BUDGET_CHARS);
  assert.equal(result[1], photos[1]);
  assert.equal(result[2], photos[2]);
});

test('a photo that cannot be re-encoded, or grows, is kept', async () => {
  const photos = [photo('hero', 4_000_000)];
  assert.deepEqual(await fitPhotosToBudget(photos, () => Promise.reject(new Error('x'))), photos);
  assert.deepEqual(await fitPhotosToBudget(photos, async (url) => `${url}more`), photos);
});
