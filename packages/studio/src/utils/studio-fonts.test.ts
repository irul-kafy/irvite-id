import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STUDIO_FONT_MAP,
  STUDIO_FONTS,
  STUDIO_FONT_BY_KEY,
  STUDIO_FONT_CATEGORIES,
  STUDIO_FONT_FAMILY_VALUES,
  STUDIO_FONT_KEYS,
  buildDynamicFontCss,
  buildGoogleFontsCssUrls,
  buildStudioFontMap,
  dynamicFontClassName,
  filterDynamicFontKeys,
  filterStudioFonts,
} from './studio-fonts';
import { widgetStyleErrors } from './widget-style';
import { navMusicErrors } from './nav-music-rules';
import type { CanvasElement } from './template-studio-model';

test('catalog contains exactly 300 unique curated Google fonts across 6 categories', () => {
  assert.strictEqual(STUDIO_FONTS.length, 300);
  assert.strictEqual(STUDIO_FONT_KEYS.length, 300);
  assert.strictEqual(new Set(STUDIO_FONT_KEYS).size, 300);
  assert.deepStrictEqual(
    STUDIO_FONTS.map((f) => f.key),
    [...STUDIO_FONT_KEYS],
  );
  assert.strictEqual(STUDIO_FONT_FAMILY_VALUES.length, 302);

  const counts = new Map<string, number>();
  for (const f of STUDIO_FONTS) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  assert.deepStrictEqual(Object.fromEntries(counts), {
    kaligrafi: 70,
    serif: 80,
    modern: 70,
    estetik: 40,
    tulis_tangan: 25,
    arab: 15,
  });
  assert.strictEqual(STUDIO_FONT_CATEGORIES.length, 7);
});

test('4 core fonts are preserved and 296 dynamic fonts build chunked CSS2 URLs', () => {
  const core = STUDIO_FONTS.filter((f) => f.isCore).map((f) => f.key);
  assert.deepStrictEqual(core.sort(), ['INTER', 'LORA', 'MONTSERRAT', 'PLAYFAIR_DISPLAY']);

  const urls = buildGoogleFontsCssUrls(['INTER', 'GREAT_VIBES', 'AMIRI', 'heading', 'body', 'FAKE_FONT'], 12);
  assert.strictEqual(urls.length, 1);
  assert.match(urls[0]!, /^https:\/\/fonts\.googleapis\.com\/css2\?/);
  assert.match(urls[0]!, /family=Great\+Vibes/);
  assert.match(urls[0]!, /family=Amiri/);
  assert.doesNotMatch(urls[0]!, /Inter/);
  assert.doesNotMatch(urls[0]!, /FAKE_FONT/);

  const allUrls = buildGoogleFontsCssUrls(STUDIO_FONT_KEYS, 12);
  assert.strictEqual(allUrls.length, 25);
});

test('dynamic font CSS and fontMap builder respect core overrides', () => {
  const css = buildDynamicFontCss(['INTER', 'GREAT_VIBES', 'GREAT_VIBES', 'AMIRI']);
  assert.doesNotMatch(css, /irv-font-INTER/);
  assert.match(css, /\.irv-font-GREAT_VIBES\{font-family:'Great Vibes', cursive;\}/);
  assert.match(css, /\.irv-font-AMIRI\{font-family:'Amiri', serif;\}/);

  const map = buildStudioFontMap({
    INTER: { className: 'next-inter', label: 'Inter', family: 'InterLocal' },
  });
  assert.strictEqual(map.INTER!.className, 'next-inter');
  assert.strictEqual(map.GREAT_VIBES!.className, dynamicFontClassName('GREAT_VIBES'));
  assert.strictEqual(DEFAULT_STUDIO_FONT_MAP.CORMORANT_GARAMOND!.label, 'Cormorant Garamond');
  assert.strictEqual(STUDIO_FONT_BY_KEY.AMIRI!.category, 'arab');
});

test('filterDynamicFontKeys and filterStudioFonts handle search and category filtering', () => {
  assert.deepStrictEqual(filterDynamicFontKeys(['heading', 'body', 'PLAYFAIR_DISPLAY', 'CINZEL', 'CINZEL', null]), ['CINZEL']);
  assert.strictEqual(filterStudioFonts('', 'arab').length, 15);
  assert.strictEqual(filterStudioFonts('', 'kaligrafi').length, 70);
  assert.ok(filterStudioFonts('cormorant', 'all').some((f) => f.key === 'CORMORANT_GARAMOND'));
  assert.strictEqual(filterStudioFonts('tidak-ada-font-ini', 'all').length, 0);
});

test('widgetStyleErrors and navMusicErrors accept new fonts and reject unknown fonts', () => {
  const rsvp: CanvasElement = {
    id: 'w1', kind: 'widget', label: 'RSVP', scope: 'page', x: 0, y: 0, width: 300, zIndex: 1, opacity: 1,
    widgetKey: 'rsvp', widgetStyle: { fontFamily: 'GREAT_VIBES' },
  };
  assert.deepStrictEqual(widgetStyleErrors(rsvp, 2), []);
  const badWidget: CanvasElement = { ...rsvp, widgetStyle: { fontFamily: 'NOT_A_FONT' as never } };
  assert.strictEqual(widgetStyleErrors(badWidget, 2).length, 1);

  const nav: CanvasElement = {
    id: 'n1', kind: 'navMenu', label: 'Nav', scope: 'page', x: 0, y: 0, width: 390, zIndex: 10, opacity: 1,
    navDock: 'bottom', navLayout: 'column', navFontSize: 12, navFontFamily: 'CORMORANT_GARAMOND', navItems: [],
  };
  assert.deepStrictEqual(navMusicErrors(nav, 2, 'greeting'), []);
  const badNav: CanvasElement = { ...nav, navFontFamily: 'NOT_A_FONT' as never };
  assert.strictEqual(navMusicErrors(badNav, 2, 'greeting').length, 1);
});
