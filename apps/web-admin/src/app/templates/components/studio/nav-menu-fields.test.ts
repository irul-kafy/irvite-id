import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NAV_ICONS } from '../../utils/nav-music';
import { createBlock, type StudioBlock } from '../../utils/studio-blocks';
import type { CanvasElement, TemplateConfigV1, ThemeColors } from '../../utils/template-studio-model';
import { PanelAdd } from './panel-add';
import { NAV_ICON_LABELS, NAV_ICON_PATHS, NavIconSvg } from './nav-icons';
import { NavMenuFields, weakNavContrast } from './nav-menu-fields';
import { ColorBox, Seg, Slider, Toggle } from './inspector-controls';
import { FONT_FAMILY_OPTIONS } from './widget-style-fields';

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

const toggleEl = (id: string, extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id,
  kind: 'musicToggle',
  label: 'Musik',
  scope: 'page',
  positionMode: 'free',
  x: 10,
  y: 10,
  width: 48,
  zIndex: 10,
  opacity: 1,
  musicDock: 'inline',
  musicShape: 'circle',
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

function findById(node: unknown, id: string, type: string): React.ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findById(n, id, type);
      if (hit) return hit;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const el = node as React.ReactElement<Record<string, unknown>>;
  if (el.type === type && el.props.id === id) return el;
  return findById(el.props.children, id, type);
}

// ── nav-icons ──

test('nav-icons exports all 10 24x24 stroke icons with currentColor and Indonesian labels', () => {
  assert.deepStrictEqual(Object.keys(NAV_ICON_PATHS).sort(), [...NAV_ICONS].sort());
  for (const icon of NAV_ICONS) {
    assert.ok(NAV_ICON_PATHS[icon].length > 0, `${icon} has paths`);
    assert.ok(NAV_ICON_LABELS[icon].length > 0, `${icon} has label`);
    const svg = renderToStaticMarkup(React.createElement(NavIconSvg, { icon }));
    assert.match(svg, /viewBox="0 0 24 24"/);
    assert.match(svg, /stroke="currentColor"/);
    assert.match(svg, /aria-hidden="true"/);
  }
});

// ── PanelAdd tiles ──

test('PanelAdd shows Menu and Musik tiles on rev 2, enforces limits, and hides them on rev 1', () => {
  const renderAdd = (blocks: StudioBlock[], renderRevision: 1 | 2 = 2) =>
    renderToStaticMarkup(
      React.createElement(PanelAdd, {
        blocks,
        renderRevision,
        onAdd: () => {},
        onDragStateChange: () => {},
        invitationOrigin: 'http://localhost:3002',
        ornamentColor: '#C5A365',
        templateOrnaments: [],
        onAddLibraryOrnament: () => {},
        onAddTemplateOrnament: () => {},
        onUploadPhoto: () => {},
      }),
    );

  const dasar = (html: string) => html.split('Isi undangan')[0] ?? html;

  const fresh = dasar(renderAdd([blk('c', 'cover'), blk('b1', 'custom')]));
  assert.match(fresh, />Menu<\/button>/);
  assert.match(fresh, />Musik<\/button>/);

  const withNav = dasar(renderAdd([blk('c', 'cover'), blk('b1', 'custom', { elements: [navEl()] })]));
  assert.match(withNav, /disabled=""[^>]*title="Menu sudah ada di template ini"|title="Menu sudah ada di template ini"[^>]*disabled=""/);

  const with3Toggles = dasar(
    renderAdd([
      blk('c', 'cover', { elements: [toggleEl('t1')] }),
      blk('b1', 'custom', { elements: [toggleEl('t2'), toggleEl('t3')] }),
    ]),
  );
  assert.match(with3Toggles, /disabled=""[^>]*title="Maksimal 3 tombol musik"|title="Maksimal 3 tombol musik"[^>]*disabled=""/);

  const rev1 = dasar(renderAdd([blk('c', 'cover'), blk('b1', 'custom')], 1));
  assert.doesNotMatch(rev1, />Menu<\/button>/);
  assert.doesNotMatch(rev1, />Musik<\/button>/);
});

