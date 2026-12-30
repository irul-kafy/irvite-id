import test from 'node:test';
import assert from 'node:assert/strict';
import { STUDIO_FONTS, STUDIO_FONT_KEYS, buildDynamicFontCss, dynamicFontClassName } from 'studio/utils/studio-fonts';
import { ALLOWED_FONTS, normalizeConfig } from '../utils/config-normalizer';
import { collectConfigDynamicFontKeys } from './font-collector';

test('normalizeConfig accepts all 300 Studio fonts across typography, elements, widgets, and navMenu', () => {
  assert.strictEqual(ALLOWED_FONTS.length, 300);
  assert.deepStrictEqual([...ALLOWED_FONTS], [...STUDIO_FONT_KEYS]);

  const normalized = normalizeConfig({
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    theme: {
      primaryColor: '#19382C',
      secondaryColor: '#C5A059',
      backgroundColor: '#FAF8F5',
      textColor: '#1C2420',
    },
    typography: {
      headingFont: 'GREAT_VIBES',
      bodyFont: 'PLUS_JAKARTA_SANS',
    },
    sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
    blocks: [
      {
        id: 'b1',
        kind: 'cover',
        label: 'Sampul',
        height: { mode: 'screen' },
        elements: [
          {
            id: 't1',
            kind: 'text',
            label: 'Judul',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
            text: 'Anindya & Rafi',
            fontFamily: 'CORMORANT_GARAMOND',
          },
          {
            id: 'w1',
            kind: 'widget',
            label: 'RSVP',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
            widgetKey: 'rsvp',
            widgetStyle: { fontFamily: 'AMIRI' },
          },
          {
            id: 'bad',
            kind: 'text',
            label: 'Invalid',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
            fontFamily: 'UNKNOWN_FONT_XYZ',
          },
        ],
      },
      {
        id: 'b2',
        kind: 'greeting',
        label: 'Salam',
        height: { mode: 'auto' },
        elements: [
          {
            id: 'n1',
            kind: 'navMenu',
            label: 'Menu',
            x: 0,
            y: 0,
            width: 390,
            zIndex: 10,
            opacity: 1,
            navFontFamily: 'CINZEL',
          },
        ],
      },
    ],
  });

  assert.strictEqual(normalized.typography.headingFont, 'GREAT_VIBES');
  assert.strictEqual(normalized.typography.bodyFont, 'PLUS_JAKARTA_SANS');
  const els = normalized.blocks![0]!.elements;
  const navEls = normalized.blocks![1]!.elements;
  assert.strictEqual(els[0]!.fontFamily, 'CORMORANT_GARAMOND');
  assert.strictEqual(els[1]!.widgetStyle?.fontFamily, 'AMIRI');
  assert.strictEqual(els[2]!.fontFamily, 'body');
  assert.strictEqual(navEls[0]!.navFontFamily, 'CINZEL');

  const dynKeys = collectConfigDynamicFontKeys(normalized);
  assert.deepStrictEqual(dynKeys, [
    'GREAT_VIBES',
    'PLUS_JAKARTA_SANS',
    'CORMORANT_GARAMOND',
    'AMIRI',
    'CINZEL',
  ]);
  const css = buildDynamicFontCss(dynKeys);
  for (const key of dynKeys) {
    assert.ok(css.includes(`.${dynamicFontClassName(key)}{font-family:`));
  }
  assert.strictEqual(STUDIO_FONTS.length, 300);
});

test('collectConfigDynamicFontKeys excludes core fonts, heading/body roles, and unknown keys', () => {
  const keys = collectConfigDynamicFontKeys({
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
    canvasElements: [
      { fontFamily: 'heading' },
      { fontFamily: 'body' },
      { fontFamily: 'LORA' },
      { fontFamily: 'FAKE_FONT' },
      { fontFamily: 'ALEX_BRUSH' },
    ],
    blocks: [
      {
        elements: [
          { fontFamily: 'MONTSERRAT' },
          { fontFamily: 'ALEX_BRUSH' },
          { navFontFamily: 'CINZEL' },
          { widgetStyle: { fontFamily: 'AMIRI' } },
        ],
      },
    ],
  });
  assert.deepStrictEqual(keys, ['ALEX_BRUSH', 'CINZEL', 'AMIRI']);
});
