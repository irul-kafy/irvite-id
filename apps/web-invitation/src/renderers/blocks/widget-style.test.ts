import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  contrastRatio,
  MIN_BODY_CONTRAST,
  readableOn,
  resolveWidgetStyle,
  solidOver,
  widgetStyleProps,
  WIDGET_STYLE_LIMITS,
  type WidgetStyleContext,
} from './widget-style';
import type { NormalizedWidgetStyle } from '../../utils/config-normalizer';

const read = (rel: string) => readFileSync(path.join(__dirname, rel), 'utf8');
const MODULE_CSS = ['../../components/wishes/wishes-section.module.css', '../../components/qris/QrisGiftCard.module.css'];

describe('widgetStyleProps (Fase E2)', () => {
  it('has the same limits as the API', () => {
    assert.deepEqual(WIDGET_STYLE_LIMITS, { borderWidth: { min: 0, max: 20 }, cornerRadius: { min: 0, max: 80 } });
  });

  it('maps each field to its class and variables only', () => {
    assert.deepEqual(widgetStyleProps({ textColor: '#112233' }, 'font-x'), {
      className: 'gt-ws gt-ws--text',
      style: { '--gt-ws-text': '#112233', '--gt-ws-on-text': '#FFFFFF', '--gt-ws-qris-bg': '#FFFFFF' },
    });
    assert.deepEqual(widgetStyleProps({ accentColor: '#19382C' }, 'font-x'), {
      className: 'gt-ws gt-ws--accent',
      style: { '--gt-ws-accent': '#19382C', '--gt-ws-on-accent': '#FFFFFF' },
    });
    const bgOnly = widgetStyleProps({ backgroundColor: '#FFFFFF80' }, '');
    assert.equal(bgOnly.className, 'gt-ws gt-ws--bg');
    assert.deepEqual(Object.keys(bgOnly.style).sort(), ['--gt-ws-bg', '--gt-ws-field-bg', '--gt-ws-field-text']);
    assert.deepEqual(widgetStyleProps({ borderColor: '#445566' }, ''), {
      className: 'gt-ws gt-ws--border-color',
      style: { '--gt-ws-border-color': '#445566' },
    });
    assert.deepEqual(widgetStyleProps({ borderWidthPx: 3 }, ''), {
      className: 'gt-ws gt-ws--border-width',
      style: { '--gt-ws-border-width': '3px' },
    });
    assert.deepEqual(widgetStyleProps({ cornerRadiusPx: 0 }, ''), {
      className: 'gt-ws gt-ws--radius',
      style: { '--gt-ws-radius': '0px' },
    });
    assert.deepEqual(widgetStyleProps({ fontFamily: 'LORA' }, 'font-lora'), {
      className: 'gt-ws gt-ws--font font-lora',
      style: {},
    });
  });

  it('combines every field', () => {
    const { className, style } = widgetStyleProps(
      { textColor: '#112233', accentColor: '#C9A84C', backgroundColor: '#FFFFFF80', borderColor: '#445566', borderWidthPx: 3, cornerRadiusPx: 24, fontFamily: 'LORA' },
      'font-lora',
    );
    assert.equal(
      className,
      'gt-ws gt-ws--text gt-ws--accent gt-ws--bg gt-ws--border-color gt-ws--border-width gt-ws--radius gt-ws--font font-lora',
    );
    assert.equal(Object.keys(style).length, 10);
  });

  it('on-accent text stays readable', () => {
    assert.equal(readableOn('#FFF3C4'), '#000000');
    assert.equal(readableOn('#19382C'), '#FFFFFF');
    assert.equal(widgetStyleProps({ accentColor: '#FFF3C4' }, '').style['--gt-ws-on-accent' as never], '#000000');
  });
});

