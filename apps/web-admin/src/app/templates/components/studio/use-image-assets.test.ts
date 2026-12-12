import test from 'node:test';
import assert from 'node:assert';
import { IMAGE_TOO_BIG_MESSAGE, imageUploadError } from './use-image-assets';

test('imageUploadError accepts PNG/JPEG/WebP up to 5 MB', () => {
  assert.strictEqual(imageUploadError({ type: 'image/png', size: 5 * 1024 * 1024 }), null);
  assert.strictEqual(imageUploadError({ type: 'image/jpeg', size: 10 }), null);
  assert.strictEqual(imageUploadError({ type: 'image/webp', size: 10 }), null);
  assert.strictEqual(imageUploadError({ type: 'image/png', size: 5 * 1024 * 1024 + 1 }), IMAGE_TOO_BIG_MESSAGE);
  assert.strictEqual(imageUploadError({ type: 'image/gif', size: 10 }), IMAGE_TOO_BIG_MESSAGE);
  assert.strictEqual(IMAGE_TOO_BIG_MESSAGE, 'Foto maksimal 5 MB (PNG, JPG, WebP)');
});
