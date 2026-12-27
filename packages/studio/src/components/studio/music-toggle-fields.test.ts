import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createBlock, type StudioBlock } from '../../utils/studio-blocks';
import { preparePaste } from '../../utils/studio-clipboard';
import type { CanvasElement, TemplateConfigV1, ThemeColors } from '../../utils/template-studio-model';
import { MusicToggleFields, duplicateLimitMessage, planStudioPaste } from './music-toggle-fields';
import { ElementTabBody } from '../studio-element-inspector';
import { SelectionToolbar } from './selection-toolbar';
import { ChipRow, ColorBox, Seg, Slider, Toggle } from './inspector-controls';

const THEME: ThemeColors = {
  primaryColor: '#19382C',
  secondaryColor: '#C5A365',
  backgroundColor: '#FAF7F0',
  textColor: '#1C2420',
};

const blk = (id: string, kind: StudioBlock['kind'], extra: Partial<StudioBlock> = {}): StudioBlock => ({
  ...createBlock(kind),
  id,
  ...extra,
});

const toggleEl = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'mt_1',
  kind: 'musicToggle',
  label: 'Musik',
  scope: 'page',
  positionMode: 'free',
  x: 20,
  y: 20,
  width: 48,
  zIndex: 10,
  opacity: 1,
  musicDock: 'inline',
  musicShape: 'circle',
  ...extra,
});

const navEl = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'nav_1',
  kind: 'navMenu',
  label: 'Menu',
  scope: 'page',
  positionMode: 'free',
  x: 0,
  y: 0,
  width: 390,
  zIndex: 10,
  opacity: 1,
  navDock: 'bottom',
  navLayout: 'column',
  navFontSize: 12,
  navItems: [],
  ...extra,
});

const cfg = (blocks: StudioBlock[], renderRevision: 1 | 2 = 2): TemplateConfigV1 => ({
  version: 1,
  theme: THEME,
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
  sections: [{ id: 'eventDetails', enabled: true, order: 1, variant: 'default' }],
  layoutMode: 'blocks',
  renderRevision,
  blocks,
});

function findByType(node: unknown, type: unknown, out: Array<React.ReactElement<Record<string, unknown>>> = []) {
  if (Array.isArray(node)) node.forEach((n) => findByType(n, type, out));
  else if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (el.type === type) out.push(el);
    findByType(el.props.children, type, out);
  }
  return out;
}

// ── MusicToggleFields ──

test('MusicToggleFields Gaya renders dock, shape, two colours, and size slider 24..96', () => {
  const calls: Array<Partial<CanvasElement>> = [];
  const tree = MusicToggleFields({
    element: toggleEl({ musicIconColor: '#112233', musicBgColor: '#FFFFFF80' }),
    config: cfg([blk('b1', 'custom')]),
    tab: 'gaya',
    onPatch: (p) => calls.push(p),
  });
  const dock = findByType(tree, ChipRow).find((c) => c.props.label === 'Letak');
  assert.deepStrictEqual(dock?.props.options, [
    { id: 'inline', label: 'Di dalam bagian' },
    { id: 'topLeft', label: 'Kiri atas' },
    { id: 'topRight', label: 'Kanan atas' },
    { id: 'bottomLeft', label: 'Kiri bawah' },
    { id: 'bottomRight', label: 'Kanan bawah' },
  ]);
  const shape = findByType(tree, Seg).find((s) => s.props.label === 'Bentuk');
  assert.deepStrictEqual(shape?.props.options, [
    { id: 'circle', label: 'Bulat' },
    { id: 'square', label: 'Kotak' },
    { id: 'none', label: 'Tanpa latar' },
  ]);
  assert.deepStrictEqual(findByType(tree, Toggle).map((t) => t.props.label), ['Warna ikon', 'Warna latar']);
  assert.strictEqual(findByType(tree, ColorBox).length, 2);

  const size = findByType(tree, Slider).find((s) => s.props.label === 'Ukuran');
  assert.deepStrictEqual([size?.props.min, size?.props.max], [24, 96]);
  (size?.props.onChange as (v: number) => void)(64);
  assert.deepStrictEqual(calls[0], { width: 64 });

  // Alpha slider preserves rgb on musicBgColor
  const strength = findByType(tree, Slider).find((s) => s.props.label === 'Kekuatan latar');
  assert.strictEqual(strength?.props.value, 50);
  (strength?.props.onChange as (v: number) => void)(100);
  assert.deepStrictEqual(calls[1], { musicBgColor: '#FFFFFF' });
});

