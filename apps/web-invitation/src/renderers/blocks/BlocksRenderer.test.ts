/* eslint-disable @typescript-eslint/no-explicit-any */
// Node test runner: stub CSS imports and next/font (only usable inside Next).
require.extensions['.css'] = (module: any) => {
  module.exports = {};
};
const fontPath = require.resolve('next/font/google');
const fakeFont = (name: string) => () => ({ className: `font-${name}` });
require.cache[fontPath] = {
  id: fontPath,
  filename: fontPath,
  loaded: true,
  exports: {
    Inter: fakeFont('inter'),
    Playfair_Display: fakeFont('playfair'),
    Lora: fakeFont('lora'),
    Montserrat: fakeFont('montserrat'),
  },
} as any;

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let GenericTheme: typeof import('../themes/generic').default;
let RenderTheme: typeof import('../registry').RenderTheme;
let BlocksRenderer: typeof import('./BlocksRenderer').BlocksRenderer;
let snapGuidesEqual: typeof import('./BlocksRenderer').snapGuidesEqual;
let resolveBindingText: typeof import('./bindings').resolveBindingText;
let normalizeConfig: typeof import('../../utils/config-normalizer').normalizeConfig;

before(async () => {
  GenericTheme = (await import('../themes/generic')).default;
  RenderTheme = (await import('../registry')).RenderTheme;
  const blocksMod = await import('./BlocksRenderer');
  BlocksRenderer = blocksMod.BlocksRenderer;
  snapGuidesEqual = blocksMod.snapGuidesEqual;
  resolveBindingText = (await import('./bindings')).resolveBindingText;
  normalizeConfig = (await import('../../utils/config-normalizer')).normalizeConfig;
});

const FIXTURE_DIR = path.join(__dirname, '__fixtures__');

/** Countdown values depend on "now"; everything else is deterministic. */
function stabilize(html: string): string {
  return html.replace(/(gt-countdown__value">)\d+/g, '$1#');
}

function matchFixture(name: string, html: string) {
  const file = path.join(FIXTURE_DIR, `${name}.html`);
  const stable = stabilize(html).replace(/\r\n/g, '\n');
  if (process.env.UPDATE_FIXTURES === '1') {
    writeFileSync(file, stable, 'utf8');
  } else if (!existsSync(file)) {
    // A deleted fixture must fail, not silently regenerate. Create or refresh with UPDATE_FIXTURES=1.
    assert.fail(`Fixture ${name}.html is missing; run the tests with UPDATE_FIXTURES=1 to create it`);
  }
  assert.equal(stable, readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
}

const baseEvent = {
  title: 'Pernikahan Raka & Sinta',
  description: 'Deskripsi acara',
  eventDate: '2026-10-18T00:00:00Z',
  locationDetails: 'Gedung Serbaguna, Jakarta',
  slug: 'raka-sinta',
  content: {
    partnerOneName: 'Raka',
    partnerTwoName: 'Sinta',
    timeZone: 'Asia/Makassar',
    ceremonies: [
      { title: 'Akad', startDateTime: '2026-10-18T08:30', venue: 'Masjid Agung', address: 'Jl. Merdeka 1' },
    ],
    giftAccounts: [{ bankName: 'BCA', accountNumber: '123', accountName: 'Raka' }],
  },
};

const assets = [
  { slot: 'background', src: '/templates/bg.jpg', order: 0, mimeType: 'image/jpeg' },
  { slot: 'ornament', src: '/templates/orn0.png', order: 0, mimeType: 'image/png' },
  { slot: 'image', src: '/templates/img0.jpg', order: 0, mimeType: 'image/jpeg' },
];

const legacyConfig = {
  version: 1,
  theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
  sections: [
    { id: 'hero', enabled: true, order: 1, variant: 'default' },
    { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
    { id: 'location', enabled: true, order: 3, variant: 'default' },
    { id: 'greeting', enabled: true, order: 4, variant: 'default' },
    { id: 'rsvp', enabled: true, order: 5, variant: 'default' },
    { id: 'gallery', enabled: true, order: 6, variant: 'default' },
    { id: 'guestQr', enabled: true, order: 7, variant: 'default' },
    { id: 'countdown', enabled: true, order: 8, variant: 'default' },
    { id: 'closing', enabled: true, order: 9, variant: 'default' },
  ],
};

const legacyCanvasConfig = {
  ...legacyConfig,
  canvasElements: [
    { id: 'c1', kind: 'text', label: 'Judul', scope: 'cover', x: 50, y: 30, width: 80, zIndex: 2, opacity: 1, bindingKey: 'coupleTitle' },
    { id: 'c2', kind: 'button', label: 'Buka', scope: 'cover', x: 50, y: 80, width: 50, zIndex: 3, opacity: 1, buttonAction: 'open-cover', text: 'Buka' },
    { id: 'p1', kind: 'photoFrame', label: 'Foto', scope: 'page', x: 50, y: 20, width: 60, zIndex: 1, opacity: 1 },
    { id: 'p2', kind: 'text', label: 'Intro', scope: 'page', x: 50, y: 60, width: 80, zIndex: 1, opacity: 1, bindingKey: 'introText' },
    { id: 'p3', kind: 'ornament', label: 'Orn', scope: 'page', x: 10, y: 10, width: 20, zIndex: 1, opacity: 1, assetOrder: 0 },
  ],
};

function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(React.createElement(GenericTheme, props as any));
}

describe('GenericTheme legacy output is unchanged', () => {
  it('default config, public mode (cover shown)', () => {
    matchFixture(
      'legacy-default-public',
      render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: null } } }),
    );
  });

  it('full legacy config, preview, personal guest', () => {
    matchFixture(
      'legacy-full-preview',
      render({
        data: {
          event: baseEvent,
          template: { themeCode: 'GENERIC', config: legacyConfig, assets },
          media: [],
          guest: { name: 'Budi', customGreeting: 'Halo', maxPax: 2 },
          invitation: { customMessage: 'Datang ya' },
          rsvp: { response: 'PENDING', pax: null, canRespond: true },
        },
        uniqueCode: 'abc123',
        isPreview: true,
        mode: 'PERSONAL',
      }),
    );
  });

  it('legacy canvas config, cover and page', () => {
    const data = {
      event: baseEvent,
      template: { themeCode: 'GENERIC', config: legacyCanvasConfig, assets },
      media: [],
    };
    matchFixture('legacy-canvas-cover', render({ data, isPreview: true, previewFocus: 'cover' }));
    matchFixture('legacy-canvas-page', render({ data, isPreview: true, previewFocus: 'page', selectedLayerId: 'p2' }));
  });
});

// ── Blocks mode ──────────────────────────────────────────────────────────────

function textEl(id: string, extra: Record<string, unknown> = {}) {
  return { id, kind: 'text', label: id, scope: 'page', positionMode: 'flow', x: 0, y: 0, width: 390, zIndex: 1, opacity: 1, ...extra };
}

function blocksConfig(blocks: unknown[]) {
  return { ...legacyConfig, layoutMode: 'blocks', blocks };
}

function blockHtml(html: string, id: string): string {
  const start = html.indexOf(`data-block-id="${id}"`);
  assert.ok(start >= 0, `block ${id} rendered`);
  const next = html.indexOf('data-block-id="', start + 1);
  return html.slice(start, next < 0 ? undefined : next);
}

const coverBlock = {
  id: 'cv',
  kind: 'cover',
  label: 'Sampul',
  height: { mode: 'screen' },
  elements: [textEl('title', { bindingKey: 'coupleTitle', positionMode: 'free', x: 20, y: 300, width: 350 })],
};

