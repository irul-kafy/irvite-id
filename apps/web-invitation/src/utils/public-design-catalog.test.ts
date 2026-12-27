import test from 'node:test';
import assert from 'node:assert';
import { getCatalogTemplates } from '../catalog';
import {
  filterDesignsByStyle,
  formatRupiah,
  getPublicDesignMeta,
} from './public-design-catalog';
import { normalizePublicShowcasePhones, type PublicHeroShowcaseSlide } from '../api/client';

test('public design catalog helpers', async (t) => {
  const templates = getCatalogTemplates();

  await t.test('filters templates accurately by style category', () => {
    assert.strictEqual(filterDesignsByStyle(templates, 'semua').length, templates.length);
    const adat = filterDesignsByStyle(templates, 'adat');
    const fantasi = filterDesignsByStyle(templates, 'fantasi');
    const eropa = filterDesignsByStyle(templates, 'eropa');
    assert.strictEqual(adat.length, 3);
    assert.strictEqual(fantasi.length, 2);
    assert.strictEqual(eropa.length, 1);
    assert.ok(eropa[0].slug === 'royal-velvet');
  });

  await t.test('returns valid pastel bg and inner image for every approved design', () => {
    for (const tpl of templates) {
      const meta = getPublicDesignMeta(tpl);
      assert.ok(meta.pastelBg.startsWith('#'));
      assert.ok(meta.innerImagePath.startsWith('/templates/'));
    }
  });

  await t.test('formats rupiah with thousand dot separators', () => {
    assert.strictEqual(formatRupiah(149000), 'Rp 149.000');
    assert.strictEqual(formatRupiah(1149000), 'Rp 1.149.000');
  });

  await t.test('normalizePublicShowcasePhones handles < 3 active slides cleanly', () => {
    const slides = [
      { id: 'a' },
      { id: 'b' },
    ] as PublicHeroShowcaseSlide[];
    assert.deepStrictEqual(normalizePublicShowcasePhones(undefined, slides), {
      front: 'a',
      left: 'b',
      right: '',
      rotate: true,
    });
  });
});
