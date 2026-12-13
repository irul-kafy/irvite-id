import test from 'node:test';
import assert from 'node:assert';
import { HEIC_FAILED_MESSAGE, IMAGE_TOO_BIG_MESSAGE, imageSourceError, imageUploadError, nameForBlob } from './use-image-assets';

test('imageUploadError accepts PNG/JPEG/WebP up to 5 MB', () => {
  assert.strictEqual(imageUploadError({ type: 'image/png', size: 5 * 1024 * 1024 }), null);
  assert.strictEqual(imageUploadError({ type: 'image/jpeg', size: 10 }), null);
  assert.strictEqual(imageUploadError({ type: 'image/webp', size: 10 }), null);
  assert.strictEqual(imageUploadError({ type: 'image/png', size: 5 * 1024 * 1024 + 1 }), IMAGE_TOO_BIG_MESSAGE);
  assert.strictEqual(imageUploadError({ type: 'image/gif', size: 10 }), IMAGE_TOO_BIG_MESSAGE);
  assert.strictEqual(IMAGE_TOO_BIG_MESSAGE, 'Foto maksimal 5 MB (PNG, JPG, WebP)');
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