describe('GenericTheme blocks branch', () => {
  it('renders cover then greeting as data-block-id sections in order', () => {
    const html = render({
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock, { id: 'gr', kind: 'greeting', label: 'Salam', elements: [textEl('t1', { text: 'Halo semua' })] }]), assets } },
    });
    const ids = [...html.matchAll(/data-block-id="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, ['cv', 'gr']);
    assert.match(html, /<section[^>]*data-block-id="cv"[^>]*id="blk-cv"|<section[^>]*id="blk-cv"[^>]*data-block-id="cv"/);
    assert.match(html, /Halo semua/);
    assert.doesNotMatch(html, /gt-hero|gt-rsvp-qr-section/);
  });

  it('omits hidden blocks in public mode and dims them in preview', () => {
    const config = blocksConfig([coverBlock, { id: 'hb', kind: 'custom', label: 'X', hidden: true, elements: [textEl('t', { text: 'Rahasia' })] }]);
    const pub = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets } } });
    assert.doesNotMatch(pub, /data-block-id="hb"/);
    assert.doesNotMatch(pub, /Rahasia/);
    const prev = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets } }, isPreview: true });
    assert.match(blockHtml(prev, 'hb'), /Disembunyikan/);
  });

  it('coupleTitle binding shows the couple of the event', () => {
    const html = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock]), assets } } });
    assert.match(blockHtml(html, 'cv'), /Raka &amp; Sinta/);
  });

  it('partnerOneName with empty content falls back to fallbackText', () => {
    const event = { ...baseEvent, content: {} };
    const config = blocksConfig([coverBlock, { id: 'c2', kind: 'custom', label: 'C', elements: [textEl('p1', { bindingKey: 'partnerOneName', fallbackText: 'Mempelai Pria', text: 'abaikan' })] }]);
    const html = render({ data: { event, template: { themeCode: 'GENERIC', config, assets } } });
    assert.match(blockHtml(html, 'c2'), /Mempelai Pria/);
    assert.doesNotMatch(blockHtml(html, 'c2'), /abaikan/);
  });

  it('missing imageAssetOrder falls back to the block color (no broken img)', () => {
    const config = blocksConfig([
      coverBlock,
      { id: 'im', kind: 'custom', label: 'Foto', elements: [textEl('t', { text: 'isi' })], background: { type: 'image', imageAssetOrder: 5, color: '#123456', fit: 'cover' } },
    ]);
    const html = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets } } });
    const block = blockHtml(html, 'im');
    assert.doesNotMatch(block, /<img/);
    assert.match(block, /background-color:#123456/);
  });

  it('existing image asset renders an <img>; first block after cover is eager', () => {
    const config = blocksConfig([
      coverBlock,
      { id: 'a', kind: 'custom', label: 'A', elements: [], background: { type: 'image', imageAssetOrder: 0, fit: 'contain' } },
      { id: 'b', kind: 'custom', label: 'B', elements: [], background: { type: 'image', imageAssetOrder: 0, fit: 'cover', overlay: { direction: 'bottom', color: '#000000', opacity: 0.5, reach: 60 } } },
    ]);
    const html = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets } } });
    assert.match(blockHtml(html, 'a'), /<img[^>]*src="\/templates\/img0.jpg"[^>]*loading="eager"|<img[^>]*loading="eager"[^>]*src="\/templates\/img0.jpg"/);
    assert.match(blockHtml(html, 'a'), /object-fit:contain/);
    assert.match(blockHtml(html, 'b'), /loading="lazy"/);
    assert.match(blockHtml(html, 'b'), /linear-gradient\(to top, rgba\(0, 0, 0, 0.5\) 0%, transparent 60%\)/);
  });

  it('widget elements render the GenericTheme widget; widgets without data render nothing', () => {
    const config = blocksConfig([
      coverBlock,
      { id: 'w', kind: 'eventDetails', label: 'Acara', elements: [
        { ...textEl('wd'), kind: 'widget', widgetKey: 'eventDetails' },
        { ...textEl('wg'), kind: 'widget', widgetKey: 'gallery' },
      ] },
    ]);
    const html = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] } });
    const block = blockHtml(html, 'w');
    assert.match(block, /gt-event-details/);
    assert.doesNotMatch(block, /gt-gallery/);
    assert.doesNotMatch(block, /data-element-id="wg"/);
  });

  it('gallery widget without galleryLayout renders byte-identical legacy markup', () => {
    const config = blocksConfig([
      coverBlock,
      { id: 'gl', kind: 'gallery', label: 'Galeri', elements: [
        { ...textEl('g1'), kind: 'widget', widgetKey: 'gallery', sampleImageOrders: [0] },
      ] },
    ]);
    const media = [
      { type: 'PHOTO', order: 0, src: '/media/a.jpg' },
      { type: 'VIDEO', order: 1, src: '/media/b.mp4' },
      { type: 'PHOTO', order: 2, src: '/media/c.jpg' },
    ];
    const pub = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media }, isOpened: true });
    matchFixture('blocks-gallery-legacy-public', blockHtml(pub, 'gl'));
    const prev = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] }, isPreview: true });
    matchFixture('blocks-gallery-legacy-preview', blockHtml(prev, 'gl'));
  });

  describe('gallery widget with galleryLayout', () => {
    const galleryCfg = (extra: Record<string, unknown>) =>
      blocksConfig([
        coverBlock,
        { id: 'gl', kind: 'gallery', label: 'Galeri', elements: [
          { ...textEl('g1'), kind: 'widget', widgetKey: 'gallery', ...extra },
        ] },
      ]);
    const renderGl = (extra: Record<string, unknown>, opts: { isPreview?: boolean; media?: unknown[] } = {}) =>
      blockHtml(
        render({
          data: { event: baseEvent, template: { themeCode: 'GENERIC', config: galleryCfg(extra), assets }, media: opts.media ?? [] },
          isPreview: opts.isPreview ?? false,
          isOpened: true,
        }),
        'gl',
      );

    it('preview grid3 shows resolvable sample photos as lazy buttons', () => {
      const html = renderGl({ galleryLayout: 'grid3', sampleImageOrders: [0, 7] }, { isPreview: true });
      assert.match(html, /gt-gallery__grid--grid3/);
      const cells = html.match(/<button type="button" class="gt-gallery__cell"/g) ?? [];
      assert.equal(cells.length, 1);
      assert.match(html, /<img[^>]*src="\/templates\/img0.jpg"/);
      assert.match(html, /alt="Foto galeri 1"/);
      assert.match(html, /loading="lazy"/);
      assert.match(html, /decoding="async"/);
      assert.match(html, /<h2 class="gt-section-title font-playfair"[^>]*>Galeri<\/h2>/);
      assert.doesNotMatch(html, /media-gallery|gt-gallery-placeholder/);
    });

    it('preview without resolvable samples shows placeholderCount placeholder cells', () => {
      const html = renderGl({ galleryLayout: 'grid3', sampleImageOrders: [9] }, { isPreview: true });
      assert.equal((html.match(/gt-gallery__cell--placeholder/g) ?? []).length, 6);
      assert.doesNotMatch(html, /<img/);
      assert.equal((renderGl({ galleryLayout: 'grid2' }, { isPreview: true }).match(/gt-gallery__cell--placeholder/g) ?? []).length, 4);
    });

    it('public page uses gallery-slot PHOTO media only and renders nothing without photos', () => {
      const media = [
        { type: 'PHOTO', slot: 'gallery', order: 0, src: '/media/a.jpg' },
        { type: 'VIDEO', slot: 'gallery', order: 1, src: '/media/b.mp4' },
      ];
      const html = renderGl({ galleryLayout: 'grid2', sampleImageOrders: [0] }, { media });
      assert.match(html, /src="\/api-proxy\/media\/a.jpg"/);
      assert.doesNotMatch(html, /b\.mp4|<video|templates\/img0/);
      const empty = renderGl({ galleryLayout: 'grid2' }, { media: [media[1]] });
      assert.doesNotMatch(empty, /gt-gallery|data-element-id="g1"/);
    });

    it('public page never shows QRIS, hero or slotless photos in a layout gallery', () => {
      const media = [
        { type: 'PHOTO', slot: 'qris', order: 0, src: '/media/qris.png' },
        { type: 'PHOTO', slot: 'hero', order: 1, src: '/media/hero.jpg' },
        { type: 'PHOTO', order: 2, src: '/media/loose.jpg' },
        { type: 'PHOTO', slot: 'gallery', order: 3, src: '/media/g1.jpg' },
      ];
      const html = renderGl({ galleryLayout: 'grid2' }, { media });
      assert.match(html, /src="\/api-proxy\/media\/g1.jpg"/);
      assert.doesNotMatch(html, /qris\.png|hero\.jpg|loose\.jpg/);
      assert.equal((html.match(/<button type="button" class="gt-gallery__cell"/g) ?? []).length, 1);
      const onlyOthers = renderGl({ galleryLayout: 'grid2' }, { media: media.slice(0, 3) });
      assert.doesNotMatch(onlyOthers, /gt-gallery/);
    });

    it('a blank title renders no heading', () => {
      const html = renderGl({ galleryLayout: 'grid2', galleryTitle: '  ', sampleImageOrders: [0] }, { isPreview: true });
      assert.doesNotMatch(html, /<h2/);
      assert.match(html, /gt-gallery__grid--grid2/);
    });

    it('title, gap, radius and aspect come from settings', () => {
      const html = renderGl(
        { galleryLayout: 'grid2', galleryAspect: '16:9', galleryGapPx: 4, galleryRadiusPx: 0, galleryTitle: 'Momen Kami', sampleImageOrders: [0] },
        { isPreview: true },
      );
      assert.match(html, />Momen Kami<\/h2>/);
      assert.match(html, /--gt-gallery-gap:4px/);
      assert.match(html, /--gt-gallery-radius:0px/);
      assert.match(html, /--gt-gallery-aspect:16 \/ 9/);
      const noTitle = renderGl({ galleryLayout: 'grid2', galleryShowTitle: false, sampleImageOrders: [0] }, { isPreview: true });
      assert.doesNotMatch(noTitle, /<h2/);
    });

    it('masonry uses original aspect', () => {
      const masonry = renderGl({ galleryLayout: 'masonry', galleryAspect: '1:1', sampleImageOrders: [0] }, { isPreview: true });
      assert.match(masonry, /gt-gallery__grid--masonry/);
      assert.match(masonry, /--gt-gallery-aspect:auto/);
    });

    describe('slide layouts', () => {
      const photoMedia = (n: number) =>
        Array.from({ length: n }, (_, i) => ({ type: 'PHOTO', slot: 'gallery', order: i, src: `/media/p${i}.jpg` }));
      const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

      it('slide: horizontal scroll-snap track, one photo per page, dots and arrows', () => {
        const html = renderGl({ galleryLayout: 'slide' }, { media: photoMedia(3) });
        assert.doesNotMatch(html, /gt-gallery__grid/);
        assert.match(html, /class="gt-gallery__track gt-gallery__track--x"/);
        assert.equal(count(html, /class="gt-gallery__page"/g), 3);
        assert.equal(count(html, /<button type="button" class="gt-gallery__cell"/g), 3);
        assert.match(html, /--gt-gallery-aspect:4 \/ 5/);
        assert.match(html, /loading="lazy"/);
        for (const n of [1, 2, 3]) assert.match(html, new RegExp(`<button[^>]*aria-label="Ke foto ${n}"`));
        assert.match(html, /<button[^>]*aria-label="Foto sebelumnya"/);
        assert.match(html, /<button[^>]*aria-label="Foto berikutnya"/);
        assert.match(html, /aria-label="Ke foto 1"[^>]*aria-current="true"|aria-current="true"[^>]*aria-label="Ke foto 1"/);
        // The first-page arrow stays focusable: aria-disabled, never the disabled attribute.
        assert.match(html, /aria-label="Foto sebelumnya" aria-disabled="true"/);
        assert.doesNotMatch(html, /aria-label="Foto berikutnya" aria-disabled/);
        assert.doesNotMatch(html, /\sdisabled=""/);
      });

      it('slide with original aspect shows the whole photo in a 4:5 frame', () => {
        const html = renderGl({ galleryLayout: 'slide', galleryAspect: 'original' }, { media: photoMedia(2) });
        assert.match(html, /--gt-gallery-aspect:4 \/ 5/);
        assert.match(html, /gt-gallery__cell gt-gallery__cell--contain/);
        const square = renderGl({ galleryLayout: 'slide', galleryAspect: '1:1' }, { media: photoMedia(2) });
        assert.match(square, /--gt-gallery-aspect:1 \/ 1/);
        assert.doesNotMatch(square, /gt-gallery__cell--contain/);
      });

      it('slideDown4 pages 4 photos vertically; slideLeft4 pages 4 tall photos sideways', () => {
        const down = renderGl({ galleryLayout: 'slideDown4' }, { media: photoMedia(9) });
        assert.match(down, /gt-gallery__track gt-gallery__track--y/);
        assert.equal(count(down, /class="gt-gallery__page"/g), 3);
        assert.match(down, /--gt-gallery-ratio:1\.25/);
        // slideDown4 pages by dots (on by default) and sideways swipe; arrows stay off by default.
        assert.equal(count(down, /aria-label="Ke foto \d+"/g), 3);
        assert.doesNotMatch(down, /Foto sebelumnya/);
        const left = renderGl({ galleryLayout: 'slideLeft4' }, { media: photoMedia(8) });
        assert.match(left, /gt-gallery__track gt-gallery__track--x/);
        assert.equal(count(left, /class="gt-gallery__page"/g), 2);
        assert.match(left, /--gt-gallery-aspect:1 \/ 2/);
      });

      it('dots and arrows follow settings and hide with one page', () => {
        const off = renderGl({ galleryLayout: 'slide', galleryDots: false, galleryArrows: false }, { media: photoMedia(3) });
        assert.doesNotMatch(off, /Ke foto|Foto sebelumnya|Foto berikutnya/);
        const one = renderGl({ galleryLayout: 'slideDown4', galleryDots: true, galleryArrows: true }, { media: photoMedia(4) });
        assert.doesNotMatch(one, /Ke foto|Foto sebelumnya|Foto berikutnya/);
      });

      it('slidePreview adds a thumbnail strip with the active one marked', () => {
        const html = renderGl({ galleryLayout: 'slidePreview', galleryDots: false }, { media: photoMedia(3) });
        assert.equal(count(html, /class="gt-gallery__thumb( gt-gallery__thumb--active)?"/g), 3);
        assert.equal(count(html, /gt-gallery__thumb--active/g), 1);
        assert.match(html, /class="gt-gallery__thumb gt-gallery__thumb--active"[^>]*aria-label="Ke foto 1"/);
        assert.doesNotMatch(renderGl({ galleryLayout: 'slide' }, { media: photoMedia(3) }), /gt-gallery__thumb/);
      });

      it('preview without photos shows one page of placeholders, no controls', () => {
        const html = renderGl({ galleryLayout: 'slideDown4' }, { isPreview: true });
        assert.equal(count(html, /gt-gallery__cell--placeholder/g), 4);
        assert.equal(count(html, /class="gt-gallery__page"/g), 1);
        assert.doesNotMatch(html, /Ke foto|Foto sebelumnya|gt-gallery__thumb/);
      });
    });
  });

  it('blocks.css: the slideDown4 track never takes page scroll', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    const rule = /\.gt-gallery__track--y\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    assert.match(rule, /overflow-y:\s*hidden/);
    assert.match(rule, /touch-action:\s*pan-y/);
    assert.doesNotMatch(rule, /overflow-y:\s*auto/);
  });

  it('blocks.css styles the gallery grids', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    assert.match(css, /\.gt-gallery__grid--grid3\s*\{[^}]*repeat\(3/);
    assert.match(css, /\.gt-gallery__grid--masonry\s*\{[^}]*columns:/);
    assert.match(css, /break-inside:\s*avoid/);
  });

  it('blocks.css: masonry has no gap after the last cell; slide tracks scroll-snap', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    assert.match(css, /\.gt-gallery__grid--masonry \.gt-gallery__cell:last-child\s*\{[^}]*margin-bottom:\s*0/);
    assert.match(css, /\.gt-gallery__track--x\s*\{[^}]*scroll-snap-type:\s*x mandatory/);
    assert.match(css, /\.gt-gallery__track--y\s*\{[^}]*scroll-snap-type:\s*y mandatory/);
    assert.match(css, /\.gt-gallery__thumb\s*\{[^}]*width:\s*56px[^}]*height:\s*56px/);
  });

  it('desktop column is capped at 480px over the theme background', () => {
    const html = render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock]), assets } } });
    assert.match(html, /gt-blocks-page[^>]*background-color:#fff8f0/);
    assert.match(html, /max-width:480px/);
  });
});

