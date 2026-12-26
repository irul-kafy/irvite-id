import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultHeroShowcaseConfig,
  normalizeHeroShowcaseConfig,
  resolveAdminShowcaseImageUrl,
  SHOWCASE_PRESET_LIBRARY,
} from '../../utils/hero-showcase';

test('Super Admin Showcase Studio & Navigation Contract', async (t) => {
  const shellPath = path.resolve(__dirname, '../../components/admin-shell.tsx');
  const pagePath = path.resolve(__dirname, './page.tsx');
  const apiRoutePath = path.resolve(__dirname, '../api/showcase/route.ts');
  const uploadRoutePath = path.resolve(__dirname, '../api/showcase/assets/route.ts');

  const shellSrc = fs.readFileSync(shellPath, 'utf8');
  const pageSrc = fs.readFileSync(pagePath, 'utf8');
  const apiRouteSrc = fs.readFileSync(apiRoutePath, 'utf8');
  const uploadRouteSrc = fs.readFileSync(uploadRoutePath, 'utf8');

  await t.test('AdminShell registers Showcase Landing strictly for SUPER_ADMIN', () => {
    assert.ok(shellSrc.includes("href: '/showcase'"));
    assert.ok(shellSrc.includes("label: 'Showcase Landing'"));
    assert.ok(
      /if\s*\(\s*item\.id\s*===\s*'showcase'\s*\)\s*\{\s*return\s+userRole\s*===\s*'SUPER_ADMIN';/m.test(
        shellSrc,
      ),
      'Showcase nav item must be restricted strictly to SUPER_ADMIN',
    );
  });

  await t.test('Showcase Studio page enforces SUPER_ADMIN guard and provides full CRUD + Live Phone Preview', () => {
    assert.ok(pageSrc.includes("userRole !== 'SUPER_ADMIN'"));
    assert.ok(pageSrc.includes('Simpan & Tayangkan'));
    assert.ok(pageSrc.includes('+ Tambah Slide'));
    assert.ok(pageSrc.includes('Live Preview HP'));
    assert.ok(pageSrc.includes('/api/showcase/assets'));
    assert.ok(pageSrc.includes('/api/showcase/reset'));
  });

  await t.test('Showcase BFF routes enforce CSRF origin validation and auth_token cookie checks', () => {
    assert.ok(apiRouteSrc.includes('isValidAdminOrigin(request)'));
    assert.ok(apiRouteSrc.includes("cookieStore.get('auth_token')"));
    assert.ok(uploadRouteSrc.includes('isValidAdminOrigin(request)'));
    assert.ok(uploadRouteSrc.includes("cookies()).get('auth_token')"));
  });

  await t.test('Showcase utilities normalize defaults, presets, and admin asset proxy URLs accurately', () => {
    const defaults = createDefaultHeroShowcaseConfig();
    assert.strictEqual(defaults.slides.length, 4);
    assert.ok(SHOWCASE_PRESET_LIBRARY.length >= 7);

    const normalized = normalizeHeroShowcaseConfig({
      autoSlideMs: 999999,
      slides: [],
    });
    assert.strictEqual(normalized.autoSlideMs, 15000);
    assert.strictEqual(normalized.slides.length, 4);

    const assetUuid = '123e4567-e89b-12d3-a456-426614174000';
    assert.strictEqual(
      resolveAdminShowcaseImageUrl(`/showcase/assets/${assetUuid}/file`),
      `/api/showcase/assets/${assetUuid}`,
    );
    assert.strictEqual(
      resolveAdminShowcaseImageUrl(`/templates/assets/${assetUuid}/file`),
      `/api/template-assets/${assetUuid}`,
    );
    assert.strictEqual(
      resolveAdminShowcaseImageUrl('/templates/sekar-kedaton/thumbnail.webp'),
      '/templates/sekar-kedaton/thumbnail.webp',
    );
  });

  await t.test('Showcase supports 3-phone configuration controls and preview in admin page', () => {
    assert.ok(pageSrc.includes('Layar tiap HP'));
    assert.ok(pageSrc.includes('HP depan'));
    assert.ok(pageSrc.includes('HP kiri belakang'));
    assert.ok(pageSrc.includes('HP kanan belakang'));
    assert.ok(pageSrc.includes('Bergantian otomatis'));
    assert.ok(pageSrc.includes('Pratinjau 3 HP'));

    const normalized = normalizeHeroShowcaseConfig({
      slides: createDefaultHeroShowcaseConfig().slides,
    });
    assert.deepStrictEqual(normalized.phones, {
      front: 'aetheria',
      left: 'sekar-kedaton',
      right: 'ranah-cinta',
      rotate: true,
    });
  });
});
