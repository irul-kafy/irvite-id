import test from 'node:test';
import assert from 'node:assert';
import type { CanvasElement } from './template-studio-model';
import { fontSizeRange, hasActiveTextEffect, joinHexAlpha, splitHexAlpha, textStyleErrors } from './text-style';

const t = (over: Partial<CanvasElement> = {}): CanvasElement =>
  ({ id: 't1', kind: 'text', label: 'Judul', x: 0, y: 0, width: 100, ...over }) as CanvasElement;

test('fontSizeRange per revision', () => {
  assert.deepStrictEqual(fontSizeRange(2), { min: 8, max: 160 });
  assert.deepStrictEqual(fontSizeRange(1), { min: 10, max: 72 });
});

test('textStyleErrors accepts bounds and absent fields', () => {
  assert.deepStrictEqual(textStyleErrors(t(), 2), []);
  assert.deepStrictEqual(
    textStyleErrors(t({ letterSpacingPx: -5, lineHeight: 0.8, textShadowX: -50, textShadowY: 50, textShadowBlur: 80, fontSizePx: 8, textShadowColor: '#00000080' }), 2),
    [],
  );
  assert.deepStrictEqual(textStyleErrors(t({ letterSpacingPx: 40, lineHeight: 3, textShadowBlur: 0, fontSizePx: 160 }), 2), []);
});

test('textStyleErrors flags each out-of-range field', () => {
  assert.deepStrictEqual(textStyleErrors(t({ letterSpacingPx: 40.5 }), 2), ['Jarak huruf pada "Judul" harus -5–40 px']);
  assert.deepStrictEqual(textStyleErrors(t({ lineHeight: 3.01 }), 2), ['Tinggi baris pada "Judul" harus 0,8–3']);
  assert.strictEqual(textStyleErrors(t({ textShadowX: 51 }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ textShadowY: -51 }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ textShadowBlur: 81 }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ textShadowColor: '#000' }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ lineHeight: Number.NaN }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ fontSizePx: 161 }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ fontSizePx: 7.9 }), 2).length, 1);
  assert.strictEqual(textStyleErrors(t({ fontSizePx: 100 }), 1).length, 1);
  assert.deepStrictEqual(textStyleErrors(t({ fontSizePx: 72 }), 1), []);
});

test('textStyleErrors flags text style fields on a button', () => {
  assert.strictEqual(textStyleErrors(t({ kind: 'button', letterSpacingPx: 1 }), 2).length, 1);
  assert.deepStrictEqual(textStyleErrors(t({ kind: 'button' }), 2), []);
});

test('splitHexAlpha / joinHexAlpha', () => {
  assert.deepStrictEqual(splitHexAlpha('#11223380'), { rgb: '#112233', alphaPct: 50 });
  assert.deepStrictEqual(splitHexAlpha('#112233'), { rgb: '#112233', alphaPct: 100 });
  assert.strictEqual(joinHexAlpha('#112233', 100), '#112233');
  assert.strictEqual(joinHexAlpha('#112233', 35), '#11223359');
});

test('textStyleErrors on revision 1 rejects the new text fields', () => {
  assert.deepStrictEqual(textStyleErrors(t({ fontSizePx: 40 }), 1), []);
  const errs = textStyleErrors(t({ letterSpacingPx: 2 }), 1);
  assert.strictEqual(errs.length, 1);
  assert.match(errs[0], /revisi 2/);
  assert.deepStrictEqual(textStyleErrors(t({ letterSpacingPx: 2 }), 2), []);
});

test('hasActiveTextEffect is true only for a preset other than none', () => {
  assert.strictEqual(hasActiveTextEffect(t()), false);
  assert.strictEqual(hasActiveTextEffect(t({ textEffect: 'none' })), false);
  assert.strictEqual(hasActiveTextEffect(t({ textEffect: 'neon' })), true);
});
