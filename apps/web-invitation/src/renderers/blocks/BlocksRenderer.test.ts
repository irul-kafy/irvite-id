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
let BlocksRenderer: typeof import('./BlocksRenderer').BlocksRenderer;
let resolveBindingText: typeof import('./bindings').resolveBindingText;
let normalizeConfig: typeof import('../../utils/config-normalizer').normalizeConfig;

before(async () => {
  GenericTheme = (await import('../themes/generic')).default;
  BlocksRenderer = (await import('./BlocksRenderer')).BlocksRenderer;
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
  if (process.env.UPDATE_FIXTURES === '1' || !existsSync(file)) {
    writeFileSync(file, stable, 'utf8');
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