describe('BlocksRenderer', () => {
  const baseProps = {
    isOpened: true,
    onOpenCover: () => undefined,
    renderElement: (el: any) => React.createElement('span', null, `EL:${el.id}`),
    renderWidget: () => null,
    resolveImageAsset: () => undefined,
    themeBackground: '#ffffff',
    isPreview: false,
    selectedLayerId: null,
    selectedBlockId: null,
    scrollToBlockId: null,
  };

  function blocksOf(blocks: unknown[]) {
    return normalizeConfig({ version: 1, layoutMode: 'blocks', blocks }).blocks!;
  }

  it('positions a bottom-anchored free element inside a screen block (390x844 default)', () => {
    const blocks = blocksOf([
      { ...coverBlock, elements: [] },
      { id: 's', kind: 'custom', label: 'S', height: { mode: 'screen' }, elements: [textEl('btn', { positionMode: 'free', anchorY: 'bottom', x: 45, y: 744, width: 300 })] },
    ]);
    const html = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks } as any));
    const block = blockHtml(html, 's');
    assert.match(block, /height:844px/);
    assert.match(block, /left:45px;top:744px;width:300px/);
    assert.match(block, /EL:btn/);
  });

  it('shows the cover block full-screen until opened, with fallback image when background is none', () => {
    const blocks = blocksOf([{ ...coverBlock, background: { type: 'none' } }, { id: 'g', kind: 'greeting', label: 'G', elements: [] }]);
    const closed = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks, isOpened: false, fallbackCoverImage: '/templates/bg.jpg' } as any));
    assert.match(closed, /gt-cover/);
    assert.match(blockHtml(closed, 'cv'), /\/templates\/bg.jpg/);
    const opened = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks } as any));
    assert.doesNotMatch(opened, /data-block-id="cv"/);
    assert.match(opened, /data-block-id="g"/);
  });

  it('cover with background none and no fallback image uses the dark legacy backdrop, not the theme color', () => {
    const blocks = blocksOf([{ ...coverBlock, background: { type: 'none' } }, { id: 'g', kind: 'greeting', label: 'G', elements: [] }]);
    const closed = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks, isOpened: false } as any));
    const coverTag = closed.match(/<div class="gt-cover[^"]*"[^>]*>/)![0];
    assert.match(coverTag, /#1a1208/);
    assert.doesNotMatch(coverTag, /#ffffff/);
  });

  it('cover with background none in revision 2 uses themeBackground, not the dark legacy backdrop', () => {
    const blocks = blocksOf([{ ...coverBlock, background: { type: 'none' } }, { id: 'g', kind: 'greeting', label: 'G', elements: [] }]);
    const closed = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, renderRevision: 2, blocks, isOpened: false } as any));
    const coverTag = closed.match(/<div class="gt-cover[^"]*"[^>]*>/)![0];
    assert.match(coverTag, /#ffffff/);
    assert.doesNotMatch(coverTag, /#1a1208/);
  });

  it('revision 2 cover default opener is editable in Studio when onMaterializeDefaultOpener is provided', () => {
    const blocks = blocksOf([{ ...coverBlock, elements: [] }, { id: 'g', kind: 'greeting', label: 'G', elements: [] }]);
    const mockHtml = renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        ...baseProps,
        renderRevision: 2,
        blocks,
        isOpened: false,
        isPreview: true,
        onSelectLayer: () => undefined,
      } as any),
    );
    assert.match(mockHtml, /gt-cover-default-open--mock/);
    assert.doesNotMatch(mockHtml, /gt-cover-default-open--editable/);

    const editableHtml = renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        ...baseProps,
        renderRevision: 2,
        blocks,
        isOpened: false,
        isPreview: true,
        onSelectLayer: () => undefined,
        onMaterializeDefaultOpener: () => undefined,
      } as any),
    );
    assert.match(editableHtml, /gt-cover-default-open--editable/);
    assert.doesNotMatch(editableHtml, /gt-cover-default-open--mock/);
    assert.match(editableHtml, /Bawaan · klik untuk edit/);
  });

  it('blocks.css clears the legacy gold gradient on Studio buttons so inline bgColor shows', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    assert.match(
      css,
      /\.gt-blocks-page \.gt-cover__cta:not\(\.gt-cover-default-open__btn\)\s*\{[^}]*background-image:\s*none/,
    );
  });

  it('cover with background none and a fallback image keeps the image and no dark override', () => {
    const blocks = blocksOf([{ ...coverBlock, background: { type: 'none' } }, { id: 'g', kind: 'greeting', label: 'G', elements: [] }]);
    const closed = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks, isOpened: false, fallbackCoverImage: '/templates/bg.jpg' } as any));
    assert.match(blockHtml(closed, 'cv'), /\/templates\/bg.jpg/);
  });

  it('marks the selected block in preview only', () => {
    const blocks = blocksOf([coverBlock, { id: 'g', kind: 'greeting', label: 'G', elements: [] }]);
    const prev = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks, isPreview: true, selectedBlockId: 'g' } as any));
    assert.match(blockHtml(prev, 'g'), /gt-block--selected/);
    const pub = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...baseProps, blocks, selectedBlockId: 'g' } as any));
    assert.doesNotMatch(pub, /gt-block--selected/);
  });
});

describe('resolveBindingText', () => {
  const ctx = {
    coupleTitle: 'Raka & Sinta',
    partnerOneName: 'Raka',
    partnerTwoName: '',
    eventDate: 'Minggu, 18 Oktober 2026',
    eventTime: '08:30 WITA',
    locationName: 'Masjid Agung',
    locationAddress: 'Jl. Merdeka 1',
    guestName: undefined,
    introText: '',
    closingText: undefined,
    partnerOneFullName: '', partnerTwoFullName: '', partnerOneFamily: '', partnerTwoFamily: '', statement: '', prayer: '',
    prayerSource: '', secondEventName: '', secondEventTime: '', secondEventVenue: '', secondEventAddress: '',
  };
  const el = (bindingKey: string, extra: Record<string, unknown> = {}) => ({ bindingKey, text: 'teks', ...extra }) as any;

  it('resolves new keys and falls back when empty', () => {
    assert.equal(resolveBindingText(el('partnerOneName'), ctx), 'Raka');
    assert.equal(resolveBindingText(el('partnerTwoName', { fallbackText: 'Wanita' }), ctx), 'Wanita');
    assert.equal(resolveBindingText(el('partnerTwoName'), ctx), 'teks');
    assert.equal(resolveBindingText(el('eventTime'), ctx), '08:30 WITA');
    assert.equal(resolveBindingText(el('locationName'), ctx), 'Masjid Agung');
    assert.equal(resolveBindingText(el('locationAddress'), ctx), 'Jl. Merdeka 1');
  });

  it('keeps legacy key behaviour', () => {
    assert.equal(resolveBindingText(el('coupleTitle'), ctx), 'Raka & Sinta');
    assert.equal(resolveBindingText(el('guestName'), ctx), 'Kepada Yth. Tamu Undangan');
    assert.equal(resolveBindingText(el('introText'), ctx), 'Dengan memohon rahmat dan ridho-Nya, kami mengundang Anda.');
    assert.equal(resolveBindingText(el('closingText'), ctx), 'Terima kasih atas doa restu Anda.');
    assert.equal(resolveBindingText(el('none'), ctx), 'teks');
  });
});

