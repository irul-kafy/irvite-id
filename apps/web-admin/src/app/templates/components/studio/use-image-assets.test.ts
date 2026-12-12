import test from 'node:test';
import assert from 'node:assert';
import { IMAGE_TOO_BIG_MESSAGE, imageUploadError, nameForBlob } from './use-image-assets';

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
