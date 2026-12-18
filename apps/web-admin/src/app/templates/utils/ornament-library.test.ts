import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ORNAMENT_CATEGORIES,
  ORNAMENT_LIBRARY,
  ornamentLibraryItem,
  ornamentLibraryUrl,
  ornamentMaskStyle,
  ornamentsInCategory,
} from './ornament-library';

const MANIFEST = path.join(
  __dirname,
  '..', '..', '..', '..', '..', 'web-invitation', 'public', 'ornaments', 'library', 'manifest.json',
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