// ── NavMenuFields Isi ──

test('NavMenuFields Isi renders item rows, missing target badge, maxLength 24, and icon options', () => {
  const config = cfg([
    blk('cov', 'cover', { label: 'Sampul' }),
    blk('b1', 'custom', { label: 'Acara' }),
    blk('b2', 'rsvp', { label: 'Konfirmasi' }),
    blk('pop', 'popup', { label: 'Amplop' }),
  ]);
  const el = navEl({
    navItems: [
      { blockId: 'b1', label: 'Acara', icon: 'calendar' },
      { blockId: 'gone', label: 'Lama' },
    ],
  });
  const html = renderToStaticMarkup(
    React.createElement(NavMenuFields, { element: el, config, tab: 'isi', onPatch: () => {} }),
  );
  assert.match(html, /maxLength="24"/);
  assert.match(html, /Bagian tidak ada/);
  assert.match(html, /<option value="gone" selected="">Bagian tidak ada<\/option>/);
  assert.match(html, />Tanpa ikon<\/option>/);
  for (const icon of NAV_ICONS) assert.match(html, new RegExp(`<option value="${icon}"`));
  assert.doesNotMatch(html, /<option value="cov"/);
  assert.doesNotMatch(html, /<option value="pop"/);
  assert.match(html, /Tambah item/);
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Pindahkan item 1 ke atas"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Pindahkan item 2 ke bawah"/);
});

test('NavMenuFields Isi disables Tambah item at 8 items', () => {
  const targets = Array.from({ length: 9 }, (_, i) => blk(`b${i}`, 'custom', { label: `Bagian ${i}` }));
  const el = navEl({
    navItems: Array.from({ length: 8 }, (_, i) => ({ blockId: `b${i}`, label: `Item ${i}` })),
  });
  const html = renderToStaticMarkup(
    React.createElement(NavMenuFields, { element: el, config: cfg(targets), tab: 'isi', onPatch: () => {} }),
  );
  assert.match(html, /<button[^>]*disabled=""[^>]*>Tambah item<\/button>/);
});

test('NavMenuFields Isi handles label clearing, reorder, icon clearing, delete, and add', () => {
  const longName = 'Bagian dengan nama yang sangat panjang sekali';
  const config = cfg([
    blk('b1', 'custom', { label: longName }),
    blk('b2', 'rsvp', { label: 'RSVP' }),
  ]);
  const calls: Array<Partial<CanvasElement>> = [];
  const el = navEl({
    navItems: [
      { blockId: 'b1', label: 'Awal', icon: 'home' },
      { blockId: 'b2', label: 'RSVP' },
    ],
  });
  const tree = NavMenuFields({ element: el, config, tab: 'isi', onPatch: (p) => calls.push(p) });

  // Clearing label uses target block label truncated to 24, never ''
  const labelInput = findById(tree, 'sx-nav-label-nav_1-0', 'input');
  assert.ok(labelInput);
  (labelInput.props.onChange as (e: { target: { value: string } }) => void)({ target: { value: '   ' } });
  assert.strictEqual(calls[0]!.navItems![0]!.label, longName.slice(0, 24).trimEnd());
  assert.notStrictEqual(calls[0]!.navItems![0]!.label, '');

  // Picking Tanpa ikon drops icon
  const iconSel = findById(tree, 'sx-nav-icon-nav_1-0', 'select');
  assert.ok(iconSel);
  (iconSel.props.onChange as (e: { target: { value: string } }) => void)({ target: { value: '' } });
  assert.ok(!('icon' in calls[1]!.navItems![0]!));

  // Move item 0 down
  const downBtn = findByType(tree, 'button').find((b) => b.props['aria-label'] === 'Pindahkan item 1 ke bawah');
  assert.ok(downBtn);
  (downBtn.props.onClick as () => void)();
  assert.deepStrictEqual(calls[2]!.navItems!.map((i) => i.blockId), ['b2', 'b1']);

  // Delete item 0
  const delBtn = findByType(tree, 'button').find((b) => b.props['aria-label'] === 'Hapus item 1');
  assert.ok(delBtn);
  (delBtn.props.onClick as () => void)();
  assert.deepStrictEqual(calls[3]!.navItems!.map((i) => i.blockId), ['b2']);

  // Tambah item appends a valid target
  const addBtn = findByType(tree, 'button').find((b) => b.props.children === 'Tambah item');
  assert.ok(addBtn);
  (addBtn.props.onClick as () => void)();
  assert.strictEqual(calls[4]!.navItems!.length, 3);
  assert.strictEqual(calls[4]!.navItems![2]!.blockId, 'b1');
});

