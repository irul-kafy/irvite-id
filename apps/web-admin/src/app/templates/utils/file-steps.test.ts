import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LocalAssetBlob } from '../components/studio/use-studio-assets';
import { fileMoves, settleFiles, type FileSwap } from './file-steps';
import type { EditorSnapshot, TemplateConfigV1 } from './template-studio-model';

const snap = (name: string): EditorSnapshot => ({ name, config: { name } as unknown as TemplateConfigV1 });
const song = (id: string): LocalAssetBlob => ({ id, slot: 'music', order: 0, blob: new Blob([id]) });
const [awal, geser, kembali, akhir] = ['awal', 'geser', 'kembali', 'akhir'].map(snap);
const line = [awal, geser, kembali, akhir];
const lama = song('lama');
const asal = song('asal');
const swap: FileSwap = { slot: 'music', order: 0, before: lama, after: asal };
const steps = new Map([[kembali.config, [swap]]]);
const names = (from: EditorSnapshot, to: EditorSnapshot, now: LocalAssetBlob[]) =>
  settleFiles(now, fileMoves(line, from, to, steps)).map((c) => c.asset?.id ?? 'kosong');

test('a file swap follows its own step only', () => {
  assert.deepEqual(names(geser, kembali, [lama]), ['asal']);
  assert.deepEqual(names(kembali, geser, [asal]), ['lama']);
  assert.deepEqual(names(awal, geser, [lama]), []);
  assert.deepEqual(names(akhir, kembali, [asal]), []);
});

test('jumping over several steps ends with the right file', () => {
  assert.deepEqual(names(akhir, awal, [asal]), ['lama']);
  assert.deepEqual(names(awal, akhir, [lama]), ['asal']);
  const twice = new Map([...steps, [akhir.config, [{ ...swap, before: asal, after: null }]]]);
  assert.deepEqual(settleFiles([lama], fileMoves(line, awal, akhir, twice)), [{ slot: 'music', order: 0, asset: null }]);
});

test('a file picked after the reset is kept', () => {
  assert.deepEqual(names(kembali, geser, [song('baru')]), []);
  assert.deepEqual(names(kembali, geser, []), []);
});

test('a snapshot that left the history moves nothing', () => {
  assert.deepEqual(fileMoves(line, snap('lain'), kembali, steps), []);
});

test('renaming keeps the config and is not a step', () => {
  const renamed = { ...kembali, name: 'nama baru' };
  assert.deepEqual(fileMoves([...line.slice(0, 3), renamed], renamed, kembali, steps), []);
});
