import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { getCatalogTemplates } from '../catalog';
import {
  filterDesignsByStyle,
  formatRupiah,
  getPublicDesignMeta,
} from './public-design-catalog';
import {
  normalizePublicShowcasePhones,
  resolvePublicShowcaseImageUrl,
  type PublicHeroShowcaseSlide,
} from '../api/client';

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

  await t.test('returns valid pastel bg and existing distinct inner webp image for every approved design', () => {
    const publicDir = fs.existsSync(path.resolve(process.cwd(), 'public'))
      ? path.resolve(process.cwd(), 'public')
      : path.resolve(process.cwd(), 'apps/web-invitation/public');
    for (const tpl of templates) {
      const meta = getPublicDesignMeta(tpl);
      assert.ok(meta.pastelBg.startsWith('#'));
      assert.ok(meta.innerImagePath.startsWith('/templates/'));
      assert.ok(meta.innerImagePath.endsWith('.webp'));
      assert.notStrictEqual(meta.innerImagePath, tpl.thumbnailPath);
      const fullPath = path.join(publicDir, meta.innerImagePath.replace(/^\//, ''));
      assert.ok(fs.existsSync(fullPath), `Missing inner image: ${fullPath}`);
    }
  });

  await t.test('normalizes legacy /api/v1 template asset URLs through /api-proxy', () => {
    assert.strictEqual(
      resolvePublicShowcaseImageUrl('/api/v1/templates/assets/11111111-1111-4111-8111-111111111111/file'),
      '/api-proxy/templates/assets/11111111-1111-4111-8111-111111111111/file',
    );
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