// ── SelectionToolbar ──

const renderToolbar = (element: CanvasElement) =>
  renderToStaticMarkup(
    React.createElement(SelectionToolbar, {
      blockId: 'b1',
      element,
      theme: THEME,
      rect: { x: 40, y: 100, width: element.width, height: 48 },
      scale: 1,
      offset: 0,
      frame: { w: 390, h: 844 },
      dispatch: () => {},
    }),
  );

test('SelectionToolbar hides align, group, z-index, and lock for fixed-layer elements, and hides Duplikat for navMenu', () => {
  const navHtml = renderToolbar(navEl());
  assert.doesNotMatch(navHtml, /aria-label="Ratakan &amp; sebar"/);
  assert.doesNotMatch(navHtml, /aria-label="Grup"/);
  assert.doesNotMatch(navHtml, /aria-label="Ke depan"/);
  assert.doesNotMatch(navHtml, /aria-label="Kunci"/);
  assert.doesNotMatch(navHtml, /aria-label="Duplikat"/);
  assert.match(navHtml, /aria-label="Hapus"/);

  const dockedHtml = renderToolbar(toggleEl({ musicDock: 'bottomRight' }));
  assert.doesNotMatch(dockedHtml, /aria-label="Ratakan &amp; sebar"/);
  assert.doesNotMatch(dockedHtml, /aria-label="Grup"/);
  assert.doesNotMatch(dockedHtml, /aria-label="Ke depan"/);
  assert.doesNotMatch(dockedHtml, /aria-label="Kunci"/);
  assert.match(dockedHtml, /aria-label="Duplikat"/);

  const inlineHtml = renderToolbar(toggleEl({ musicDock: 'inline' }));
  assert.match(inlineHtml, /aria-label="Ratakan &amp; sebar"/);
  assert.match(inlineHtml, /aria-label="Ke depan"/);
  assert.match(inlineHtml, /aria-label="Kunci"/);
  assert.match(inlineHtml, /aria-label="Duplikat"/);
});

// ── Paste routing (Task 1-2 findings) ──

test('planStudioPaste routes navMenu/musicToggle via targetBlockFor and reports skippedNavMusic accurately', () => {
  const config = cfg([blk('cov', 'cover'), blk('pop', 'popup'), blk('b1', 'custom')]);

  // Pasting navMenu while cover or popup is selected routes to b1
  const navFromCover = planStudioPaste(config, 'cov', preparePaste([navEl()], config, { offsetPx: 0, crossTemplate: false }));
  assert.strictEqual(navFromCover.placements.length, 1);
  assert.strictEqual(navFromCover.placements[0]!.blockId, 'b1');

  const navFromPopup = planStudioPaste(config, 'pop', preparePaste([navEl()], config, { offsetPx: 0, crossTemplate: false }));
  assert.strictEqual(navFromPopup.placements.length, 1);
  assert.strictEqual(navFromPopup.placements[0]!.blockId, 'b1');

  // Pasting musicToggle while popup is selected routes to b1
  const mtFromPopup = planStudioPaste(config, 'pop', preparePaste([toggleEl()], config, { offsetPx: 0, crossTemplate: false }));
  assert.strictEqual(mtFromPopup.placements.length, 1);
  assert.strictEqual(mtFromPopup.placements[0]!.blockId, 'b1');

  // No flow block for navMenu yields exact toast message
  const coverOnly = cfg([blk('cov', 'cover')]);
  const noFlow = planStudioPaste(coverOnly, 'cov', preparePaste([navEl()], coverOnly, { offsetPx: 0, crossTemplate: false }));
  assert.strictEqual(noFlow.placements.length, 0);
  assert.strictEqual(noFlow.errorMessage, 'Tambahkan satu bagian dulu sebelum memasang menu.');

  // Second navMenu skipped via skippedNavMusic reports accurate message (not widget message)
  const withNav = cfg([blk('cov', 'cover'), blk('b1', 'custom', { elements: [navEl({ id: 'existing' })] })]);
  const dupNav = planStudioPaste(withNav, 'b1', preparePaste([navEl()], withNav, { offsetPx: 0, crossTemplate: false }));
  assert.strictEqual(dupNav.placements.length, 0);
  assert.ok(dupNav.errorMessage && !dupNav.errorMessage.includes('widget sudah ada'), `got: ${dupNav.errorMessage}`);
});

