import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultPublicHeroShowcase,
  fetchPublicHeroShowcase,
  normalizePublicHeroShowcase,
  resolvePublicShowcaseImageUrl,
} from '../api/client';

test('Dynamic HeroPhoneShowcase & Public API Contract', async (t) => {
  await t.test('createDefaultPublicHeroShowcase provides 4 valid default templates', () => {
    const defaults = createDefaultPublicHeroShowcase();
    assert.strictEqual(defaults.slides.length, 4);
    assert.deepStrictEqual(
      defaults.slides.map((s) => s.id),
      ['aetheria', 'sekar-kedaton', 'ranah-cinta', 'opaline-nocturne'],
    );
  });

  await t.test('normalizePublicHeroShowcase sanitizes unsafe URLs, filters inactive slides, and falls back when empty', () => {
    const sanitized = normalizePublicHeroShowcase({
      version: 3,
      autoSlideMs: 5000,
      showIndicators: false,
      slides: [
        {
          id: 'custom-castle',
          isActive: true,
          name: 'Fairytale Castle',
          coupleNames: 'Arthur & Elena',
          demoUrl: 'javascript:alert(1)',
          bgImage: '//evil.com/bad.jpg',
          accentColor: '#e8c48a',
          emblemType: 'castle',
        },
        {
          id: 'hidden-slide',
          isActive: false,
          name: 'Hidden',
          coupleNames: 'A & B',
          demoUrl: '/templates',
          bgImage: '/templates/aetheria/thumbnail.webp',
        },
      ],
    });

    assert.strictEqual(sanitized.version, 3);
    assert.strictEqual(sanitized.autoSlideMs, 5000);
    assert.strictEqual(sanitized.showIndicators, false);
    assert.strictEqual(sanitized.slides.length, 1);
    assert.strictEqual(sanitized.slides[0].demoUrl, '/templates');
    assert.strictEqual(
      sanitized.slides[0].bgImage,
      '/templates/sekar-kedaton/thumbnail.webp',
    );
    assert.strictEqual(sanitized.slides[0].emblemType, 'castle');

    // Falls back to 4 defaults if all slides are inactive
    const fallback = normalizePublicHeroShowcase({
      slides: [{ id: 'off', isActive: false }],
    });
    assert.strictEqual(fallback.slides.length, 4);
  });

  await t.test('resolvePublicShowcaseImageUrl prefixes uploaded showcase and template assets with /api-proxy', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    assert.strictEqual(
      resolvePublicShowcaseImageUrl(`/showcase/assets/${uuid}/file`),
      `/api-proxy/showcase/assets/${uuid}/file`,
    );
    assert.strictEqual(
      resolvePublicShowcaseImageUrl(`/templates/assets/${uuid}/file`),
      `/api-proxy/templates/assets/${uuid}/file`,
    );
    assert.strictEqual(
      resolvePublicShowcaseImageUrl('/templates/aetheria/thumbnail.webp'),
      '/templates/aetheria/thumbnail.webp',
    );
  });

  await t.test('fetchPublicHeroShowcase falls back gracefully on non-200 or network failure', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response('Internal Error', { status: 500 })) as typeof fetch;
      const onError = await fetchPublicHeroShowcase();
      assert.strictEqual(onError.slides.length, 4);

      globalThis.fetch = (async () => {
        throw new Error('Network offline');
      }) as typeof fetch;
      const onThrow = await fetchPublicHeroShowcase();
      assert.strictEqual(onThrow.slides.length, 4);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test('UndanganLandingPage wires fetchPublicHeroShowcase into HeroPhoneShowcase with LCP priority', () => {
    const undanganPage = fs.readFileSync(
      path.resolve(__dirname, '../app/undangan/page.tsx'),
      'utf8',
    );
    const showcaseComp = fs.readFileSync(
      path.resolve(__dirname, './hero-phone-showcase.tsx'),
      'utf8',
    );

    assert.ok(undanganPage.includes('fetchPublicHeroShowcase()'));
    assert.ok(undanganPage.includes('<HeroPhoneShowcase showcase={showcase} />'));
    assert.ok(
      showcaseComp.includes("fetchPriority={safeIdx === 0 ? 'high' : 'low'}"),
    );
  });
});
