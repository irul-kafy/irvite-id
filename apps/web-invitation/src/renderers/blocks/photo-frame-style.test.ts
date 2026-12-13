import { test } from 'node:test';
import assert from 'node:assert';
import { photoFrameStyle, SHADOW_PRESETS } from './photo-frame-style';

const base = {
  frameShape: 'none' as const,
  shadow: 'none' as const,
  width: 150,
  heightPx: 200 as number | undefined,
};

test('arch radius is half the width on the top corners', () => {
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'arch', width: 150, heightPx: 200 }).box.borderRadius, '75px 75px 0 0');
});

test('circle, rounded, none/square', () => {
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'circle' }).box.borderRadius, '50%');
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'rounded', cornerRadiusPx: 24 }).box.borderRadius, '24px');
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'rounded' }).box.borderRadius, '16px');
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'square' }).box.borderRadius, undefined);
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'none' }).box.borderRadius, undefined);
});

test('no border, shadow or background unless set', () => {
  const s = photoFrameStyle(base).box;
  assert.strictEqual(s.border, undefined);
  assert.strictEqual(s.boxShadow, undefined);
  assert.strictEqual(s.background, undefined);
});

test('border, soft shadow, contain', () => {
  const s = photoFrameStyle({ ...base, borderWidthPx: 3, borderColor: '#C9A84C40', shadow: 'soft', fit: 'contain' });
  assert.strictEqual(s.box.border, '3px solid #C9A84C40');
  assert.strictEqual(s.box.boxShadow, SHADOW_PRESETS.soft);
  assert.strictEqual(s.img.objectFit, 'contain');
});

test('defaults: cover fit, bgColor passthrough, box basics', () => {
  const s = photoFrameStyle({ ...base, bgColor: '#11223344' });
  assert.strictEqual(s.img.objectFit, 'cover');
  assert.strictEqual(s.box.background, '#11223344');
  assert.strictEqual(s.box.width, '100%');
  assert.strictEqual(s.box.overflow, 'hidden');
  assert.strictEqual(s.box.boxSizing, 'border-box');
});

test('height falls back to width', () => {
  assert.strictEqual(photoFrameStyle({ ...base, width: 240, heightPx: undefined }).box.height, '240px');
});

test('normalizer leaves focal undefined and PhotoFrame emits object-position 50% 50%', () => {
  assert.strictEqual(photoFrameStyle(base).img.objectPosition, '50% 50%');
  assert.strictEqual(photoFrameStyle({ ...base, focalX: 20, focalY: 80 }).img.objectPosition, '20% 80%');
});
