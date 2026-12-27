import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  effectivePortalBanner,
  formatPortalDateLine,
  isLongPortalTitle,
  resolvePortalBanner,
} from './portal-banner';
import { PortalBannerImage } from './portal-banner-image';
import { DashboardView } from './dashboard-view';
import { portalEvent } from './portal-fixture';

const UUID = '11111111-2222-3333-4444-555555555555';

describe('resolvePortalBanner', () => {
  it('uses exact catalog bannerPath without blur for all 6 coded designs', () => {
    const expected: Record<string, string> = {
      SEKAR_KEDATON: '/templates/sekar-kedaton/joglo-courtyard.webp',
      OPALINE_NOCTURNE: '/templates/opaline-nocturne/images/enchanted-forest.webp',
      AETHERIA: '/templates/aetheria/images/aetheria-world.webp',
      RANAH_CINTA: '/templates/ranah-cinta/ranah-landscape.webp',
      SWARGA_DEWATA: '/templates/swarga-dewata/bali-photo-0.webp',
      ROYAL_VELVET: '/templates/royal-velvet/gallery-3.webp',
    };
    for (const [themeCode, src] of Object.entries(expected)) {
      assert.deepEqual(
        resolvePortalBanner({ name: themeCode, themeCode, previewImageUrl: `/templates/assets/${UUID}/file` }),
        { src, blur: false },
      );
    }
  });

  it('uses Studio template previewImageUrl via API proxy with light blur', () => {
    assert.deepEqual(
      resolvePortalBanner({
        name: 'Studio Baru',
        themeCode: 'GENERIC',
        previewImageUrl: `/templates/assets/${UUID}/file`,
      }),
      { src: `/api-proxy/templates/assets/${UUID}/file`, blur: true },
    );
    assert.deepEqual(
      resolvePortalBanner({
        name: 'Studio HTTPS',
        themeCode: 'GENERIC',
        previewImageUrl: 'https://blob.example.com/cover.webp',
      }),
      { src: 'https://blob.example.com/cover.webp', blur: true },
    );
  });

  it('falls back to null (solid green) when Studio template has no cover or unsafe URL', () => {
    assert.equal(resolvePortalBanner({ name: 'Kosong', themeCode: 'GENERIC', previewImageUrl: null }), null);
    assert.equal(resolvePortalBanner({ name: 'Kosong', themeCode: 'GENERIC', previewImageUrl: '   ' }), null);
    assert.equal(resolvePortalBanner({ name: 'Kosong', themeCode: 'GENERIC', previewImageUrl: 'javascript:alert(1)' }), null);
  });

  it('falls back to null when no design is selected', () => {
    assert.equal(resolvePortalBanner(null), null);
  });

  it('falls back to null when banner image fails to load', () => {
    const banner = { src: '/templates/sekar-kedaton/joglo-courtyard.webp', blur: false };
    assert.deepEqual(effectivePortalBanner(banner, null), banner);
    assert.equal(effectivePortalBanner(banner, banner.src), null);
    assert.deepEqual(effectivePortalBanner(banner, '/other.webp'), banner);
  });
});

describe('portal banner presentation helpers', () => {
  it('marks long couple titles and formats date line cleanly', () => {
    assert.equal(isLongPortalTitle('Laras & Bagas'), false);
    assert.equal(isLongPortalTitle('Raden Ayu Kusumaningtyas & Bagaskara Adiputra'), true);
    const now = new Date('2026-12-26T00:00:00.000Z');
    const line = formatPortalDateLine('2027-12-19T00:00:00.000Z', now);
    assert.match(line, /19 Desember 2027, 358 hari lagi/);
  });

  it('renders decorative banner hidden from screen readers', () => {
    const html = renderToStaticMarkup(
      createElement(PortalBannerImage, {
        template: { name: 'Sekar Kedaton', themeCode: 'SEKAR_KEDATON' },
      }),
    );
    assert.match(html, /class="prt-gb"/);
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /alt=""/);
    assert.match(html, /joglo-courtyard\.webp/);
  });

  it('renders blurred img for Studio cover and solid green container when empty', () => {
    const studioHtml = renderToStaticMarkup(
      createElement(PortalBannerImage, {
        template: { name: 'Studio', themeCode: 'GENERIC', previewImageUrl: `/templates/assets/${UUID}/file` },
      }),
    );
    assert.match(studioHtml, /prt-gb__img--blur/);
    assert.match(studioHtml, new RegExp(`/api-proxy/templates/assets/${UUID}/file`));

    const emptyHtml = renderToStaticMarkup(createElement(PortalBannerImage, { template: null }));
    assert.match(emptyHtml, /aria-hidden="true"/);
    assert.doesNotMatch(emptyHtml, /<img/);
  });
});

describe('portal header & hero removal contracts', () => {
  it('DashboardView removes prt-hero and leaves h1 to PortalShell', () => {
    const html = renderToStaticMarkup(
      createElement(DashboardView, { event: portalEvent(), origin: 'https://irvite.test' }),
    );
    assert.doesNotMatch(html, /prt-hero/);
    assert.doesNotMatch(html, /<h1\b/);
    assert.match(html, /Aktifkan undangan/);
    assert.match(html, /id="persiapan"/);
    assert.match(html, /id="bagikan"/);
  });

  it('PortalShell renders h1 only on dashboard and moves preview controls to PreviewPane', () => {
    const shell = readFileSync(join(__dirname, 'portal-shell.tsx'), 'utf8');
    const preview = readFileSync(join(__dirname, 'preview-pane.tsx'), 'utf8');
    assert.match(shell, /PortalBannerImage/);
    assert.match(shell, /isDashboard\s*\?\s*\(\s*<h1/);
    assert.match(shell, /prt--kecil/);
    assert.match(preview, /prt-sisi/);
    assert.match(preview, /prt-tegak/);
    assert.match(preview, /Buka di tab baru/);
  });
});
