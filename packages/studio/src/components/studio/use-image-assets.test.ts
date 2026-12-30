import test from 'node:test';
import assert from 'node:assert';
import {
  HEIC_FAILED_MESSAGE,
  IMAGE_STILL_TOO_BIG_MESSAGE,
  ORNAMENT_LIMIT_MESSAGE,
  compressedImageError,
  imageSourceError,
  nameForBlob,
} from './use-image-assets';
import { nextFreeOrnamentOrder } from '../../utils/studio-blocks';

test('compressedImageError allows up to 5 MB and explains larger results', () => {
  assert.strictEqual(compressedImageError({ size: 5 * 1024 * 1024 }), null);
  assert.strictEqual(
    compressedImageError({ size: 5 * 1024 * 1024 + 1 }),
    'Foto masih lebih dari 5 MB setelah dikompres. Pilih foto yang lebih kecil.',
  );
  assert.strictEqual(IMAGE_STILL_TOO_BIG_MESSAGE, 'Foto masih lebih dari 5 MB setelah dikompres. Pilih foto yang lebih kecil.');
});

test('nameForBlob follows the re-encoded type', () => {
  assert.strictEqual(nameForBlob('IMG_0001.JPG', 'image/webp'), 'IMG_0001.webp');
  assert.strictEqual(nameForBlob('foto.png', 'image/png'), 'foto.png');
  assert.strictEqual(nameForBlob('tanpa-ekstensi', 'image/jpeg'), 'tanpa-ekstensi.jpg');
  assert.strictEqual(nameForBlob('x.png', 'application/octet-stream'), 'x.png');
});

test('imageSourceError picks the right Indonesian message', () => {
  const ok = (name: string, type: string, size = 10) => imageSourceError({ name, type, size });
  assert.strictEqual(ok('a.jpg', 'image/jpeg'), null);
  assert.strictEqual(ok('a.heic', 'image/heic'), null);
  assert.strictEqual(ok('IMG.HEIC', ''), null);
  assert.strictEqual(ok('a.gif', 'image/gif'), 'Format foto tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.');
  assert.strictEqual(ok('a.pdf', 'application/pdf'), 'Format foto tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.');
  assert.strictEqual(ok('a.png', 'image/png', 25 * 1024 * 1024 + 1), 'Foto maksimal 25 MB.');
  assert.strictEqual(ok('a.heic', 'image/heic', 25 * 1024 * 1024 + 1), 'Foto maksimal 25 MB.');
  assert.strictEqual(ok('a.png', 'image/png', 25 * 1024 * 1024), null);
  assert.strictEqual(HEIC_FAILED_MESSAGE, 'Foto HEIC gagal diproses. Ubah ke JPG lalu unggah lagi.');
});

test('nextFreeOrnamentOrder returns lowest unused slot 0..7 and null when full', () => {
  assert.strictEqual(ORNAMENT_LIMIT_MESSAGE, 'Maksimal 8 hiasan');
  assert.strictEqual(nextFreeOrnamentOrder([]), 0);
  assert.strictEqual(nextFreeOrnamentOrder([0, 2, 1]), 3);
  assert.strictEqual(nextFreeOrnamentOrder([0, 1, 2, 3, 4, 5, 6, 7]), null);
});