describe('readableOn (Fase E2)', () => {
  it('picks the label with the higher contrast on common mid-tone accents', () => {
    // The old brightness cut-off picked white on all four: 3.25, 2.49, 2.59 and 3.19 to 1.
    for (const accent of ['#B8860B', '#00B8A9', '#1DB954', '#D97706']) {
      assert.equal(readableOn(accent), '#000000', accent);
      assert.ok(contrastRatio(accent, '#000000') >= MIN_BODY_CONTRAST, accent);
    }
    assert.equal(readableOn('#FFF3C4'), '#000000');
    assert.equal(readableOn('#19382C'), '#FFFFFF');
    assert.ok(contrastRatio('#19382C', '#FFFFFF') >= MIN_BODY_CONTRAST);
  });

  it('computes WCAG contrast', () => {
    assert.equal(Math.round(contrastRatio('#000000', '#FFFFFF')), 21);
    assert.equal(contrastRatio('#777777', '#777777'), 1);
    assert.ok(Math.abs(contrastRatio('#B8860B', '#FFFFFF') - 3.25) < 0.05);
    assert.ok(contrastRatio('#B8860B', '#000000') > 5.35);
  });

  it('sweep of the RGB cube: the chosen label always has the higher contrast and never drops below 4.5:1', () => {
    let worst = Infinity;
    let below45 = 0;
    for (let r = 0; r <= 255; r += 15) {
      for (let g = 0; g <= 255; g += 15) {
        for (let b = 0; b <= 255; b += 15) {
          const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
          const chosen = readableOn(hex);
          const other = chosen === '#FFFFFF' ? '#000000' : '#FFFFFF';
          const got = contrastRatio(hex, chosen);
          assert.ok(got >= contrastRatio(hex, other), hex);
          worst = Math.min(worst, got);
          if (got < MIN_BODY_CONTRAST) below45 += 1;
        }
      }
    }
    assert.ok(worst >= MIN_BODY_CONTRAST, `worst ${worst}`);
    assert.equal(below45, 0);
  });

  it('composites a colour with alpha over a base', () => {
    assert.equal(solidOver('#FFFFFF80', '#000000'), '#808080');
    assert.equal(solidOver('#11223300', '#FFFFFF'), '#FFFFFF');
    assert.equal(solidOver('#112233', '#FFFFFF'), '#112233');
  });
});

