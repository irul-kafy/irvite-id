import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT_SHADOW_DEFAULT, clampFontSize, fontSizeLimits, fontWeightCss, textStyleCss } from './text-style';
import type { NormalizedCanvasElement } from '../../utils/config-normalizer';

const el = (extra: Record<string, unknown> = {}) =>
  ({ id: 't', kind: 'text', textEffect: 'none', ...extra }) as unknown as NormalizedCanvasElement;

test('text style css', async (t) => {
  await t.test('fontSizeLimits per revision', () => {
    assert.deepEqual(fontSizeLimits(1), { min: 10, max: 72 });
    assert.deepEqual(fontSizeLimits(2), { min: 8, max: 160 });
  });

  await t.test('text resize clamps to the revision range', () => {
    assert.equal(clampFontSize(300, 2), 160);
    assert.equal(clampFontSize(300, 1), 72);
    assert.equal(clampFontSize(2, 2), 8);
    assert.equal(clampFontSize(2, 1), 10);
    assert.equal(clampFontSize(120.4, 2), 120);
  });

  await t.test('fontWeightCss maps names to numbers on revision 2 only', () => {
    assert.equal(fontWeightCss('normal', 2), 'normal');
    assert.equal(fontWeightCss('medium', 2), 500);
    assert.equal(fontWeightCss('semibold', 2), 600);
    assert.equal(fontWeightCss('bold', 2), 'bold');
    assert.equal(fontWeightCss('semibold', 1), 'semibold');
    assert.equal(fontWeightCss('bold', 1), 'bold');
  });

  await t.test('empty element gives {}', () => {
    assert.deepEqual(textStyleCss(el(), 2), {});
  });

  await t.test('none transform and decoration emit nothing', () => {
    assert.deepEqual(textStyleCss(el({ textTransform: 'none', textDecoration: 'none' }), 2), {});
  });

  await t.test('maps each field to CSS', () => {
    const css = textStyleCss(
      el({
        letterSpacingPx: 2.5,
        lineHeight: 1.8,
        textTransform: 'uppercase',
        textDecoration: 'underline',
        textShadowColor: '#112233',
        textShadowX: 1,
        textShadowY: 3,
        textShadowBlur: 5,
      }),
      2,
    );
    assert.deepEqual(css, {
      letterSpacing: '2.5px',
      lineHeight: 1.8,
      textTransform: 'uppercase',
      textDecoration: 'underline',
      textShadow: '1px 3px 5px #112233',
    });
  });

  await t.test('preset text effect wins over custom shadow', () => {
    const css = textStyleCss(el({ textEffect: 'neon', textShadowColor: '#112233', lineHeight: 2 }), 2);
    assert.equal('textShadow' in css, false);
    assert.equal(css.lineHeight, 2);
  });

  await t.test('custom shadow defaults', () => {
    const css = textStyleCss(el({ textShadowColor: '#00000080' }), 2);
    assert.equal(
      css.textShadow,
      `${TEXT_SHADOW_DEFAULT.textShadowX}px ${TEXT_SHADOW_DEFAULT.textShadowY}px ${TEXT_SHADOW_DEFAULT.textShadowBlur}px #00000080`,
    );
    assert.equal(css.textShadow, '0px 2px 8px #00000080');
  });

  await t.test('no color means no shadow', () => {
    assert.deepEqual(textStyleCss(el({ textShadowX: 4, textShadowBlur: 4 }), 2), {});
  });

  await t.test('revision 1 gives {}', () => {
    assert.deepEqual(textStyleCss(el({ letterSpacingPx: 2, lineHeight: 2, textShadowColor: '#112233' }), 1), {});
  });
});
