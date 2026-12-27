import test from 'node:test';
import assert from 'node:assert';
import {
  BASIC_PRESET_KINDS,
  DATA_PRESET_KINDS,
  ELEMENT_PRESET_KINDS,
  PRESET_WIDGET_KEY,
  Z_INDEX_MAX,
  Z_INDEX_MIN,
  bumpZIndex,
  colorFieldOf,
  colorFieldOfElement,
  createElementPreset,
  createLibraryOrnamentElement,
  toColorInputValue,
} from './element-presets';
import { BLOCK_LIMITS, createBlock, fixedHeightSeedPx, validateBlocks } from './studio-blocks';
import type { CanvasElement, TemplateConfigV1, ThemeColors } from './template-studio-model';

const THEME: ThemeColors = {
  primaryColor: '#19382C',
  secondaryColor: '#C5A365',
  backgroundColor: '#FAF7F0',
  textColor: '#1C2420',
};

function configWith(element: CanvasElement): TemplateConfigV1 {
  const custom = { ...createBlock('custom'), elements: [element] };
  return {
    version: 1,
    theme: THEME,
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
    sections: [],
    layoutMode: 'blocks',
    blocks: [createBlock('cover'), createBlock('eventDetails'), custom],
  };
}

const KINDS = ['text', 'photoFrame', 'button', 'divider', 'ornament', 'widget', 'shape', 'gradientOverlay', 'video'];

test('every preset kind returns a valid element', () => {
  assert.strictEqual(ELEMENT_PRESET_KINDS.length, 21);
  for (const kind of ELEMENT_PRESET_KINDS) {
    const el = createElementPreset(kind, THEME);
    assert.deepStrictEqual(validateBlocks(configWith(el)), [], kind);
    assert.ok(KINDS.includes(el.kind), `${kind} kind`);
    assert.ok(el.id.startsWith('el_'), `${kind} id`);
    assert.ok(el.label.length > 0, `${kind} label`);
    for (const n of [el.x, el.y, el.width, el.zIndex, el.opacity]) assert.ok(Number.isFinite(n), `${kind} numbers`);
    assert.ok(el.width > 0 && el.width <= BLOCK_LIMITS.refWidth, `${kind} width`);
    assert.ok(el.zIndex >= Z_INDEX_MIN && el.zIndex <= Z_INDEX_MAX, `${kind} zIndex`);
  }
});

test('preset ids are unique per call', () => {
  assert.notStrictEqual(createElementPreset('text', THEME).id, createElementPreset('text', THEME).id);
});

test('free presets are centered in the 390 frame, top anchored at y 120 by default', () => {
  for (const kind of ELEMENT_PRESET_KINDS) {
    const el = createElementPreset(kind, THEME);
    if (el.positionMode !== 'free') continue;
    assert.strictEqual(el.x, (BLOCK_LIMITS.refWidth - el.width) / 2, kind);
    assert.strictEqual(el.y, 120, kind);
    assert.strictEqual(el.anchorY, 'top', kind);
  }
});

test('date preset is text bound to eventDate', () => {
  const el = createElementPreset('date', THEME);
  assert.strictEqual(el.kind, 'text');
  assert.strictEqual(el.bindingKey, 'eventDate');
  assert.strictEqual(el.positionMode, 'free');
});

test('widget presets are flow widgets with their key', () => {
  const expected = { countdown: 'countdown', map: 'map', guestQr: 'guestQr', rsvp: 'rsvp', gallery: 'gallery', story: 'story', schedule: 'schedule', gift: 'gift', wishes: 'wishes' } as const;
  for (const [kind, key] of Object.entries(expected)) {
    const el = createElementPreset(kind as keyof typeof expected, THEME);
    assert.strictEqual(el.kind, 'widget', kind);
    assert.strictEqual(el.widgetKey, key, kind);
    assert.strictEqual(el.positionMode, 'flow', kind);
    assert.strictEqual(PRESET_WIDGET_KEY[kind as keyof typeof expected], key);
  }
  assert.strictEqual(PRESET_WIDGET_KEY.text, undefined);
});

test('title uses heading font 32 px, text body 16 px, colors from theme', () => {
  const title = createElementPreset('title', THEME);
  assert.deepStrictEqual([title.kind, title.fontFamily, title.fontSizePx, title.color], ['text', 'heading', 32, THEME.primaryColor]);
  const text = createElementPreset('text', THEME);
  assert.deepStrictEqual([text.kind, text.fontFamily, text.fontSizePx, text.color], ['text', 'body', 16, THEME.textColor]);
  assert.strictEqual(createElementPreset('shape', THEME).fillColor, THEME.secondaryColor);
  assert.strictEqual(createElementPreset('button', THEME).bgColor, THEME.primaryColor);
});

