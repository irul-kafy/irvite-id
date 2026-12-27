import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ORNAMENT_THUMB_INK,
  ornamentThumbColor,
  ORNAMENT_CATEGORIES,
  ORNAMENT_LIBRARY,
  ornamentLibraryItem,
  ornamentLibraryUrl,
  ornamentMaskStyle,
  ornamentsInCategory,
} from './ornament-library';

const MANIFEST = path.join(
  __dirname,
  '..', '..', '..', '..', 'apps', 'web-invitation', 'public', 'ornaments', 'library', 'manifest.json',
);

test('ORNAMENT_LIBRARY equals web-invitation public/ornaments/library/manifest.json', () => {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  assert.deepStrictEqual(ORNAMENT_LIBRARY, manifest);
});

test('categories: Bunga, Daun, Garis, Bingkai, Ikon cover every item', () => {
  assert.deepStrictEqual(
    ORNAMENT_CATEGORIES.map((c) => [c.key, c.label]),
    [
      ['bunga', 'Bunga'],
      ['daun', 'Daun'],
      ['garis', 'Garis'],
      ['bingkai', 'Bingkai'],
      ['ikon', 'Ikon'],
    ],
  );
  const total = ORNAMENT_CATEGORIES.reduce((n, c) => n + ornamentsInCategory(c.key).length, 0);
  assert.strictEqual(total, ORNAMENT_LIBRARY.length);
  assert.ok(ornamentsInCategory('garis').every((i) => i.category === 'garis'));
});

test('ornamentLibraryItem / url / mask style', () => {
  assert.strictEqual(ornamentLibraryItem('garis-swash'), undefined);
  assert.strictEqual(ornamentLibraryItem('bunga-melati')?.label, 'Melati');
  assert.strictEqual(
    ornamentLibraryUrl('http://localhost:3002', 'ikon-hati'),
    'http://localhost:3002/ornaments/library/ikon-hati.svg',
  );
  const item = ornamentLibraryItem('ikon-hati')!;
  const style = ornamentMaskStyle(item, '#C5A365', 'https://irvite-id.vercel.app');
  assert.strictEqual(style.maskImage, 'url("https://irvite-id.vercel.app/ornaments/library/ikon-hati.svg")');
  assert.strictEqual(style.WebkitMaskImage, style.maskImage);
  assert.strictEqual(style.backgroundColor, '#C5A365');
  assert.strictEqual(style.aspectRatio, '100 / 90');
  assert.strictEqual(style.maskSize, 'contain');
});

test('ornamentThumbColor: keeps a readable theme colour, falls back to ink when it is too light on white', () => {
  assert.strictEqual(ORNAMENT_THUMB_INK, '#1c2420');
  assert.strictEqual(ornamentThumbColor('#C5A365'), '#C5A365');
  assert.strictEqual(ornamentThumbColor('#19382C'), '#19382C');
  assert.strictEqual(ornamentThumbColor('#FFFFF0'), ORNAMENT_THUMB_INK, 'ivory');
  assert.strictEqual(ornamentThumbColor('#F5F0E6'), ORNAMENT_THUMB_INK, 'cream');
  assert.strictEqual(ornamentThumbColor('#fff'), ORNAMENT_THUMB_INK, 'short hex');
  assert.strictEqual(ornamentThumbColor(''), ORNAMENT_THUMB_INK, 'missing');
  assert.strictEqual(ornamentThumbColor('rgb(1,2,3)'), ORNAMENT_THUMB_INK, 'unparsable');
});