// ── NavMenuFields Gaya & weakNavContrast ──

test('weakNavContrast checks only author-set text/active colours against composited background', () => {
  assert.strictEqual(weakNavContrast(navEl(), THEME), false);
  assert.strictEqual(weakNavContrast(navEl({ navBgColor: '#000000' }), THEME), false);
  assert.strictEqual(weakNavContrast(navEl({ navBgColor: '#11223380' }), THEME), false);
  assert.strictEqual(weakNavContrast(navEl({ navTextColor: '#FFFFFF', navBgColor: '#FFFFFF' }), THEME), true);
  assert.strictEqual(weakNavContrast(navEl({ navActiveColor: '#777777', navBgColor: '#888888' }), THEME), true);
  // Translucent dark bg over light theme background composites to dark grey; white text passes, dark text fails
  assert.strictEqual(weakNavContrast(navEl({ navTextColor: '#111111', navBgColor: '#000000CC' }), THEME), true);
  assert.strictEqual(weakNavContrast(navEl({ navTextColor: '#FFFFFF', navBgColor: '#000000CC' }), THEME), false);
});

test('NavMenuFields Gaya renders dock, item layout, font, size 10..18, 3 colours, and weak contrast warning', () => {
  const config = cfg([blk('b1', 'custom')]);
  const strong = NavMenuFields({ element: navEl(), config, tab: 'gaya', onPatch: () => {} });
  const segs = findByType(strong, Seg);
  const pos = segs.find((s) => s.props.label === 'Posisi');
  const layout = segs.find((s) => s.props.label === 'Tata letak item');
  assert.deepStrictEqual(pos?.props.options, [{ id: 'top', label: 'Atas' }, { id: 'bottom', label: 'Bawah' }]);
  assert.deepStrictEqual(layout?.props.options, [{ id: 'column', label: 'Ikon di atas' }, { id: 'row', label: 'Ikon di samping' }]);

  const size = findByType(strong, Slider).find((s) => s.props.label === 'Ukuran huruf');
  assert.deepStrictEqual([size?.props.min, size?.props.max], [10, 18]);

  const toggles = findByType(strong, Toggle).map((t) => t.props.label);
  assert.deepStrictEqual(toggles, ['Warna teks', 'Warna item aktif', 'Warna latar']);

  const htmlStrong = renderToStaticMarkup(strong as React.ReactElement);
  for (const o of FONT_FAMILY_OPTIONS) assert.match(htmlStrong, new RegExp(`<option value="${o.id}">${o.label}</option>`));
  assert.doesNotMatch(htmlStrong, /Warna teks menu sulit dibaca di atas latarnya\./);

  const weakEl = navEl({ navTextColor: '#DDDDDD', navBgColor: '#FFFFFF' });
  const weakTree = NavMenuFields({ element: weakEl, config, tab: 'gaya', onPatch: () => {} });
  assert.strictEqual(findByType(weakTree, ColorBox).length, 2);
  const htmlWeak = renderToStaticMarkup(weakTree as React.ReactElement);
  assert.match(htmlWeak, /Warna teks menu sulit dibaca di atas latarnya\./);
});
