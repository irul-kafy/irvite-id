import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ORNAMENT_LIBRARY,
  ORNAMENT_LIBRARY_KEY_PATTERN,
  isOrnamentLibraryKey,
  ornamentLibraryItem,
  ornamentMaskStyle,
} from './ornament-library';

const LIBRARY_DIR = path.join(__dirname, '..', '..', '..', 'public', 'ornaments', 'library');

describe('ornament library', () => {
  it('matches public/ornaments/library/manifest.json exactly', () => {
    const manifest = JSON.parse(readFileSync(path.join(LIBRARY_DIR, 'manifest.json'), 'utf8'));
    assert.deepEqual(ORNAMENT_LIBRARY, manifest);
    assert.equal(ORNAMENT_LIBRARY.length, 30);
  });

  it('every item has a valid key, a known category, positive size and an svg file', () => {
    const categories = new Set(['bunga', 'daun', 'garis', 'bingkai', 'ikon']);
    const keys = new Set<string>();
    for (const item of ORNAMENT_LIBRARY) {
      assert.match(item.key, ORNAMENT_LIBRARY_KEY_PATTERN);
      assert.ok(!keys.has(item.key), `duplicate key ${item.key}`);
      keys.add(item.key);
      assert.ok(categories.has(item.category), `category of ${item.key}`);
      assert.ok(item.width > 0 && item.height > 0);
      assert.ok(existsSync(path.join(LIBRARY_DIR, `${item.key}.svg`)), `${item.key}.svg exists`);
    }
  });

  it('ornamentLibraryItem returns the manifest item, undefined for an unknown key', () => {
    assert.deepEqual(ornamentLibraryItem('bunga-melati'), {
      key: 'bunga-melati',
      label: 'Melati',
      category: 'bunga',
      width: 120,
      height: 104,
    });
    assert.equal(ornamentLibraryItem('bunga-tidak-ada'), undefined);
    assert.equal(ornamentLibraryItem('toString'), undefined);
    assert.equal(ornamentLibraryItem(''), undefined);
  });

  it('isOrnamentLibraryKey checks the key pattern only', () => {
    assert.equal(isOrnamentLibraryKey('bunga-melati'), true);
    assert.equal(isOrnamentLibraryKey('kunci-baru-1'), true);
    assert.equal(isOrnamentLibraryKey('Bunga'), false);
    assert.equal(isOrnamentLibraryKey('a/b'), false);
    assert.equal(isOrnamentLibraryKey('a'.repeat(61)), false);
    assert.equal(isOrnamentLibraryKey(''), false);
    assert.equal(isOrnamentLibraryKey(12), false);
  });

  it('ornamentMaskStyle masks the svg, fills with the colour and keeps the manifest ratio', () => {
    const item = ornamentLibraryItem('garis-gelombang')!;
    const style = ornamentMaskStyle(item, '#8a6d3b');
    assert.equal(style.maskImage, 'url(/ornaments/library/garis-gelombang.svg)');
    assert.equal(style.WebkitMaskImage, 'url(/ornaments/library/garis-gelombang.svg)');
    assert.equal(style.maskSize, 'contain');
    assert.equal(style.WebkitMaskSize, 'contain');
    assert.equal(style.maskPosition, 'center');
    assert.equal(style.WebkitMaskPosition, 'center');
    assert.equal(style.maskRepeat, 'no-repeat');
    assert.equal(style.WebkitMaskRepeat, 'no-repeat');
    assert.equal(style.backgroundColor, '#8a6d3b');
    assert.equal(style.aspectRatio, '240 / 30');
    assert.equal(style.width, '100%');
  });
});