test('drop position decides the anchor', () => {
  const bottom = createElementPreset('text', THEME, { yPx: 800, blockHeightPx: 844 });
  assert.strictEqual(bottom.anchorY, 'bottom');
  const center = createElementPreset('text', THEME, { yPx: 420, blockHeightPx: 844 });
  assert.strictEqual(center.anchorY, 'center');
  const top = createElementPreset('text', THEME, { yPx: 40, blockHeightPx: 844 });
  assert.strictEqual(top.anchorY, 'top');
  assert.ok(top.y >= 0);
});

test('drop position centers the element on the drop point, never above the block', () => {
  const el = createElementPreset('shape', THEME, { yPx: 400, blockHeightPx: 844 });
  assert.strictEqual(el.y, 400 - (el.heightPx ?? 0) / 2);
  const nearTop = createElementPreset('shape', THEME, { yPx: 5, blockHeightPx: 844 });
  assert.strictEqual(nearTop.y, 0);
});

test('non-finite drop values fall back to the default position', () => {
  const el = createElementPreset('text', THEME, { yPx: Number.NaN, blockHeightPx: 844 });
  assert.deepStrictEqual([el.y, el.anchorY], [120, 'top']);
});

test('bumpZIndex clamps to 1..30', () => {
  assert.strictEqual(bumpZIndex(5, 1), 6);
  assert.strictEqual(bumpZIndex(30, 1), 30);
  assert.strictEqual(bumpZIndex(1, -1), 1);
  assert.strictEqual(bumpZIndex(99, -1), 29);
  assert.strictEqual(bumpZIndex(Number.NaN, 1), Z_INDEX_MIN + 1);
});

test('colorFieldOf maps kinds to the field the toolbar color edits', () => {
  assert.strictEqual(colorFieldOf('text'), 'color');
  assert.strictEqual(colorFieldOf('shape'), 'fillColor');
  assert.strictEqual(colorFieldOf('divider'), 'color');
  assert.strictEqual(colorFieldOf('widget'), null);
  assert.strictEqual(colorFieldOf('ornament'), null);
});

test('toColorInputValue normalizes to #rrggbb', () => {
  assert.strictEqual(toColorInputValue('#ABC', '#000000'), '#aabbcc');
  assert.strictEqual(toColorInputValue('#19382C', '#000000'), '#19382c');
  assert.strictEqual(toColorInputValue(undefined, '#C5A365'), '#c5a365');
  assert.strictEqual(toColorInputValue('red', 'bad'), '#000000');
});

test('new presets carry explicit off motion; photo has no frame shape and covers', () => {
  for (const kind of ELEMENT_PRESET_KINDS) {
    const el = createElementPreset(kind, THEME);
    assert.strictEqual(el.enterTrigger, 'off', `${kind} enterTrigger`);
    assert.strictEqual(el.animation, 'none', `${kind} animation`);
  }
  const photo = createElementPreset('photo', THEME);
  assert.strictEqual(photo.frameShape, 'none');
  assert.strictEqual(photo.fit, 'cover');
  assert.strictEqual(photo.heightPx, 300);
  assert.strictEqual(createElementPreset('frame', THEME).frameShape, 'arch');
});

test('createElementPreset centres on the drop point using an overridden box size', () => {
  const tall = createElementPreset('photo', THEME, { yPx: 1500, blockHeightPx: 3000 }, { width: 240, heightPx: 1920 });
  assert.equal(tall.heightPx, 1920);
  assert.equal(tall.y, 1500 - 960);
  const wide = createElementPreset('photo', THEME, { yPx: 500, blockHeightPx: 3000 }, { width: 240, heightPx: 30 });
  assert.equal(wide.y, 485);
  // near the top the box is clamped at 0, never negative
  assert.equal(createElementPreset('photo', THEME, { yPx: 100, blockHeightPx: 3000 }, { width: 240, heightPx: 1920 }).y, 0);
});

test('gallery preset starts with the grid2 layout; other widgets have none', () => {
  assert.strictEqual(createElementPreset('gallery', THEME).galleryLayout, 'grid2');
  assert.strictEqual(createElementPreset('map', THEME).galleryLayout, undefined);
});

test('video preset: free autoplay cover video of the first video asset, 16:9 by default', () => {
  const el = createElementPreset('video', THEME);
  assert.deepStrictEqual(
    [el.kind, el.label, el.videoAssetOrder, el.videoMode, el.videoFit, el.width, el.heightPx, el.positionMode],
    ['video', 'Video', 0, 'autoplay', 'cover', 240, 135, 'free'],
  );
  assert.ok(BASIC_PRESET_KINDS.includes('video'));
});