describe('blocks.css sticky support', () => {
  const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
  const rule = (selector: string) => {
    const m = css.match(new RegExp(`${selector.replace(/[.-]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
    assert.ok(m, `rule ${selector} exists`);
    return m[1];
  };

  it('exact blocks clip without creating a scroll container', () => {
    assert.match(rule('.gt-block--exact'), /overflow:\s*clip/);
    assert.doesNotMatch(css, /overflow:\s*hidden/);
  });

  it('flow layer fills the block so sticky elements can travel', () => {
    assert.match(rule('.gt-block__flow'), /flex:\s*1 1 auto/);
  });
});

describe('photoFrame render revision', () => {
  const photo = { ...textEl('ph'), kind: 'photoFrame', positionMode: 'flow', width: 200, heightPx: 260, frameShape: 'circle' };
  const cfg = (extra: Record<string, unknown>) => ({ ...blocksConfig([coverBlock, { id: 'pb', kind: 'custom', label: 'F', elements: [photo] }]), ...extra });
  const renderCfg = (config: unknown) => render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] } });

  it('revision 1 keeps the fixed HeroArch; revision 2 renders PhotoFrame without it', () => {
    const r1 = blockHtml(renderCfg(cfg({})), 'pb');
    assert.match(r1, /gt-hero__arch/);
    const r2 = blockHtml(renderCfg(cfg({ renderRevision: 2 })), 'pb');
    assert.doesNotMatch(r2, /gt-hero__arch/);
    assert.match(r2, /border-radius:50%/);
    assert.match(r2, /height:260px/);
  });
});

describe('interactive box handles', () => {
  it('renders 6 handles for text, 8 for photoFrame, 2 for widget (selected, preview)', async () => {
    const { InteractiveBlockElementBox } = await import('./InteractiveBlockElementBox');
    const mk = (id: string, kind: string) => ({ id, kind, label: id, positionMode: 'free', x: 20, y: 40, width: 200, heightPx: 100, zIndex: 1, opacity: 1, ...(kind === 'widget' ? { widgetKey: 'rsvp' } : {}) });
    const blocks = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [{ id: 'b', kind: 'custom', label: 'B', height: { mode: 'screen' }, elements: [mk('t', 'text'), mk('p', 'photoFrame'), mk('w', 'widget')] }],
    }).blocks!;
    const props = {
      isOpened: true,
      onOpenCover: () => undefined,
      renderElement: (el: any) => React.createElement('span', null, `EL:${el.id}`),
      renderWidget: () => null,
      resolveImageAsset: () => undefined,
      themeBackground: '#fff',
      isPreview: true,
      selectedBlockId: null,
      scrollToBlockId: null,
      blocks,
      renderFreeElement: (p: any) => React.createElement(InteractiveBlockElementBox, p),
    };
    const count = (sel: string) => {
      const html = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...props, selectedLayerId: sel } as any));
      const start = html.indexOf(`data-element-id="${sel}"`);
      const next = html.indexOf('data-element-id=', start + 10);
      const chunk = html.slice(start, next === -1 ? undefined : next);
      return (chunk.match(/gt-blk-handle--(?!rotate)[a-z]+/g) ?? []).length;
    };
    assert.equal(count('t'), 6);
    assert.equal(count('p'), 8);
    assert.equal(count('w'), 2);
  });
});

describe('motion and text effects by render revision', () => {
  const t = textEl('mt', { text: 'Halo', textEffect: 'neon', enterTrigger: 'open', enterEffect: 'fadeInUp', animation: 'float-slow' });
  const cfg = (extra: Record<string, unknown>) => ({ ...blocksConfig([coverBlock, { id: 'mb', kind: 'custom', label: 'M', elements: [t] }]), ...extra });
  const renderCfg = (config: unknown) => render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] }, isOpened: true });

  it('revision 1 renders no motion classes or text effect', () => {
    const h = blockHtml(renderCfg(cfg({})), 'mb');
    assert.doesNotMatch(h, /gt-enter|gt-anim-layer|data-text-effect|--gt-te/);
  });
  it('revision 2 wraps content and sets data-text-effect', () => {
    const h = blockHtml(renderCfg(cfg({ renderRevision: 2 })), 'mb');
    assert.match(h, /data-text-effect="neon"/);
    assert.match(h, /gt-enter gt-enter--fadeInUp/);
    assert.match(h, /gt-anim-layer--float-slow/);
  });
  it('SSR markup of scroll and preview elements carries no hidden/armed state', () => {
    const sc = { ...t, enterTrigger: 'scroll' };
    const c = { ...blocksConfig([coverBlock, { id: 'mb', kind: 'custom', label: 'M', elements: [sc] }]), renderRevision: 2 };
    const pub = blockHtml(render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: c, assets }, media: [] }, isOpened: true }), 'mb');
    assert.match(pub, /gt-enter gt-enter--fadeInUp"/);
    assert.doesNotMatch(pub, /gt-enter--armed|gt-enter--play/);
    const prev = blockHtml(render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: c, assets }, media: [] }, isPreview: true }), 'mb');
    assert.doesNotMatch(prev, /gt-enter--armed/);
  });
  it('blocks.css has reduced-motion guard', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    assert.match(block, /\.gt-enter[^{]*\{[^}]*opacity:\s*1[^}]*animation:\s*none/);
  });
});

describe('video element and video background', () => {
  const videoAssets = [
    ...assets,
    { slot: 'video', src: '/templates/clip0.mp4', order: 0, mimeType: 'video/mp4' },
    { slot: 'videoPoster', src: '/templates/poster0.jpg', order: 0, mimeType: 'image/jpeg' },
  ];
  const videoEl = (extra: Record<string, unknown> = {}) => ({
    ...textEl('vd'),
    kind: 'video',
    positionMode: 'flow',
    width: 300,
    heightPx: 170,
    cornerRadiusPx: 12,
    videoAssetOrder: 0,
    ...extra,
  });
  const renderBlocks = (blocks: unknown[], extra: Record<string, unknown> = {}) =>
    render({
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: { ...blocksConfig([coverBlock, ...blocks]), renderRevision: 2 }, assets: videoAssets }, media: [] },
      ...extra,
    });

  it('a video element renders a lazy poster and a <video> without src or <source>', () => {
    const html = blockHtml(renderBlocks([{ id: 'vb', kind: 'custom', label: 'V', elements: [videoEl()] }]), 'vb');
    assert.match(html, /<img[^>]*src="\/templates\/poster0.jpg"[^>]*loading="lazy"|<img[^>]*loading="lazy"[^>]*src="\/templates\/poster0.jpg"/);
    const video = html.match(/<video[^>]*>/)?.[0];
    assert.ok(video, 'video tag rendered');
    assert.doesNotMatch(video, /\ssrc=/);
    assert.match(video, /preload="none"/);
    assert.match(video, /playsInline|playsinline/i);
    assert.doesNotMatch(html, /<source/);
    assert.doesNotMatch(html, /clip0\.mp4/);
    assert.match(html, /height:170px/);
    assert.match(html, /border-radius:12px/);
    assert.match(html, /overflow:clip/);
    // autoplay mode has no play button
    assert.doesNotMatch(html, /Putar video/);
  });

  it('a tap video shows the "Putar video" button', () => {
    const html = blockHtml(renderBlocks([{ id: 'vb', kind: 'custom', label: 'V', elements: [videoEl({ videoMode: 'tap' })] }]), 'vb');
    assert.match(html, /<button[^>]*aria-label="Putar video"/);
    assert.doesNotMatch(html, /\ssrc="\/templates\/clip0\.mp4"/);
  });

  it('a block with a video background renders the poster as background fallback, muted, no src', () => {
    const html = blockHtml(
      renderBlocks([{ id: 'bg', kind: 'custom', label: 'B', elements: [], background: { type: 'video', videoAssetOrder: 0, color: '#101010', overlay: { direction: 'even', color: '#000000', opacity: 0.4, reach: 100 } } }]),
      'bg',
    );
    assert.match(html, /gt-block__bg/);
    assert.match(html, /\/templates\/poster0.jpg/);
    const video = html.match(/<video[^>]*>/)?.[0];
    assert.ok(video, 'background video tag rendered');
    assert.doesNotMatch(video, /\ssrc=/);
    assert.match(video, /muted/);
    assert.match(video, /loop/);
    assert.doesNotMatch(html, /clip0\.mp4/);
    assert.match(html, /gt-block__bg-overlay/);
  });

  it('a video background whose asset is missing falls back to the block color', () => {
    const html = blockHtml(
      renderBlocks([{ id: 'bg', kind: 'custom', label: 'B', elements: [], background: { type: 'video', videoAssetOrder: 2, color: '#123456' } }]),
      'bg',
    );
    assert.doesNotMatch(html, /<video/);
    assert.match(html, /background-color:#123456/);
  });

  it('a video element without an asset renders nothing on the public page', () => {
    const html = blockHtml(renderBlocks([{ id: 'vb', kind: 'custom', label: 'V', elements: [videoEl({ videoAssetOrder: 2 })] }]), 'vb');
    assert.doesNotMatch(html, /<video/);
    assert.doesNotMatch(html, /data-element-id="vd"/);
  });

  it('uploaded video assets resolve through the api proxy', () => {
    const uploaded = [
      { slot: 'video', src: '/templates/assets/11111111-1111-1111-1111-111111111111/file', order: 1, mimeType: 'video/webm' },
      { slot: 'videoPoster', src: '/templates/assets/22222222-2222-2222-2222-222222222222/file', order: 1, mimeType: 'image/jpeg' },
    ];
    const html = render({
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: { ...blocksConfig([coverBlock, { id: 'vb', kind: 'custom', label: 'V', elements: [videoEl({ videoAssetOrder: 1 })] }]), renderRevision: 2 }, assets: uploaded }, media: [] },
    });
    assert.match(blockHtml(html, 'vb'), /\/api-proxy\/templates\/assets\/22222222-2222-2222-2222-222222222222\/file/);
  });
});

describe('Fase C1 preview canvas: multi-select, layoutLocked, and OOB badge', () => {
  const twoFreeBlock = {
    id: 'c1b',
    kind: 'custom',
    label: 'C1',
    height: { mode: 'fixed', px: 500 },
    elements: [
      { id: 'f1', kind: 'shape', label: 'A', scope: 'page', positionMode: 'free', x: 20, y: 20, width: 100, heightPx: 60, zIndex: 1, opacity: 1 },
      { id: 'f2', kind: 'shape', label: 'B', scope: 'page', positionMode: 'free', x: 340, y: 40, width: 100, heightPx: 60, zIndex: 1, opacity: 1 },
    ],
  };

  it('highlights all elements in selectedLayerIds simultaneously', () => {
    const html = render({
      isPreview: true,
      previewFocus: 'page',
      selectedLayerId: 'f1',
      selectedLayerIds: ['f1', 'f2'],
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock, twoFreeBlock]), assets }, media: [] },
    });
    const section = blockHtml(html, 'c1b');
    assert.match(section, /gt-free-el--selected[^>]*data-element-id="f1"/);
    assert.match(section, /gt-free-el--selected[^>]*data-element-id="f2"/);
  });

  it('hides resize/rotate handles when layoutLocked is true', () => {
    const html = render({
      isPreview: true,
      previewFocus: 'page',
      selectedLayerId: 'f1',
      selectedLayerIds: ['f1'],
      layoutLocked: true,
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock, twoFreeBlock]), assets }, media: [] },
    });
    const section = blockHtml(html, 'c1b');
    assert.match(section, /gt-free-el--selected[^>]*data-element-id="f1"/);
    assert.doesNotMatch(section, /gt-blk-handle/);
  });

  it('renders Keluar batas badge on selected out-of-bounds element in preview only', () => {
    const html = render({
      isPreview: true,
      previewFocus: 'page',
      selectedLayerId: 'f2',
      selectedLayerIds: ['f2'],
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock, twoFreeBlock]), assets }, media: [] },
    });
    const section = blockHtml(html, 'c1b');
    assert.match(section, /gt-oob-badge/);
    assert.match(section, /Keluar batas/);

    const depthBlock = {
      ...twoFreeBlock,
      height: { mode: 'screen' },
      scene: { screens: 5, horizonPct: 50, tilt: 0 },
      elements: twoFreeBlock.elements.map((el) => ({ ...el, scene: { at: 0, passAt: 60 } })),
    };
    const depthHtml = render({
      isPreview: true,
      previewFocus: 'page',
      selectedLayerId: 'f2',
      selectedLayerIds: ['f2'],
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: { ...blocksConfig([coverBlock, depthBlock]), renderRevision: 2 }, assets }, media: [] },
    });
    assert.doesNotMatch(blockHtml(depthHtml, 'c1b'), /gt-oob-badge/, 'scenery in a 3D stage may be wider than the screen');

    const insideHtml = render({
      isPreview: true,
      previewFocus: 'page',
      selectedLayerId: 'f1',
      selectedLayerIds: ['f1'],
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock, twoFreeBlock]), assets }, media: [] },
    });
    assert.doesNotMatch(blockHtml(insideHtml, 'c1b'), /gt-oob-badge/);
  });
});

describe('Fase C1 review fixes: multi-drag followers', () => {
  it('gives the live drag delta only to the ids being moved, not to locked selected ones (M2)', async () => {
    const { multiDragDeltaFor } = await import('./BlocksRenderer');
    const delta = { dx: 5, dy: 6, ids: ['a', 'b'] };
    assert.equal(multiDragDeltaFor(delta, 'a'), delta);
    assert.equal(multiDragDeltaFor(delta, 'locked'), null);
    assert.equal(multiDragDeltaFor(null, 'a'), null);
  });
});

describe('Fase C2: library ornaments', () => {
  const ornamentEl = (extra: Record<string, unknown> = {}) => ({
    ...textEl('orn'),
    kind: 'ornament',
    positionMode: 'free',
    x: 135,
    y: 40,
    width: 120,
    ...extra,
  });
  const renderOrnament = (el: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    blockHtml(
      render({
        data: {
          event: baseEvent,
          template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock, { id: 'ob', kind: 'custom', label: 'O', elements: [el] }]), assets },
          media: [],
        },
        ...extra,
      }),
      'ob',
    );

  it('a known libraryKey renders a recolourable mask div, not an <img>', () => {
    const html = renderOrnament(ornamentEl({ libraryKey: 'bunga-melati', color: '#8a6d3b' }));
    assert.match(html, /data-ornament-key="bunga-melati"/);
    assert.match(html, /mask-image:url\(\/ornaments\/library\/bunga-melati\.svg\)/);
    assert.match(html, /-webkit-mask-image:url\(\/ornaments\/library\/bunga-melati\.svg\)/);
    assert.match(html, /background-color:#8a6d3b/);
    assert.match(html, /aspect-ratio:120 \/ 104/);
    assert.doesNotMatch(html, /<img/);
  });

  it('a library ornament without colour uses the theme secondary colour', () => {
    const html = renderOrnament(ornamentEl({ libraryKey: 'ikon-hati' }));
    assert.match(html, /background-color:#555555/);
  });

  it('a library ornament with heightPx fills its box (mask contain keeps the ratio)', () => {
    const html = renderOrnament(ornamentEl({ libraryKey: 'garis-gelombang', heightPx: 80 }));
    assert.match(html, /height:80px/);
    assert.match(html, /mask-size:contain/);
  });

  it('an ornament without libraryKey still renders the template asset <img>', () => {
    const html = renderOrnament(ornamentEl({ assetOrder: 0 }));
    assert.match(html, /<img[^>]*src="\/templates\/orn0.png"/);
    assert.doesNotMatch(html, /mask-image/);
  });

  it('a malformed libraryKey renders nothing either (not template ornament 0)', () => {
    for (const libraryKey of ['Bad Key!', 'x'.repeat(61), 42, '']) {
      const html = renderOrnament(ornamentEl({ libraryKey, assetOrder: 0 }));
      assert.doesNotMatch(html, /<img/, String(libraryKey));
      assert.doesNotMatch(html, /mask-image/, String(libraryKey));
    }
  });

  it('an unknown libraryKey renders nothing (not the asset fallback)', () => {
    const html = renderOrnament(ornamentEl({ libraryKey: 'bunga-tidak-ada', assetOrder: 0 }));
    assert.doesNotMatch(html, /<img/);
    assert.doesNotMatch(html, /mask-image/);
  });
});

describe('Fase D1: element interactions', () => {
  const shapeEl = (extra: Record<string, unknown> = {}) => ({
    id: 'sh',
    kind: 'shape',
    label: 'Bentuk',
    scope: 'page',
    positionMode: 'free',
    x: 20,
    y: 20,
    width: 100,
    heightPx: 60,
    zIndex: 1,
    opacity: 1,
    ...extra,
  });
  const linkInteraction = { action: 'openLink', url: 'https://example.com', press: 'shrink', pressEffect: 'pulse' };
  const renderInteractive = (el: Record<string, unknown>, revision: 1 | 2, extra: Record<string, unknown> = {}) =>
    blockHtml(
      render({
        data: {
          event: baseEvent,
          template: {
            themeCode: 'GENERIC',
            config: { ...blocksConfig([coverBlock, { id: 'ib', kind: 'custom', label: 'I', elements: [el] }]), renderRevision: revision },
            assets,
          },
          media: [],
        },
        ...extra,
      }),
      'ib',
    );

  it('revision 2 wraps an element with interaction in an accessible press wrapper', () => {
    const html = renderInteractive(shapeEl({ interaction: linkInteraction }), 2);
    const tag = html.match(/<div[^>]*class="gt-press[^"]*"[^>]*>/)?.[0] ?? '';
    assert.ok(tag, 'wrapper rendered');
    assert.match(tag, /class="gt-press gt-press--shrink gt-pressfx--pulse"/);
    assert.match(tag, /role="button"/);
    assert.match(tag, /tabindex="0"/);
    assert.match(tag, /aria-label="Buka tautan"/);
  });

  it('an element without interaction renders the same markup as before (no wrapper)', () => {
    const withNone = renderInteractive(shapeEl(), 2);
    assert.doesNotMatch(withNone, /gt-press|gt-interact|role="button"/);
  });

  it('revision 1 ignores interaction: markup is identical to the element without one', () => {
    const withInteraction = renderInteractive(shapeEl({ interaction: linkInteraction }), 1);
    const without = renderInteractive(shapeEl(), 1);
    assert.equal(withInteraction, without);
    assert.doesNotMatch(withInteraction, /gt-press|role="button"/);
  });

  it('a button element with interaction gets press classes but no nested role="button"', () => {
    const btn = shapeEl({ kind: 'button', text: 'Lihat', interaction: linkInteraction });
    const html = renderInteractive(btn, 2);
    assert.match(html, /class="gt-press gt-press--shrink gt-pressfx--pulse"/);
    assert.doesNotMatch(html, /role="button"/);
    assert.doesNotMatch(html, /tabindex="0"/);
    assert.match(html, /<button type="button" class="gt-cover__cta"/);
  });

  it('a legacy buttonAction button keeps its old markup (no wrapper)', () => {
    const legacy = shapeEl({ kind: 'button', text: 'Buka', buttonAction: 'open-cover' });
    const html = renderInteractive(legacy, 2);
    assert.doesNotMatch(html, /gt-press|gt-interact|role="button"/);
    // The <button> sits straight inside the motion wrapper, exactly as before.
    assert.match(html, /<div class="gt-enter[^"]*"[^>]*><button type="button" class="gt-cover__cta"/);
  });

  it('studio preview with Coba off: wrapper is inert (no role, no tabindex, no press class)', () => {
    const html = renderInteractive(shapeEl({ interaction: linkInteraction }), 2, { isPreview: true, previewFocus: 'page' });
    assert.match(html, /class="gt-interact"/);
    assert.doesNotMatch(html, /role="button"|tabindex="0"|gt-press/);
  });

  it('studio preview with Coba on: wrapper is live and nothing is selectable', () => {
    const html = renderInteractive(shapeEl({ interaction: linkInteraction }), 2, {
      isPreview: true,
      previewFocus: 'page',
      interactionsLive: true,
      selectedLayerId: 'sh',
      selectedLayerIds: ['sh'],
      onSelectLayer: () => undefined,
    });
    assert.match(html, /role="button"/);
    assert.match(html, /gt-press--shrink/);
    assert.doesNotMatch(html, /gt-free-el--selected|gt-blk-handle/);
  });

  it('a widget never gets a wrapper even if interaction slipped through', () => {
    const blocks = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      blocks: [{ id: 'w', kind: 'custom', label: 'W', elements: [shapeEl({ interaction: linkInteraction })] }],
    }).blocks!;
    const target = blocks.find((b) => b.id === 'w')!.elements[0];
    assert.ok(target.interaction, 'shape keeps its interaction');
    (target as any).kind = 'widget';
    const html = renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        blocks,
        renderRevision: 2,
        isOpened: true,
        onOpenCover: () => undefined,
        renderElement: (el: any) => React.createElement('span', null, `EL:${el.id}`),
        renderWidget: () => null,
        resolveImageAsset: () => undefined,
        themeBackground: '#fff',
        isPreview: false,
        selectedLayerId: null,
        selectedBlockId: null,
        scrollToBlockId: null,
      } as any),
    );
    assert.doesNotMatch(html, /gt-press|role="button"/);
  });

  it('a video element never gets a wrapper even if interaction slipped through', async () => {
    const { wrappedInteraction } = await import('./BlocksRenderer');
    const blocks = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      blocks: [{ id: 'v', kind: 'custom', label: 'V', elements: [shapeEl({ interaction: linkInteraction })] }],
    }).blocks!;
    const target = blocks.find((b) => b.id === 'v')!.elements[0];
    assert.ok(wrappedInteraction(target, 2), 'a shape is wrapped');
    (target as any).kind = 'video';
    assert.equal(wrappedInteraction(target, 2), null);
    const html = renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        blocks,
        renderRevision: 2,
        isOpened: true,
        onOpenCover: () => undefined,
        renderElement: (el: any) => React.createElement('button', { type: 'button', className: 'gt-video__play' }, `EL:${el.id}`),
        renderWidget: () => null,
        resolveImageAsset: () => undefined,
        themeBackground: '#fff',
        isPreview: false,
        selectedLayerId: null,
        selectedBlockId: null,
        scrollToBlockId: null,
      } as any),
    );
    assert.doesNotMatch(html, /gt-press|role="button"/);
  });

  it('blocks.css honours reduced motion for shake/pulse/spin/bounce/shrink only', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    for (const name of ['gt-press--shrink', 'gt-pressfx--shake', 'gt-pressfx--pulse', 'gt-pressfx--spin', 'gt-pressfx--bounce']) {
      assert.ok(reduced.includes(name), name);
    }
    assert.ok(!reduced.slice(0, reduced.indexOf('}\n}') + 3).includes('gt-press--brighten'));
    assert.match(css, /\.gt-press--brighten:active/);
    assert.match(css, /\.gt-press--shadow:active/);
  });
});

describe('Fase D1 fix: page toast tone and live region', () => {
  it('an error toast has no success checkmark; success keeps it', async () => {
    const { Toast } = await import('../themes/generic');
    const err = renderToStaticMarkup(React.createElement(Toast, { message: 'Tidak dapat menyalin', visible: true, tone: 'error' }));
    assert.match(err, /gt-toast--error/);
    assert.doesNotMatch(err, /M5 8l2 2 4-4/);
    assert.match(err, /Tidak dapat menyalin/);
    const ok = renderToStaticMarkup(React.createElement(Toast, { message: 'Tersalin', visible: true }));
    assert.match(ok, /M5 8l2 2 4-4/);
    assert.doesNotMatch(ok, /gt-toast--error/);
  });

  it('a persistent toast keeps its role="status" live region mounted while hidden', async () => {
    const { Toast } = await import('../themes/generic');
    const hidden = renderToStaticMarkup(React.createElement(Toast, { message: '', visible: false, persistent: true }));
    assert.match(hidden, /role="status"/);
    assert.match(hidden, /aria-live="polite"/);
    assert.doesNotMatch(hidden, /class="gt-toast[ "]/);
    const shown = renderToStaticMarkup(React.createElement(Toast, { message: 'Tersalin', visible: true, persistent: true }));
    assert.equal((shown.match(/role="status"/g) ?? []).length, 1);
    // The music toast (not persistent) still renders nothing while hidden.
    assert.equal(renderToStaticMarkup(React.createElement(Toast, { message: '', visible: false })), '');
  });

  it('the page toast live region is revision 2 only (revision-1 pages keep their markup)', () => {
    const pageFor = (renderRevision: 1 | 2) =>
      render({
        data: {
          event: baseEvent,
          template: { themeCode: 'GENERIC', config: { ...blocksConfig([coverBlock]), renderRevision }, assets },
        },
      });
    assert.doesNotMatch(pageFor(1), /gt-toast-live/);
    assert.doesNotMatch(render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock]), assets } } }), /gt-toast-live/);
    assert.match(pageFor(2), /class="gt-toast-live" role="status" aria-live="polite"/);
  });
});

describe('Fase D2: popups and start-hidden elements', () => {
  const freeText = (id: string, extra: Record<string, unknown> = {}) =>
    textEl(id, { positionMode: 'free', x: 20, y: 20, width: 200, ...extra });
  const d1Blocks = [
    coverBlock,
    {
      id: 'ib',
      kind: 'custom',
      label: 'I',
      elements: [
        freeText('lnk', { text: 'Tautan', interaction: { action: 'openLink', url: 'https://example.com', press: 'shrink' } }),
        textEl('mv', { text: 'Gerak', enterTrigger: 'open', enterEffect: 'fadeInUp', animation: 'float-slow' }),
        textEl('plain', { text: 'Biasa' }),
      ],
    },
  ];
  const popupBlock = {
    id: 'pop',
    kind: 'popup',
    label: 'Amplop digital',
    elements: [textEl('pt', { text: 'IsiPopup' })],
  };
  const cfg = (blocks: unknown[], renderRevision: 1 | 2) => ({ ...blocksConfig(blocks), renderRevision });
  const renderPage = (config: unknown, extra: Record<string, unknown> = {}) =>
    render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] }, ...extra });

  it('server HTML of a template without popups is unchanged', () => {
    matchFixture('blocks-d1-rev2-public', renderPage(cfg(d1Blocks, 2)));
    matchFixture('blocks-d1-rev2-preview', renderPage(cfg(d1Blocks, 2), { isPreview: true, previewFocus: 'page' }));
    matchFixture('blocks-d1-rev1-public', renderPage(cfg(d1Blocks, 1)));
  });

  it('popup blocks are not rendered as flow sections', () => {
    for (const rev of [1, 2] as const) {
      const html = renderPage(cfg([...d1Blocks, popupBlock], rev));
      assert.doesNotMatch(html, /data-block-id="pop"/, `rev ${rev}`);
      assert.doesNotMatch(html, /IsiPopup/, `rev ${rev}`);
      assert.doesNotMatch(html, /role="dialog"[^>]*aria-label="Amplop digital"/);
    }
    // Adding a popup changes nothing else on the page.
    assert.equal(renderPage(cfg([...d1Blocks, popupBlock], 2)), renderPage(cfg(d1Blocks, 2)));
    // Studio preview (Coba off): only the selected popup shows, in place, as an editable card.
    const unselected = renderPage(cfg([...d1Blocks, popupBlock], 2), { isPreview: true, previewFocus: 'page' });
    assert.doesNotMatch(unselected, /data-block-id="pop"/);
    const selected = renderPage(cfg([...d1Blocks, popupBlock], 2), { isPreview: true, previewFocus: 'page', selectedBlockId: 'pop' });
    assert.match(selected, /class="gt-popup-edit"/);
    // Shown as the real card: centred, with the (decorative) close button where the sheet puts it.
    assert.match(selected, /class="gt-popup-edit"><div class="gt-popup-edit__card"><span class="gt-popup__close gt-popup__close--mock" aria-hidden="true">/);
    assert.match(blockHtml(selected, 'pop'), /IsiPopup/);
    assert.doesNotMatch(selected, /aria-modal="true"[^>]*aria-label="Amplop digital"/);
    const layerSelected = renderPage(cfg([...d1Blocks, popupBlock], 2), { isPreview: true, previewFocus: 'page', selectedLayerId: 'pt' });
    assert.match(layerSelected, /data-block-id="pop"/);
    // Revision 1 never shows a popup, not even in the studio.
    const rev1 = renderPage(cfg([...d1Blocks, popupBlock], 1), { isPreview: true, previewFocus: 'page', selectedBlockId: 'pop' });
    assert.doesNotMatch(rev1, /data-block-id="pop"|gt-popup/);
  });

  it('an open popup renders as a modal sheet with a close button (revision 2 only)', () => {
    const blocks = normalizeConfig({ version: 1, layoutMode: 'blocks', renderRevision: 2, blocks: [...d1Blocks, popupBlock] }).blocks!;
    const props = {
      blocks,
      isOpened: true,
      onOpenCover: () => undefined,
      renderElement: (el: any) => React.createElement('span', null, `EL:${el.id}`),
      renderWidget: () => null,
      resolveImageAsset: () => undefined,
      themeBackground: '#fff',
      isPreview: false,
      selectedLayerId: null,
      selectedBlockId: null,
      scrollToBlockId: null,
      openPopupId: 'pop',
      onClosePopup: () => undefined,
    };
    const html = renderToStaticMarkup(React.createElement(BlocksRenderer, { ...props, renderRevision: 2 } as any));
    const dialog = html.match(/<div[^>]*role="dialog"[^>]*>/g)?.find((t) => t.includes('Amplop digital')) ?? '';
    assert.match(dialog, /aria-modal="true"/);
    assert.match(dialog, /class="gt-popup__card"/);
    assert.match(html, /<button type="button" class="gt-popup__close" aria-label="Tutup"/);
    assert.match(html, /EL:pt/);
    assert.doesNotMatch(renderToStaticMarkup(React.createElement(BlocksRenderer, { ...props, renderRevision: 1 } as any)), /gt-popup|EL:pt/);
    assert.doesNotMatch(
      renderToStaticMarkup(React.createElement(BlocksRenderer, { ...props, renderRevision: 2, openPopupId: 'ib' } as any)),
      /gt-popup/,
    );
  });

  it('a hidden popup never opens as a sheet', () => {
    const blocks = normalizeConfig({ version: 1, layoutMode: 'blocks', renderRevision: 2, blocks: [...d1Blocks, popupBlock] }).blocks!;
    const withHidden = blocks.map((b: any) => (b.id === 'pop' ? { ...b, hidden: true } : b));
    const html = renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        blocks: withHidden,
        renderRevision: 2,
        isOpened: true,
        onOpenCover: () => undefined,
        renderElement: (el: any) => React.createElement('span', null, `EL:${el.id}`),
        renderWidget: () => null,
        resolveImageAsset: () => undefined,
        themeBackground: '#fff',
        isPreview: false,
        selectedLayerId: null,
        selectedBlockId: null,
        scrollToBlockId: null,
        openPopupId: 'pop',
        onClosePopup: () => undefined,
      } as any),
    );
    assert.doesNotMatch(html, /gt-popup|EL:pt/);
  });

  it('popup card keeps a margin from the screen edges on narrow phones', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    const d2 = css.slice(css.indexOf('Popup sheet (Fase D2)'));
    const card = /\.gt-popup__card\s*\{([^}]*)\}/.exec(d2)?.[1] ?? '';
    assert.match(card, /width:\s*calc\(100% - 24px\)/);
    assert.match(card, /max-width:\s*480px/);
    const edit = /\.gt-popup-edit__card\s*\{([^}]*)\}/.exec(d2)?.[1] ?? '';
    assert.match(edit, /width:\s*calc\(100% - 24px\)/);
    assert.match(edit, /max-width:\s*480px/);
  });

  it('popup content plays its enter animation even while the cover is still closed', () => {
    const animated = { ...popupBlock, elements: [textEl('pt', { text: 'IsiPopup', enterTrigger: 'open', enterEffect: 'fadeIn' })] };
    const blocks = normalizeConfig({ version: 1, layoutMode: 'blocks', renderRevision: 2, blocks: [coverBlock, animated] }).blocks!;
    const html = renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        blocks,
        renderRevision: 2,
        isOpened: false,
        onOpenCover: () => undefined,
        renderElement: (el: any) => React.createElement('span', null, `EL:${el.id}`),
        renderWidget: () => null,
        resolveImageAsset: () => undefined,
        themeBackground: '#fff',
        isPreview: false,
        selectedLayerId: null,
        selectedBlockId: null,
        scrollToBlockId: null,
        openPopupId: 'pop',
      } as any),
    );
    assert.match(html.slice(html.indexOf('gt-popup__body')), /gt-enter gt-enter--fadeIn gt-enter--play/);
  });

  it('startHidden element renders with hidden and aria-hidden', () => {
    const blocks = [coverBlock, { id: 'sb', kind: 'custom', label: 'S', elements: [freeText('hid', { text: 'Kejutan', startHidden: true }), textEl('fl', { text: 'Alur', startHidden: true })] }];
    const pub = blockHtml(renderPage(cfg(blocks, 2)), 'sb');
    assert.match(pub, /<div[^>]*data-element-id="hid"[^>]*hidden=""[^>]*aria-hidden="true"|<div[^>]*hidden=""[^>]*data-element-id="hid"/);
    assert.match(pub, /<div[^>]*data-element-id="fl"[^>]*hidden=""/);
    // Studio with Coba off: the author still sees and edits it.
    const studio = blockHtml(renderPage(cfg(blocks, 2), { isPreview: true, previewFocus: 'page' }), 'sb');
    assert.doesNotMatch(studio, /hidden=""|aria-hidden="true"[^>]*data-element-id/);
    // Coba obeys it.
    const coba = blockHtml(renderPage(cfg(blocks, 2), { isPreview: true, previewFocus: 'page', interactionsLive: true }), 'sb');
    assert.match(coba, /data-element-id="hid"[^>]*hidden=""/);
    // Revision 1 ignores it.
    assert.doesNotMatch(blockHtml(renderPage(cfg(blocks, 1)), 'sb'), /hidden=""/);
  });

  it('studio badges startHidden elements outside Coba only (Task 4)', () => {
    const blocks = [coverBlock, { id: 'sb', kind: 'custom', label: 'S', elements: [freeText('hid', { text: 'Kejutan', startHidden: true }), textEl('fl', { text: 'Alur', startHidden: true }), textEl('plain', { text: 'Biasa' })] }];
    const badges = (html: string) => (html.match(/gt-start-hidden-badge/g) ?? []).length;
    const studio = blockHtml(renderPage(cfg(blocks, 2), { isPreview: true, previewFocus: 'page' }), 'sb');
    assert.strictEqual(badges(studio), 2);
    assert.match(studio, /Awal tersembunyi/);
    assert.match(studio, /data-element-id="fl"[^>]*class="[^"]*gt-flow-el--start-hidden|class="[^"]*gt-flow-el--start-hidden[^"]*"[^>]*data-element-id="fl"/);
    assert.strictEqual(badges(blockHtml(renderPage(cfg(blocks, 2), { isPreview: true, previewFocus: 'page', interactionsLive: true }), 'sb')), 0);
    assert.strictEqual(badges(blockHtml(renderPage(cfg(blocks, 2)), 'sb')), 0);
    assert.strictEqual(badges(blockHtml(renderPage(cfg(blocks, 1), { isPreview: true, previewFocus: 'page' }), 'sb')), 0);
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    assert.match(css, /\.gt-start-hidden-badge\s*\{[^}]*position:\s*absolute[^}]*pointer-events:\s*none/);
  });

  it('reduced motion removes the sheet transition', () => {
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    const d2 = css.slice(css.indexOf('Popup sheet (Fase D2)'));
    assert.ok(d2.length > 0 && css.includes('Popup sheet (Fase D2)'), 'D2 block present');
    const base = /\.gt-popup\s*\{([^}]*)\}/.exec(d2)?.[1] ?? '';
    assert.match(base, /position:\s*fixed/);
    assert.match(base, /inset:\s*0/);
    // The 180 ms fade lives only under `no-preference`, so reduced motion gets no transition at all.
    assert.doesNotMatch(base, /animation|transition/);
    const motionOk = d2.slice(d2.indexOf('@media (prefers-reduced-motion: no-preference)'));
    assert.ok(d2.includes('@media (prefers-reduced-motion: no-preference)'));
    assert.match(motionOk, /\.gt-popup\s*\{[^}]*animation:\s*gt-popup-in 180ms/);
    assert.equal((d2.match(/gt-popup-in 180ms/g) ?? []).length, 1);
    assert.match(d2, /\[data-element-id\]\[hidden\]\s*\{[^}]*display:\s*none/);
  });
});

describe('text style (Fase E1)', () => {
  const allFields = {
    text: 'Halo Dunia',
    fontSizePx: 120,
    letterSpacingPx: 4,
    lineHeight: 1.8,
    textTransform: 'uppercase',
    textDecoration: 'underline',
    textShadowColor: '#00000080',
    textShadowX: 3,
    textShadowY: -2,
    textShadowBlur: 12,
  };
  const cfg = (el: Record<string, unknown>, renderRevision: 1 | 2) => ({
    ...blocksConfig([coverBlock, { id: 'tb', kind: 'custom', label: 'T', elements: [textEl('ts', el)] }]),
    renderRevision,
  });
  const renderPage = (config: unknown) =>
    render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] } });

  it('renders all fields on a revision 2 page', () => {
    matchFixture('blocks-e1-text-rev2-public', renderPage(cfg(allFields, 2)));
  });

  it('line breaks survive text transform', () => {
    const html = renderPage(cfg({ text: 'Baris satu\nBaris dua', textTransform: 'uppercase', lineHeight: 2 }, 2));
    assert.ok(html.includes('Baris satu\nBaris dua'));
    assert.match(html, /line-height:2;word-break:break-word;text-transform:uppercase/);
    assert.doesNotMatch(html, /white-space/);
  });

  it('neon text has data-text-effect and no inline text-shadow', () => {
    const html = blockHtml(renderPage(cfg({ ...allFields, textEffect: 'neon' }, 2)), 'tb');
    assert.match(html, /data-text-effect="neon"/);
    assert.doesNotMatch(html, /text-shadow:/);
    const plain = blockHtml(renderPage(cfg({ ...allFields, textEffect: 'none' }, 2)), 'tb');
    assert.match(plain, /text-shadow:3px -2px 12px #00000080/);
  });

  it('custom shadow with only a color uses 0/2/8', () => {
    const html = renderPage(cfg({ text: 'x', textShadowColor: '#112233' }, 2));
    assert.match(html, /text-shadow:0px 2px 8px #112233/);
  });

  it('extreme values do not throw', () => {
    renderPage(cfg({ text: 'x', fontSizePx: 160, letterSpacingPx: 40, lineHeight: 3, textShadowColor: '#000000', textShadowX: 50, textShadowY: 50, textShadowBlur: 80 }, 2));
    renderPage(cfg({ text: 'x', fontSizePx: 8, letterSpacingPx: -5, lineHeight: 0.8 }, 2));
  });

  it('rev 1 config with the fields renders the same HTML as without them', () => {
    const withFields = renderPage(cfg(allFields, 1));
    const without = renderPage(cfg({ text: 'Halo Dunia', fontSizePx: 120 }, 1));
    assert.equal(withFields, without);
    assert.match(withFields, /font-size:72px/);
  });
});

describe('Detail Acara optional (Fase E3)', () => {
  const widgetEl = (id: string, widgetKey: string) => ({ ...textEl(id), kind: 'widget', widgetKey });
  const cfg = (blocks: unknown[], renderRevision: 1 | 2) => ({ ...blocksConfig(blocks), renderRevision, sections: [] });
  const renderPage = (config: unknown, extra: Record<string, unknown> = {}) =>
    render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] }, ...extra });
  const noDetailsBlocks = [
    coverBlock,
    { id: 'cd', kind: 'countdown', label: 'Hitung', elements: [widgetEl('wc', 'countdown')] },
    { id: 'rv', kind: 'rsvp', label: 'RSVP', elements: [widgetEl('wr', 'rsvp')] },
  ];

  it('server HTML of a revision 2 page without Detail Acara', () => {
    matchFixture('blocks-e3-no-details-rev2-public', renderPage(cfg(noDetailsBlocks, 2)));
  });

  it('rev 2 page without Detail Acara keeps countdown and RSVP', () => {
    const pub = renderPage(cfg(noDetailsBlocks, 2));
    assert.doesNotMatch(pub, /gt-event-details/);
    assert.match(pub, /gt-countdown/);
    const prev = renderPage(cfg(noDetailsBlocks, 2), { isPreview: true });
    assert.match(prev, /gt-rsvp/);
  });

  it('hidden rev 2 Detail Acara block', () => {
    const blocks = [coverBlock, { id: 'ev', kind: 'eventDetails', label: 'Detail', hidden: true, elements: [widgetEl('wd', 'eventDetails')] }];
    const pub = renderPage(cfg(blocks, 2));
    assert.doesNotMatch(pub, /data-block-id="ev"/);
    assert.doesNotMatch(pub, /gt-event-details/);
    const prev = renderPage(cfg(blocks, 2), { isPreview: true });
    assert.match(blockHtml(prev, 'ev'), /Disembunyikan/);
    // Revision 1 keeps showing the block, as before.
    assert.match(renderPage(cfg(blocks, 1)), /data-block-id="ev"/);
  });
});

describe('Sampul bebas (Fase E4)', () => {
  const cfg = (blocks: unknown[], renderRevision: 1 | 2) => ({ ...blocksConfig(blocks), renderRevision });
  const renderPage = (config: unknown, extra: Record<string, unknown> = {}) =>
    render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets }, media: [] }, ...extra });
  const greeting = { id: 'gr', kind: 'greeting', label: 'Salam', elements: [textEl('t1', { text: 'Halo' })] };
  const emptyCover = { ...coverBlock, elements: [] };
  const emptyRev2 = cfg([emptyCover, greeting], 2);
  const openerEl = (extra: Record<string, unknown> = {}) =>
    textEl('op', { kind: 'button', text: 'Buka', positionMode: 'free', x: 20, y: 300, width: 200, buttonAction: 'none', ...extra });
  const coverWith = (elements: unknown[]) => ({ ...coverBlock, elements });

  it('server HTML of a revision 2 empty cover', () => {
    matchFixture('blocks-e4-empty-cover-rev2-public', renderPage(emptyRev2));
  });

  it('rev 2 empty cover shows a live default button', () => {
    const pub = renderPage(emptyRev2);
    assert.match(pub, /data-default-opener=""/);
    assert.match(pub, /aria-label="Buka undangan"/);
    assert.match(pub, />Buka Undangan</);
    assert.doesNotMatch(pub, /gt-cover-default-open--mock/);
    assert.doesNotMatch(pub, /<button[^>]*data-default-opener[^>]*tabindex="-1"/);
  });

  it('rev 2 cover with an opener has no default button', () => {
    const viaInteraction = cfg([coverWith([openerEl({ interaction: { action: 'openInvitation' } })]), greeting], 2);
    assert.doesNotMatch(renderPage(viaInteraction), /data-default-opener/);
    const viaAction = cfg([coverWith([openerEl({ buttonAction: 'open-cover' })]), greeting], 2);
    assert.doesNotMatch(renderPage(viaAction), /data-default-opener/);
  });

  it('startHidden opener without trigger gets the default button', () => {
    const blocks = [coverWith([openerEl({ interaction: { action: 'openInvitation' }, startHidden: true })]), greeting];
    assert.match(renderPage(cfg(blocks, 2)), /data-default-opener/);
  });

  it('rev 1 never shows the default button', () => {
    assert.doesNotMatch(renderPage(cfg([emptyCover, greeting], 1)), /data-default-opener/);
    assert.doesNotMatch(render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: legacyConfig, assets }, media: [] } }), /data-default-opener/);
  });

  it('default button is inert while editing', () => {
    const prev = renderPage(emptyRev2, { isPreview: true, previewFocus: 'cover' });
    assert.match(prev, /gt-cover-default-open--mock/);
    assert.match(prev, /<button[^>]*data-default-opener[^>]*>/);
    const button = prev.match(/<button[^>]*data-default-opener[^>]*>/)?.[0] ?? '';
    assert.match(button, /tabindex="-1"/);
    assert.match(button, /aria-hidden="true"/);
  });

  it('default button is live in Coba', () => {
    const coba = renderPage(emptyRev2, { isPreview: true, previewFocus: 'cover', interactionsLive: true });
    assert.match(coba, /data-default-opener/);
    assert.doesNotMatch(coba, /gt-cover-default-open--mock/);
    const button = coba.match(/<button[^>]*data-default-opener[^>]*>/)?.[0] ?? '';
    assert.doesNotMatch(button, /tabindex="-1"/);
  });
});

describe('widget style (Fase E2)', () => {
  const style = {
    textColor: '#112233',
    accentColor: '#C9A84C',
    backgroundColor: '#FFFFFF80',
    borderColor: '#445566',
    borderWidthPx: 3,
    cornerRadiusPx: 24,
    fontFamily: 'LORA',
  };
  const KEYS = ['eventDetails', 'countdown', 'map', 'rsvp', 'guestQr', 'gift', 'wishes'];
  const widgetEl = (widgetKey: string, widgetStyle?: unknown) => ({
    ...textEl(`w-${widgetKey}`),
    kind: 'widget',
    widgetKey,
    ...(widgetStyle === undefined ? {} : { widgetStyle }),
  });
  const cfg = (elements: unknown[], renderRevision: 1 | 2 = 2) => ({
    ...blocksConfig([coverBlock, { id: 'wb', kind: 'custom', label: 'W', elements }]),
    renderRevision,
    sections: [],
  });
  const guestProps = {
    mode: 'PERSONAL',
    uniqueCode: 'abc123',
  };
  const guestData = (config: unknown) => ({
    event: { ...baseEvent, qrCheckInEnabled: true },
    template: { themeCode: 'GENERIC', config, assets },
    media: [],
    guest: { name: 'Budi', customGreeting: 'Halo', maxPax: 2 },
    invitation: { customMessage: 'Datang ya' },
    rsvp: { response: 'PENDING', pax: null, canRespond: true },
  });
  const renderGuest = (config: unknown, extra: Record<string, unknown> = {}) =>
    render({ data: guestData(config), ...guestProps, ...extra });

  it('server HTML of all seven styled widgets as a guest', () => {
    const html = renderGuest(cfg(KEYS.map((k) => widgetEl(k, style))));
    matchFixture('blocks-e2-widget-style-rev2-public', html);
  });

  it('no widgetStyle, {} and invalid give identical HTML', () => {
    const none = renderGuest(cfg(KEYS.map((k) => widgetEl(k))));
    const empty = renderGuest(cfg(KEYS.map((k) => widgetEl(k, {}))));
    const invalid = renderGuest(cfg(KEYS.map((k) => widgetEl(k, { textColor: 'red', borderWidthPx: 'x', fontFamily: 'COMIC' }))));
    assert.equal(empty, none);
    assert.equal(invalid, none);
    assert.doesNotMatch(none, /gt-ws/);
  });

  it('revision 1 ignores widgetStyle', () => {
    const styled = renderGuest(cfg(KEYS.map((k) => widgetEl(k, style)), 1));
    const plain = renderGuest(cfg(KEYS.map((k) => widgetEl(k)), 1));
    assert.equal(styled, plain);
  });

  it('wraps every styled widget once', () => {
    const html = renderGuest(cfg(KEYS.map((k) => widgetEl(k, style))));
    assert.equal((html.match(/class="gt-ws /g) ?? []).length, 7);
    assert.match(html, /class="gt-ws gt-ws--text gt-ws--accent gt-ws--bg gt-ws--border-color gt-ws--border-width gt-ws--radius gt-ws--font font-lora"/);
    assert.match(html, /--gt-ws-on-accent:#000000/);
  });

  it('inline colours follow the style', () => {
    const html = renderGuest(cfg(KEYS.map((k) => widgetEl(k, style))));
    assert.match(html, /<h2 class="gt-section-title [^"]*" style="color:#C9A84C">Tanggal Pelaksanaan/);
    assert.match(html, /<p class="gt-event-details__date" style="color:#C9A84C">/);
    assert.match(html, /<p class="gt-event-details__desc" style="color:#112233">/);
    assert.match(html, /<div class="gt-location__card" style="border-color:#445566">/);
    assert.match(html, /<div class="gt-location__icon" style="color:#C9A84C"/);
    assert.match(html, /<p class="gt-location__text" style="color:#112233">/);
  });

  it('completes a lone colour so the card text stays readable (light template)', () => {
    const only = (key: string, ws: unknown) => renderGuest(cfg([widgetEl(key, ws)]));
    // Light text on a light page: the cards get a dark background of their own.
    const lightText = only('eventDetails', { textColor: '#F5E6C8' });
    assert.match(lightText, /class="gt-ws gt-ws--text gt-ws--bg"/);
    assert.match(lightText, /--gt-ws-bg:#000000/);
    assert.match(lightText, /<p class="gt-event-details__desc" style="color:#F5E6C8">/);
    // Dark text on a light page already reads: no background is added.
    assert.doesNotMatch(only('eventDetails', { textColor: '#222222' }), /gt-ws--bg/);
    // A background alone: the text and the titles inside the card follow it.
    const bgOnly = only('eventDetails', { backgroundColor: '#19382C' });
    assert.match(bgOnly, /class="gt-ws gt-ws--text gt-ws--bg"/);
    assert.match(bgOnly, /--gt-ws-text:#FFFFFF/);
    assert.match(bgOnly, /<p class="gt-event-details__desc" style="color:#FFFFFF">/);
    assert.match(bgOnly, /<p class="gt-event-details__date" style="color:#FFFFFF">/);
    // Dark text only: the QRIS card (always dark velvet) gets a light background; the page itself needs none.
    const gift = only('gift', { textColor: '#222222' });
    assert.match(gift, /--gt-ws-qris-bg:#FFFFFF/);
    assert.doesNotMatch(gift, /gt-ws--bg/);
    // Mid-tone accent: the label on buttons and badges is the one with the higher contrast.
    assert.match(only('rsvp', { accentColor: '#B8860B' }), /--gt-ws-on-accent:#000000/);
    assert.match(only('rsvp', { accentColor: '#19382C' }), /--gt-ws-on-accent:#FFFFFF/);
  });

  it('only the styled widget changes', () => {
    const html = renderGuest(cfg([widgetEl('eventDetails'), widgetEl('countdown', style)]));
    assert.equal((html.match(/class="gt-ws /g) ?? []).length, 1);
    const beforeWrapper = html.slice(0, html.indexOf('class="gt-ws '));
    assert.match(beforeWrapper, /gt-event-details/);
    assert.match(html, /<p class="gt-event-details__date" style="color:#7a1f3d">/);
    assert.match(html, /<p class="gt-event-details__desc" style="color:#555555">/);
  });

  it('a styled widget with no content renders nothing', () => {
    const html = render({
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: cfg([widgetEl('rsvp', style)]), assets }, media: [] },
    });
    assert.doesNotMatch(html, /gt-ws/);
    assert.doesNotMatch(html, /data-element-id="w-rsvp"/);
  });

  it('the legacy rsvpQr key is styled like rsvp', () => {
    const html = renderGuest(cfg([widgetEl('rsvpQr', style)]));
    assert.equal((html.match(/class="gt-ws /g) ?? []).length, 1);
  });

  it('a styled gallery is left alone', () => {
    const styled = renderGuest(cfg([{ ...widgetEl('gallery', style), galleryLayout: 'grid2' }]), { isPreview: true });
    const plain = renderGuest(cfg([{ ...widgetEl('gallery'), galleryLayout: 'grid2' }]), { isPreview: true });
    assert.equal(styled, plain);
    assert.doesNotMatch(styled, /gt-ws/);
  });
});

describe('built-in music button (pinned before the Fase D3 refactor)', () => {
  const FAB =
    '<audio src="/templates/lagu.mp3" loop="" preload="none" aria-hidden="true"></audio>' +
    '<button id="gt-music-fab" class="gt-fab" type="button" aria-label="Putar musik" title="Putar musik">' +
    '<svg class="gt-fab__icon" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"></circle>' +
    '<path d="M10 8.5l6 3.5-6 3.5V8.5z" fill="currentColor"></path></svg></button>';
  const song = { slot: 'music', src: '/templates/lagu.mp3', order: 0, mimeType: 'audio/mpeg' };
  const page = (config: unknown, withSong: unknown[], extra: Record<string, unknown> = {}) =>
    render({
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config, assets: [...assets, ...withSong] }, media: [] },
      isPreview: true,
      previewFocus: 'page',
      ...extra,
    });

  it('ends the opened page with the audio and the button, in every layout', () => {
    for (const config of [legacyConfig, blocksConfig([coverBlock]), { ...blocksConfig([coverBlock]), renderRevision: 2 }]) {
      const html = page(config, [song]);
      assert.ok(html.endsWith(FAB), html.slice(-900));
      assert.equal(html.replace(FAB, ''), page(config, []));
    }
  });

  it('renders nothing for an empty source or while the cover is closed', () => {
    assert.doesNotMatch(page(legacyConfig, [{ ...song, src: '' }]), /<audio|gt-music-fab/);
    const closed = render({
      data: { event: baseEvent, template: { themeCode: 'GENERIC', config: blocksConfig([coverBlock]), assets: [song] }, media: [] },
    });
    assert.doesNotMatch(closed, /<audio|gt-music-fab/);
  });
});

describe('music before opening (Fase D3)', () => {
  const song = { slot: 'music', src: '/templates/lagu.mp3', order: 0, mimeType: 'audio/mpeg' };
  const page = (extra: Record<string, unknown>, blocks: unknown[] = [coverBlock], props: Record<string, unknown> = {}) =>
    render({
      data: {
        event: baseEvent,
        template: { themeCode: 'GENERIC', config: { ...blocksConfig(blocks), renderRevision: 2, ...extra }, assets: [song] },
        media: [],
      },
      ...props,
    });
  const autoplay = { music: { autoplayOnOpen: true } };
  const audios = (html: string) => (html.match(/<audio/g) ?? []).length;

  it('autoplay mounts the audio while the cover is closed, without the button', () => {
    const html = page(autoplay);
    assert.equal(audios(html), 1);
    assert.doesNotMatch(html, /gt-music-fab/);
    assert.equal(audios(page({})), 0);
  });

  it('a music action on the cover mounts it too', () => {
    const cover = { ...coverBlock, elements: [textEl('m', { interaction: { action: 'music', musicMode: 'toggle' } })] };
    const html = page({}, [cover]);
    assert.equal(audios(html), 1);
    assert.match(html, /aria-label="Putar atau jeda musik"/);
  });

  it('an opened page has one audio and the built-in button', () => {
    const html = page(autoplay, [coverBlock], { isPreview: true, previewFocus: 'page' });
    assert.equal(audios(html), 1);
    assert.match(html, /gt-music-fab/);
  });
});

describe('menu and music toggle (Fase D3)', () => {
  const song = { slot: 'music', src: '/templates/lagu.mp3', order: 0, mimeType: 'audio/mpeg' };
  const nav = (extra: Record<string, unknown> = {}) => ({
    ...textEl('nav'), kind: 'navMenu', navDock: 'bottom',
    navItems: [
      { blockId: 'aa', label: 'Mempelai', icon: 'heart' },
      { blockId: 'bb', label: 'Lokasi Acara' },
      { blockId: 'hilang', label: 'Hilang', icon: 'gift' },
    ],
    ...extra,
  });
  const toggle = (id: string, extra: Record<string, unknown> = {}) => ({ ...textEl(id), kind: 'musicToggle', width: 48, ...extra });
  const page = (blocks: unknown[], opts: { config?: Record<string, unknown>; noSong?: boolean; props?: Record<string, unknown> } = {}) =>
    render({
      data: {
        event: baseEvent,
        template: { themeCode: 'GENERIC', config: { ...blocksConfig(blocks), renderRevision: 2, ...opts.config }, assets: opts.noSong ? [] : [song] },
        media: [],
      },
      ...opts.props,
    });
  const two = (first: unknown[], second: unknown[] = []) => [
    coverBlock,
    { id: 'aa', kind: 'custom', label: 'A', elements: [textEl('ta', { text: 'Satu' }), ...first] },
    { id: 'bb', kind: 'custom', label: 'B', elements: [textEl('tb', { text: 'Dua' }), ...second] },
  ];
  const edit = { isPreview: true, previewFocus: 'page', onSelectLayer: () => undefined };
  const navHtml = (html: string) => /<nav[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';

  it('server HTML with a menu and two toggles', () => {
    const html = page(two([nav(), toggle('inl')], [toggle('dok', { musicDock: 'topRight', musicShape: 'square' })]), {
      config: { music: { autoplayOnOpen: true } },
    });
    matchFixture('blocks-d3-nav-music-rev2-public', html);
  });

  it('the menu waits, hidden, beside the page while the cover is closed', () => {
    const html = page(two([nav()]));
    assert.equal((html.match(/<nav/g) ?? []).length, 1);
    assert.match(navHtml(html), /^<nav[^>]*aria-label="Menu undangan"[^>]* hidden=""/);
    assert.ok(html.indexOf('<nav') > html.indexOf('</main>'));
    assert.match(navHtml(html), /<button type="button"[^>]*aria-label="Lokasi Acara"/);
    assert.doesNotMatch(html, /aria-current|Hilang/);
    assert.match(html, /<main class="gt-blocks-column gt-has-nav-bottom"/);
    assert.match(page(two([nav({ navDock: 'top' })])), /<main class="gt-blocks-column gt-has-nav-top"/);
    assert.doesNotMatch(navHtml(page(two([nav()]), { props: edit })), / hidden=""/);
  });

  it('only an item with an icon has an SVG; every item has its label', () => {
    const [first, second] = navHtml(page(two([nav()]))).split('</button>');
    assert.match(first, /<svg[^>]*aria-hidden="true"/);
    assert.match(first, />Mempelai</);
    assert.doesNotMatch(second, /<svg/);
    assert.match(second, />Lokasi Acara</);
  });

  it('without a usable item guests get no menu; the studio shows a placeholder', () => {
    const empty = two([nav({ navItems: [{ blockId: 'hilang', label: 'X' }] })]);
    const html = page(empty);
    assert.doesNotMatch(html, /<nav|gt-has-nav|gt-fixed-layer/);
    assert.match(navHtml(page(empty, { props: edit })), /Menu kosong/);
    assert.doesNotMatch(page(empty, { props: { ...edit, interactionsLive: true } }), /<nav/);
  });

  it('a toggle sits in its section or, docked, outside every section', () => {
    const inline = page(two([toggle('m')]));
    assert.ok(inline.indexOf('gt-music-toggle') < inline.indexOf('</main>'));
    assert.match(inline, /class="gt-music-toggle[^"]*"[^>]*aria-label="Putar musik"/);
    const docked = page(two([toggle('m', { musicDock: 'bottomLeft' })]));
    assert.ok(docked.indexOf('gt-music-toggle') > docked.indexOf('</main>'));
    assert.match(docked, /data-element-id="m"[^>]* hidden=""/);
  });

  it('a toggle docked on the cover shows over the closed cover', () => {
    const cover = { ...coverBlock, elements: [toggle('m', { musicDock: 'topLeft' })] };
    const html = page([cover]);
    assert.match(html, /gt-fixed-layer--over-cover/);
    assert.doesNotMatch(html, /data-element-id="m"[^>]* hidden=""/);
  });

  it('a toggle docked on the closed cover sits inside the cover dialog; page controls stay outside', () => {
    const cover = { ...coverBlock, elements: [toggle('m', { musicDock: 'topLeft' })] };
    const rest = two([nav(), toggle('p', { musicDock: 'topRight' })]).slice(1);
    const html = page([cover, ...rest]);
    assert.equal((html.match(/role="dialog"/g) ?? []).length, 1);
    const dialog = html.slice(html.indexOf('role="dialog"'), html.indexOf('<main'));
    assert.match(dialog, /gt-blocks-cover/);
    assert.match(dialog, /data-element-id="m"/);
    assert.match(dialog, /<button[^>]*gt-music-toggle/);
    assert.doesNotMatch(dialog, /<nav|data-element-id="p"/);
    const after = html.slice(html.indexOf('</main>'));
    assert.match(after, /<nav/);
    assert.match(after, /data-element-id="p"[^>]* hidden=""/);
    assert.equal((html.match(/data-element-id="m"/g) ?? []).length, 1);

    // Opened: no dialog left, one layer with everything.
    const opened = page([cover, ...rest], { props: { isPreview: true, previewFocus: 'page', interactionsLive: true } });
    assert.doesNotMatch(opened, /role="dialog"/);
    assert.equal((opened.match(/class="gt-fixed-layer/g) ?? []).length, 1);
    // Studio on the cover: still one layer, with each button once.
    const studio = page([cover, ...rest], { props: { ...edit, previewFocus: 'cover' } });
    assert.equal((studio.match(/class="gt-fixed-layer/g) ?? []).length, 1);
    assert.equal((studio.match(/data-element-id="m"/g) ?? []).length, 1);
  });

  it('a preview without the studio around it behaves like the published page, not like the canvas', () => {
    // No song and no usable item: the canvas shows a dimmed button and a placeholder, the page neither.
    const blocks = two([nav({ navItems: [{ blockId: 'hilang', label: 'X' }] }), toggle('m')]);
    const data = {
      event: baseEvent,
      template: { themeCode: 'GENERIC', config: { ...blocksConfig(blocks), renderRevision: 2 }, assets: [] },
      media: [],
    };
    const html = renderToStaticMarkup(
      React.createElement(RenderTheme, { themeCode: 'GENERIC', data, uniqueCode: '', isPreview: true, mode: 'PUBLIC' } as never),
    );
    assert.match(html, /Satu/);
    assert.doesNotMatch(html, /gt-music-toggle|Menu kosong/);
    const studio = page(blocks, { noSong: true, props: edit });
    assert.match(studio, /gt-music-toggle--dim/);
    assert.match(studio, /Menu kosong/);
  });

  it('without a song the toggle is absent for guests and dimmed in the studio', () => {
    for (const musicDock of ['inline', 'topLeft']) {
      const blocks = two([toggle('m', { musicDock })]);
      assert.doesNotMatch(page(blocks, { noSong: true }), /gt-music-toggle|gt-fixed-layer|data-element-id="m"/);
      assert.match(page(blocks, { noSong: true, props: edit }), /gt-music-toggle--dim/);
    }
  });

  it('the built-in button leaves only when guests can reach a toggle', () => {
    const opened = { props: { isPreview: true, previewFocus: 'page' } };
    const audios = (html: string) => (html.match(/<audio/g) ?? []).length;
    const reachable = page(two([toggle('m')]), opened);
    assert.doesNotMatch(reachable, /gt-music-fab/);
    assert.equal(audios(reachable), 1);
    const lost = page([{ ...coverBlock, elements: [toggle('m')] }, ...two([]).slice(1)], opened);
    assert.match(lost, /gt-music-fab/);
    assert.equal(audios(lost), 1);
  });

  it('startHidden hides a docked toggle and the menu until something shows them', () => {
    const blocks = two([nav({ startHidden: true }), toggle('m', { musicDock: 'topLeft', startHidden: true })]);
    const html = page(blocks, { props: { ...edit, interactionsLive: true } });
    assert.match(navHtml(html), / hidden=""/);
    assert.match(html, /data-element-id="m"[^>]* hidden=""/);
  });

  it('nav-music.css clears the bar and keeps a 44px touch target', () => {
    const css = readFileSync(path.join(__dirname, 'nav-music.css'), 'utf8');
    assert.match(css, /env\(safe-area-inset-bottom, 0px\)/);
    assert.match(css, /scroll-margin-top/);
    assert.match(css, /44px/);
    assert.match(css, /:focus-visible/);
  });

  it('snapGuidesEqual detects unchanged guides so drag does not re-render the block', () => {
    const g1 = { axis: 'x' as const, pos: 100, start: 0, end: 200 };
    const g2 = { axis: 'y' as const, pos: 50, start: 10, end: 300 };
    assert.equal(snapGuidesEqual([], []), true);
    assert.equal(snapGuidesEqual([g1, g2], [{ ...g1 }, { ...g2 }]), true);
    assert.equal(snapGuidesEqual([g1], []), false);
    assert.equal(snapGuidesEqual([g1], [{ ...g1, pos: 101 }]), false);
    assert.equal(snapGuidesEqual([g1], [{ ...g1, axis: 'y' }]), false);
    assert.equal(snapGuidesEqual([g1], [{ ...g1, start: 5 }]), false);
    assert.equal(snapGuidesEqual([g1], [{ ...g1, end: 205 }]), false);
  });
});
