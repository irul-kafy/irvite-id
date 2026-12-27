import test from 'node:test';
import assert from 'node:assert';
import { convertHeicToJpeg, isHeicFile } from './heic';

test('isHeicFile detects by type or by extension when the type is unknown', () => {
  const table: Array<[{ name: string; type: string }, boolean]> = [
    [{ name: 'a.heic', type: 'image/heic' }, true],
    [{ name: 'a.jpg', type: 'image/heif' }, true],
    [{ name: 'IMG_1.HEIC', type: '' }, true],
    [{ name: 'IMG_1.heif', type: 'application/octet-stream' }, true],
    [{ name: 'IMG_1.HeIc', type: 'image/jpeg' }, false],
    [{ name: 'a.jpg', type: 'image/jpeg' }, false],
    [{ name: 'a.gif', type: 'image/gif' }, false],
    [{ name: 'noext', type: '' }, false],
  ];
  for (const [f, want] of table) assert.strictEqual(isHeicFile(f), want, `${f.name}|${f.type}`);
});

test('convertHeicToJpeg uses the injected converter', async () => {
  const out = new Blob(['jpeg'], { type: 'image/jpeg' });
  let received: Blob | null = null;
  const res = await convertHeicToJpeg(new Blob(['heic']), async (b) => {
    received = b;
    return out;
  });
  assert.strictEqual(res, out);
  assert.ok(received);
});

test('convertHeicToJpeg propagates converter failures', async () => {
  await assert.rejects(
    convertHeicToJpeg(new Blob(['x']), async () => {
      throw new Error('boom');
    }),
    /boom/,
  );
});
