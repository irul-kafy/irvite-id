import test from 'node:test';
import assert from 'node:assert';
import type { CanvasElement } from './template-studio-model';
import { clampElementPatch, ELEMENT_KIND_ICON_PATHS } from './element-geometry';

const el = { id: 'a', kind: 'photoFrame', label: 'Foto', scope: 'page', x: 500, y: 40, width: 200, heightPx: 100, zIndex: 1, opacity: 1 } as CanvasElement;

test('huge width clamps to 600 and keeps 24 px visible', () => {
  // x 500 + new width 600: x range is [24-600, 366] -> 366
  assert.deepStrictEqual(clampElementPatch(el, { width: 162320 }, 844), { width: 600, x: 366 });
});

test('x far off-frame keeps 24 px visible', () => {
  assert.deepStrictEqual(clampElementPatch(el, { x: -5000 }, 844), { x: 24 - 200 });
  assert.deepStrictEqual(clampElementPatch(el, { x: 9000 }, 844), { x: 366 });
});

test('y keeps 24 px inside the block', () => {
  assert.deepStrictEqual(clampElementPatch(el, { y: 99999 }, 844), { y: 820 });
  assert.deepStrictEqual(clampElementPatch(el, { y: -999 }, 844), { y: 24 - 100 });
});

test('heightPx clamps to 8..2400', () => {
  assert.strictEqual(clampElementPatch(el, { heightPx: -3 }, 844).heightPx, 8);
  assert.strictEqual(clampElementPatch(el, { heightPx: 99999 }, 844).heightPx, 2400);
});

test('width has a floor of 8', () => {
  assert.strictEqual(clampElementPatch(el, { width: 1 }, 844).width, 8);
});

test('unrelated patches pass through', () => {
  assert.deepStrictEqual(clampElementPatch(el, { opacity: 0.5 }, 844), { opacity: 0.5 });
});

test('every element kind has an icon path', () => {
  const kinds = ['text', 'photoFrame', 'button', 'divider', 'ornament', 'widget', 'shape', 'gradientOverlay'] as const;
  for (const k of kinds) assert.ok(ELEMENT_KIND_ICON_PATHS[k].length > 0, k);
  assert.strictEqual(ELEMENT_KIND_ICON_PATHS.text, 'M5 6V4h14v2M12 4v16M9 20h6');
});

test('out-of-range legacy x does not jump on a y-only or height edit', () => {
  const legacy = { ...el, x: 900 } as CanvasElement;
  assert.deepStrictEqual(clampElementPatch(legacy, { y: 50 }, 844), { y: 50 });
  assert.deepStrictEqual(clampElementPatch(legacy, { heightPx: 80 }, 844), { heightPx: 80, y: 40 });
  assert.deepStrictEqual(clampElementPatch(legacy, { width: 100 }, 844), { width: 100, x: 366 });
});

test('x/y never go below the API minimum of -200', () => {
  const big = { ...el, width: 400, heightPx: 500 } as CanvasElement;
  assert.deepStrictEqual(clampElementPatch(big, { x: -5000, y: -5000 }, 844), { x: -200, y: -200 });
  assert.deepStrictEqual(clampElementPatch(el, { x: -5000, y: -5000 }, 844), { x: -176, y: -76 });
});

test('auto-height blocks have no block-derived y cap, only 2600', () => {
  assert.deepStrictEqual(clampElementPatch(el, { y: 900 }, null), { y: 900 });
  assert.deepStrictEqual(clampElementPatch(el, { y: 99999 }, null), { y: 2600 });
  assert.deepStrictEqual(clampElementPatch(el, { y: 99999 }, 5000), { y: 2600 });
});

test('box-kind heightPx floor is 8', () => {
  assert.strictEqual(clampElementPatch(el, { heightPx: 0 }, 844).heightPx, 8);
});

test('D3 musicToggle width clamps to 24..96, other kinds keep 8..600', () => {
  const toggle = { id: 't', kind: 'musicToggle', label: 'Musik', scope: 'page', x: 100, y: 40, width: 48, zIndex: 1, opacity: 1 } as CanvasElement;
  assert.strictEqual(clampElementPatch(toggle, { width: 10 }, 844).width, 24);
  assert.strictEqual(clampElementPatch(toggle, { width: 200 }, 844).width, 96);
  assert.strictEqual(clampElementPatch(toggle, { width: 60 }, 844).width, 60);
  assert.strictEqual(clampElementPatch(el, { width: 10 }, 844).width, 10);
  assert.ok(ELEMENT_KIND_ICON_PATHS.musicToggle.length > 0 && ELEMENT_KIND_ICON_PATHS.navMenu.length > 0);
});
