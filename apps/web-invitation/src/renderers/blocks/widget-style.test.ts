import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { readableOn, widgetStyleProps, WIDGET_STYLE_LIMITS } from './widget-style';

const read = (rel: string) => readFileSync(path.join(__dirname, rel), 'utf8');
const MODULE_CSS = ['../../components/wishes/wishes-section.module.css', '../../components/qris/QrisGiftCard.module.css'];

describe('widgetStyleProps (Fase E2)', () => {
  it('has the same limits as the API', () => {
    assert.deepEqual(WIDGET_STYLE_LIMITS, { borderWidth: { min: 0, max: 20 }, cornerRadius: { min: 0, max: 80 } });
  });

  it('maps each field to its class and variables only', () => {
    assert.deepEqual(widgetStyleProps({ textColor: '#112233' }, 'font-x'), {
      className: 'gt-ws gt-ws--text',
      style: { '--gt-ws-text': '#112233' },
    });
    assert.deepEqual(widgetStyleProps({ accentColor: '#19382C' }, 'font-x'), {
      className: 'gt-ws gt-ws--accent',
      style: { '--gt-ws-accent': '#19382C', '--gt-ws-on-accent': '#FFFFFF' },
    });
    assert.deepEqual(widgetStyleProps({ backgroundColor: '#FFFFFF80' }, ''), {
      className: 'gt-ws gt-ws--bg',
      style: { '--gt-ws-bg': '#FFFFFF80' },
    });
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
    assert.equal(Object.keys(style).length, 7);
  });

  it('on-accent text stays readable', () => {
    assert.equal(readableOn('#FFF3C4'), '#1A1A1A');
    assert.equal(readableOn('#19382C'), '#FFFFFF');
    assert.equal(widgetStyleProps({ accentColor: '#FFF3C4' }, '').style['--gt-ws-on-accent' as never], '#1A1A1A');
  });
});

describe('widget-style.css and module CSS (Fase E2)', () => {
  it('every variable read in the CSS modules has a fallback', () => {
    for (const file of MODULE_CSS) {
      assert.doesNotMatch(read(file), /var\(\s*--gt-ws-[a-z-]+\s*\)/, file);
    }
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