test('createLibraryOrnamentElement: free ornament from the library, centred, follows the theme colour, on top', () => {
  const block = {
    ...createBlock('custom'),
    height: { mode: 'fixed' as const, px: 600 },
    elements: [
      { id: 'a', kind: 'text' as const, label: 'a', scope: 'page' as const, x: 0, y: 0, width: 100, zIndex: 4, opacity: 1 },
      { id: 'b', kind: 'shape' as const, label: 'b', scope: 'page' as const, x: 0, y: 0, width: 100, zIndex: 12, opacity: 1 },
    ],
  };
  const el = createLibraryOrnamentElement('garis-gelombang', block);
  assert.strictEqual(el.kind, 'ornament');
  assert.strictEqual(el.libraryKey, 'garis-gelombang');
  assert.strictEqual(el.assetOrder, undefined, 'library ornaments use no template asset');
  assert.strictEqual(el.positionMode, 'free');
  assert.strictEqual(el.width, 120);
  assert.strictEqual(el.heightPx, 15); // 240 x 30 manifest ratio
  assert.strictEqual(el.x, (BLOCK_LIMITS.refWidth - 120) / 2);
  assert.strictEqual(el.y, Math.round((600 - 15) / 2));
  assert.strictEqual(el.color, undefined, 'no pinned colour: it follows the theme secondary colour');
  assert.ok(!('color' in el), 'color key left out so a palette change recolours it');
  assert.strictEqual(el.zIndex, 13);
  assert.strictEqual(el.label, 'Garis Gelombang');
  assert.strictEqual(el.scope, 'page');
  assert.strictEqual(el.opacity, 1);
  assert.match(el.id, /^el_/);
  assert.deepStrictEqual(validateBlocks(configWith(el)), []);
});

test('createLibraryOrnamentElement: tall artwork, empty auto block, zIndex capped at 30, unknown key throws', () => {
  const empty = createBlock('custom');
  const tall = createLibraryOrnamentElement('daun-pakis', empty);
  assert.strictEqual(tall.heightPx, Math.round((120 * 150) / 76));
  assert.strictEqual(tall.zIndex, 1);
  assert.strictEqual(tall.y, Math.max(0, Math.round((fixedHeightSeedPx(empty) - tall.heightPx!) / 2)));
  const top = { ...empty, elements: [{ ...tall, id: 'x', zIndex: Z_INDEX_MAX }] };
  assert.strictEqual(createLibraryOrnamentElement('ikon-hati', top).zIndex, Z_INDEX_MAX);
  assert.throws(() => createLibraryOrnamentElement('garis-swash', empty));
});

test('colorFieldOfElement: library ornaments are recoloured through color, asset ornaments have no colour', () => {
  assert.strictEqual(colorFieldOfElement({ kind: 'ornament', libraryKey: 'ikon-hati' }), 'color');
  assert.strictEqual(colorFieldOfElement({ kind: 'ornament' }), null);
  assert.strictEqual(colorFieldOfElement({ kind: 'shape' }), 'fillColor');
  assert.strictEqual(colorFieldOfElement({ kind: 'text' }), 'color');
});

test('eventDetails preset creates a flow widget', () => {
  const el = createElementPreset('eventDetails', THEME);
  assert.deepStrictEqual(
    [el.kind, el.widgetKey, el.positionMode, el.width, el.label],
    ['widget', 'eventDetails', 'flow', 390, 'Detail acara'],
  );
  assert.strictEqual(DATA_PRESET_KINDS[0], 'eventDetails');
  assert.strictEqual(PRESET_WIDGET_KEY.eventDetails, 'eventDetails');
});

test('D3 presets: music button and menu', () => {
  const toggle = createElementPreset('musicToggle', THEME);
  assert.strictEqual(toggle.kind, 'musicToggle');
  assert.strictEqual(toggle.label, 'Musik');
  assert.strictEqual(toggle.width, 48);
  assert.strictEqual(toggle.musicDock, 'inline');
  assert.strictEqual(toggle.musicShape, 'circle');
  assert.strictEqual(toggle.musicIconColor, undefined);
  assert.strictEqual(toggle.musicBgColor, undefined);
  const nav = createElementPreset('navMenu', THEME);
  assert.strictEqual(nav.kind, 'navMenu');
  assert.strictEqual(nav.label, 'Menu');
  assert.strictEqual(nav.navDock, 'bottom');
  assert.strictEqual(nav.navLayout, 'column');
  assert.strictEqual(nav.navFontSize, 12);
  assert.deepStrictEqual(nav.navItems, []);
  assert.strictEqual(nav.navTextColor, undefined);
  assert.strictEqual(nav.navBgColor, undefined);
  assert.strictEqual(nav.enterTrigger, undefined);
  assert.strictEqual(nav.animation, undefined);
  // Not tiles yet: the studio adds them to the Dasar group in Task 5.
  assert.ok(!ELEMENT_PRESET_KINDS.includes('navMenu'));
  assert.ok(!ELEMENT_PRESET_KINDS.includes('musicToggle'));
});