describe('resolveWidgetStyle and widgetStyleProps keep body text readable (Fase E2)', () => {
  const LIGHT: WidgetStyleContext = { dark: false, pageBackground: '#FFF8F0' };
  const DARK: WidgetStyleContext = { dark: true, pageBackground: '#0F1A14' };
  const THEMES: Array<[string, WidgetStyleContext]> = [['light', LIGHT], ['dark', DARK]];
  const surface = (ctx: WidgetStyleContext) => (ctx.dark ? ctx.pageBackground! : '#FFFFFF');
  const VELVET = '#2C0D16';
  const VELVET_TEXT = '#F4DFB0';

  const TEXTS = ['#222222', '#F5E6C8', '#B8860B', '#FFFFFF', '#7A1F3D'];
  const ACCENTS = ['#B8860B', '#00B8A9', '#1DB954', '#D97706', '#FFF3C4', '#19382C'];
  const BGS = ['#FFFFFF', '#19382C', '#FFFFFF80', '#0F1A14', '#C9A84C', '#FF0000'];

  /** Every combination of the optional colours: each alone, in pairs and all three. */
  const combos: NormalizedWidgetStyle[] = [];
  for (const t of [undefined, ...TEXTS]) {
    for (const a of [undefined, ...ACCENTS]) {
      for (const b of [undefined, ...BGS]) {
        if (t === undefined && a === undefined && b === undefined) continue;
        combos.push({ textColor: t, accentColor: a, backgroundColor: b });
      }
    }
  }

  /** A pair the admin picked in full is theirs; every other combination is ours to keep readable. */
  const adminPairIsWeak = (ws: NormalizedWidgetStyle, ctx: WidgetStyleContext) =>
    ws.textColor !== undefined &&
    ws.backgroundColor !== undefined &&
    contrastRatio(ws.textColor, solidOver(ws.backgroundColor, surface(ctx))) < MIN_BODY_CONTRAST;

  const clean = (ws: NormalizedWidgetStyle): NormalizedWidgetStyle =>
    Object.fromEntries(Object.entries(ws).filter(([, v]) => v !== undefined));

  it('covers a real matrix', () => {
    assert.equal(combos.length, 6 * 7 * 7 - 1);
  });

  for (const [name, ctx] of THEMES) {
    it(`${name} theme: card text on card background is at least 4.5:1 for every combination`, () => {
      let checked = 0;
      for (const input of combos) {
        if (adminPairIsWeak(input, ctx)) continue;
        const ws = clean(input);
        const { style } = widgetStyleProps(ws, '', ctx);
        const resolved = resolveWidgetStyle(ws, ctx);
        const label = JSON.stringify(ws);
        // The card: its own background (set or derived), else the template's surface.
        const bg = style['--gt-ws-bg' as never] as string | undefined;
        const text = style['--gt-ws-text' as never] as string | undefined;
        if (bg !== undefined) {
          assert.ok(text !== undefined, `text missing for a set background: ${label}`);
          const card = solidOver(bg, surface(ctx));
          assert.ok(contrastRatio(text, card) >= MIN_BODY_CONTRAST, `text on card ${label}`);
          // Fields and avatars inside the wishes card.
          const fieldBg = style['--gt-ws-field-bg' as never] as string;
          const fieldText = style['--gt-ws-field-text' as never] as string;
          assert.ok(contrastRatio(fieldText, fieldBg) >= MIN_BODY_CONTRAST, `field ${label}`);
          // The selected RSVP choice is inverted, so its label must read on the text colour.
          const onText = style['--gt-ws-on-text' as never] as string;
          assert.ok(contrastRatio(onText, text) >= MIN_BODY_CONTRAST, `selected choice ${label}`);
        } else if (text !== undefined) {
          assert.ok(contrastRatio(text, surface(ctx)) >= MIN_BODY_CONTRAST, `text on surface ${label}`);
        }
        // Buttons and badges are filled with the accent.
        const accent = style['--gt-ws-accent' as never] as string | undefined;
        if (accent !== undefined) {
          assert.ok(contrastRatio(style['--gt-ws-on-accent' as never] as string, accent) >= MIN_BODY_CONTRAST, `on-accent ${label}`);
        }
        // Resolving twice changes nothing.
        assert.deepEqual(resolveWidgetStyle(resolved, ctx), resolved, label);
        checked += 1;
      }
      assert.ok(checked > 120, `checked ${checked}`);
    });

    it(`${name} theme: the QRIS card always has a readable text/background pair`, () => {
      for (const input of combos) {
        if (adminPairIsWeak(input, ctx)) continue;
        const ws = clean(input);
        const { style } = widgetStyleProps(ws, '', ctx);
        const label = JSON.stringify(ws);
        // Same fallback chain as .themeRoyalVelvet: --gt-ws-bg, then --gt-ws-qris-bg, then velvet.
        const bgVar = (style['--gt-ws-bg' as never] ?? style['--gt-ws-qris-bg' as never]) as string | undefined;
        const bg = bgVar === undefined ? VELVET : solidOver(bgVar, surface(ctx));
        const text = (style['--gt-ws-text' as never] as string | undefined) ?? VELVET_TEXT;
        assert.ok(contrastRatio(text, bg) >= MIN_BODY_CONTRAST, `qris text ${label}: ${text} on ${bg}`);
        // Badge and buttons: accent fill with its label, else the card text on the translucent gold.
        const accent = style['--gt-ws-accent' as never] as string | undefined;
        if (accent !== undefined) {
          assert.ok(contrastRatio(style['--gt-ws-on-accent' as never] as string, accent) >= MIN_BODY_CONTRAST, `qris badge ${label}`);
        }
      }
    });
  }

  it('the review scenarios', () => {
    // I1: QRIS on a light template. Dark text must not sit on velvet; accent and background must not mix with velvet.
    const text = widgetStyleProps({ textColor: '#222222' }, '', LIGHT).style as Record<string, string>;
    assert.equal(text['--gt-ws-qris-bg'], '#FFFFFF');
    const light = widgetStyleProps({ textColor: '#F5E6C8' }, '', DARK).style as Record<string, string>;
    assert.equal(light['--gt-ws-qris-bg'], undefined);
    const bg = widgetStyleProps({ backgroundColor: '#FFFFFF' }, '', LIGHT).style as Record<string, string>;
    assert.equal(bg['--gt-ws-text'], '#000000');
    const accent = widgetStyleProps({ accentColor: '#19382C' }, '', LIGHT).style as Record<string, string>;
    assert.equal(accent['--gt-ws-on-accent'], '#FFFFFF');
    assert.equal(accent['--gt-ws-bg'], undefined);
    assert.equal(accent['--gt-ws-text'], undefined);
    // I2: white text on a dark background needs no accent for the selected choice to read.
    const dark = widgetStyleProps({ textColor: '#FFFFFF', backgroundColor: '#19382C' }, '', LIGHT).style as Record<string, string>;
    assert.equal(dark['--gt-ws-on-text'], '#000000');
    // I3: a white background on a dark template gets dark field text, not the theme's white.
    const white = widgetStyleProps({ backgroundColor: '#FFFFFF' }, '', DARK).style as Record<string, string>;
    assert.ok(contrastRatio(white['--gt-ws-field-text'], white['--gt-ws-field-bg']) >= MIN_BODY_CONTRAST);
    assert.equal(white['--gt-ws-field-text'], '#000000');
  });

  it('leaves a style that already reads, and a full admin pair, untouched', () => {
    assert.deepEqual(resolveWidgetStyle({ textColor: '#222222' }, LIGHT), { textColor: '#222222' });
    assert.deepEqual(resolveWidgetStyle({ textColor: '#F5E6C8' }, DARK), { textColor: '#F5E6C8' });
    const weak = { textColor: '#EEEEEE', backgroundColor: '#FFFFFF' };
    assert.deepEqual(resolveWidgetStyle(weak, LIGHT), weak);
    assert.deepEqual(resolveWidgetStyle({ accentColor: '#B8860B', cornerRadiusPx: 4 }, LIGHT), { accentColor: '#B8860B', cornerRadiusPx: 4 });
  });

  it('a background with alpha is judged over the template surface', () => {
    // 50% white over a dark page is mid grey: the text is chosen for that, not for pure white.
    const over = resolveWidgetStyle({ backgroundColor: '#FFFFFF80' }, DARK);
    const card = solidOver('#FFFFFF80', '#0F1A14');
    assert.ok(contrastRatio(over.textColor!, card) >= MIN_BODY_CONTRAST);
  });
});