// ── Fix wave 2 ──

test('music Kekuatan latar shows the 85% hint below the floor', () => {
  const config = cfg([blk('c', 'cover'), blk('b1', 'custom')]);
  const html = (musicBgColor: string) =>
    renderToStaticMarkup(MusicToggleFields({ element: toggleEl({ musicBgColor }), config, tab: 'gaya', onPatch: () => {} }) as React.ReactElement);
  assert.match(html('#FFFFFF33'), /Latar dipaksa minimal 85% supaya teks tetap terbaca/);
  assert.doesNotMatch(html('#FFFFFFD9'), /Latar dipaksa minimal 85%/);
});

test('size slider is disabled with an explanation on a locked music button', () => {
  const config = cfg([blk('c', 'cover'), blk('b1', 'custom')]);
  const size = (locked: boolean) => {
    const tree = MusicToggleFields({ element: toggleEl({ locked }), config, tab: 'gaya', onPatch: () => {} });
    return { slider: findByType(tree, Slider).find((s) => s.props.label === 'Ukuran'), html: renderToStaticMarkup(tree as React.ReactElement) };
  };
  assert.strictEqual(size(true).slider?.props.disabled, true);
  assert.match(size(true).html, /Tombol terkunci\. Buka kuncinya di panel Lapisan/);
  assert.strictEqual(size(false).slider?.props.disabled, false);
  assert.doesNotMatch(size(false).html, /Tombol terkunci/);
});

test('size slider follows "Kunci tampilan" in the top bar', () => {
  const config = cfg([blk('c', 'cover'), blk('b1', 'custom')]);
  const tree = MusicToggleFields({ element: toggleEl(), config, tab: 'gaya', onPatch: () => {}, layoutLocked: true });
  assert.strictEqual(findByType(tree, Slider).find((s) => s.props.label === 'Ukuran')?.props.disabled, true);
  assert.match(renderToStaticMarkup(tree as React.ReactElement), /Tampilan terkunci\. Buka kunci di bilah atas/);
  // Wired through the inspector body, not only the field itself.
  const body = renderToStaticMarkup(
    React.createElement(ElementTabBody, { element: toggleEl(), tab: 'gaya', onPatch: () => {}, config, layoutLocked: true }),
  );
  assert.match(body, /Tampilan terkunci\. Buka kunci di bilah atas/);
});

test('duplicateLimitMessage explains the music button limit and stays silent otherwise', () => {
  const three = cfg([
    blk('c', 'cover', { elements: [toggleEl({ id: 't1' })] }),
    blk('b1', 'custom', { elements: [toggleEl({ id: 't2' }), toggleEl({ id: 't3' })] }),
  ]);
  assert.match(duplicateLimitMessage(three, 'b1', ['t2']) ?? '', /Maksimal 3 tombol musik/);
  const two = cfg([blk('b1', 'custom', { elements: [toggleEl({ id: 't1' }), toggleEl({ id: 't2' })] })]);
  assert.strictEqual(duplicateLimitMessage(two, 'b1', ['t2']), null);
  assert.strictEqual(duplicateLimitMessage(three, 'b1', ['t2', 't3']), null);
  assert.strictEqual(duplicateLimitMessage(three, null, ['t2']), null);
  const withText = cfg([
    blk('b1', 'custom', { elements: [toggleEl({ id: 't1' }), toggleEl({ id: 't2' }), toggleEl({ id: 't3' }), { ...toggleEl({ id: 'x' }), kind: 'text' }] }),
  ]);
  assert.strictEqual(duplicateLimitMessage(withText, 'b1', ['x']), null);
});