describe('widget-style.css and module CSS (Fase E2)', () => {
  it('every variable read in the CSS modules has a fallback', () => {
    for (const file of MODULE_CSS) {
      assert.doesNotMatch(read(file), /var\(\s*--gt-ws-[a-z-]+\s*\)/, file);
    }
  });

  it('the text colour never reaches text outside the cards when a background is set', () => {
    const css = read('./widget-style.css').replace(/\/\*[\s\S]*?\*\//g, '');
    // The whole-widget colour is for widgets without a background only.
    assert.match(css, /\.gt-ws\.gt-ws--text:not\(\.gt-ws--bg\) \{ color: var\(--gt-ws-text\); \}/);
    assert.doesNotMatch(css, /\.gt-ws\.gt-ws--text \{ color/);
    // The wishes title and description variables are set on the section only without a background.
    assert.match(css, /\.gt-ws\.gt-ws--text:not\(\.gt-ws--bg\) #wishes \{\s*--w-text-title: var\(--gt-ws-text\);\s*--w-text-body: var\(--gt-ws-text\);/);
    assert.doesNotMatch(css, /\.gt-ws\.gt-ws--text #wishes/);
    // With a background, the text lands on the card variables the module reads for label, name, message and empty title.
    assert.match(css, /--gt-ws-card-title: var\(--gt-ws-text\)/);
    assert.match(css, /--gt-ws-card-body: var\(--gt-ws-text\)/);
  });

  it('the text rule never sets the selected choice text without its background', () => {
    const css = read('./widget-style.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
    for (const { sel, body } of rules) {
      if (!/--rsvp-choice-active-text/.test(body)) continue;
      assert.match(body, /--rsvp-choice-active-bg/, sel);
    }
  });

  it('wishes fields and avatars get an opaque colour with a readable text under a background', () => {
    const css = read('./widget-style.css');
    const block = css.match(/\.gt-ws\.gt-ws--bg #wishes \{[^}]*\}/)?.[0] ?? '';
    for (const v of ['--w-input-bg', '--w-input-text', '--w-avatar-bg', '--w-avatar-text']) assert.ok(block.includes(v), v);
    assert.match(block, /--w-input-bg: var\(--gt-ws-field-bg\)/);
    assert.match(block, /--w-input-text: var\(--gt-ws-field-text\)/);
  });

  it('the QRIS card never keeps velvet text or buttons next to a custom colour', () => {
    const css = read('../../components/qris/QrisGiftCard.module.css');
    const velvet = css.slice(css.indexOf('/* 1. ROYAL VELVET */'), css.indexOf('/* 2. SEKAR KEDATON */'));
    assert.match(velvet, /background: var\(--gt-ws-bg, var\(--gt-ws-qris-bg,/);
    assert.match(velvet, /\.badgeRow \{[^}]*color: var\(--gt-ws-on-accent,/);
    assert.match(velvet, /\.actionBtn \{[^}]*color: var\(--gt-ws-on-accent,/);
    assert.match(velvet, /\.actionBtn \{[^}]*background: var\(--gt-ws-accent,/);
  });

  it('QR surfaces are never styled', () => {
    const css = read('./widget-style.css');
    for (const word of ['qr-box', 'qrFrame', 'modal']) assert.ok(!css.includes(word), word);
  });

  it('every rule is scoped', () => {
    const css = read('./widget-style.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@'));
    assert.ok(selectors.length > 10);
    for (const list of selectors) {
      for (const sel of list.split(',')) assert.match(sel.trim(), /^\.gt-ws/, sel);
    }
  });
});
