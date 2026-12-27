import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUSIC_LIMITS,
  NAV_ICONS,
  NAV_LIMITS,
  canAddKind,
  isFixedLayerElement,
  musicWarnings,
  navTargets,
  navWarnings,
  seedNavItems,
  setAutoplayOnOpen,
  targetBlockFor,
} from './nav-music';
import { addElementToBlock, removeBlock, type StudioBlock } from './studio-blocks';
import { createPresetConfig, getPresetIds } from './template-studio-model';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

const el = (id: string, over: Partial<CanvasElement> = {}): CanvasElement => ({
  id,
  kind: 'text',
  label: id,
  scope: 'page',
  positionMode: 'free',
  x: 10,
  y: 20,
  width: 200,
  zIndex: 1,
  opacity: 1,
  ...over,
});
const toggle = (id: string, over: Partial<CanvasElement> = {}) =>
  el(id, { kind: 'musicToggle', label: 'Musik', width: 48, musicDock: 'inline', musicShape: 'circle', ...over });
const nav = (id: string, over: Partial<CanvasElement> = {}) =>
  el(id, { kind: 'navMenu', label: 'Menu', width: 390, x: 0, y: 0, navItems: [], ...over });

const block = (id: string, kind: StudioBlock['kind'], over: Partial<StudioBlock> = {}): StudioBlock => ({
  id,
  kind,
  label: id,
  height: kind === 'cover' ? { mode: 'screen' } : { mode: 'auto' },
  elements: [],
  ...over,
});

function config(blocks: StudioBlock[], over: Partial<TemplateConfigV1> = {}): TemplateConfigV1 {
  const cfg = createPresetConfig(getPresetIds()[0]) as TemplateConfigV1;
  return { ...cfg, layoutMode: 'blocks', renderRevision: 2, blocks, ...over };
}
const standard = (): TemplateConfigV1 =>
  config([block('cover', 'cover'), block('a', 'greeting'), block('b', 'eventDetails'), block('pop', 'popup')]);

test('limits and icon list match the contract', () => {
  assert.deepEqual(NAV_LIMITS, { maxItems: 8, maxLabel: 24, fontMin: 10, fontMax: 18 });
  assert.deepEqual(MUSIC_LIMITS, { maxToggles: 3, sizeMin: 24, sizeMax: 96 });
  assert.deepEqual([...NAV_ICONS], ['home', 'heart', 'calendar', 'pin', 'photo', 'message', 'gift', 'music', 'users', 'info']);
});

test('isFixedLayerElement: nav always, toggle only when docked', () => {
  assert.equal(isFixedLayerElement(nav('n')), true);
  assert.equal(isFixedLayerElement(toggle('t')), false);
  assert.equal(isFixedLayerElement(toggle('t', { musicDock: undefined })), false);
  assert.equal(isFixedLayerElement(toggle('t', { musicDock: 'topLeft' })), true);
  assert.equal(isFixedLayerElement(toggle('t', { musicDock: 'bottomRight' })), true);
  assert.equal(isFixedLayerElement(el('x')), false);
});

test('canAddKind: second nav, fourth toggle and revision 1 are refused', () => {
  const cfg = standard();
  assert.equal(canAddKind(cfg, 'navMenu'), true);
  assert.equal(canAddKind(cfg, 'musicToggle'), true);
  assert.equal(canAddKind(cfg, 'text'), true);
  const withNav = addElementToBlock(cfg, 'a', nav('n1'));
  assert.equal(canAddKind(withNav, 'navMenu'), false);
  assert.equal(canAddKind(withNav, 'musicToggle'), true);
  let three = cfg;
  for (const id of ['t1', 't2', 't3']) three = addElementToBlock(three, 'a', toggle(id));
  assert.equal(canAddKind(three, 'musicToggle'), false);
  const rev1 = { ...cfg, renderRevision: 1 as const };
  assert.equal(canAddKind(rev1, 'navMenu'), false);
  assert.equal(canAddKind(rev1, 'musicToggle'), false);
  assert.equal(canAddKind({ ...cfg, renderRevision: undefined }, 'navMenu'), false);
  assert.equal(canAddKind({ ...cfg, layoutMode: 'legacy' }, 'musicToggle'), false);
  assert.equal(canAddKind(rev1, 'text'), true);
});

test('targetBlockFor: popup selected falls back to the first flow block for both kinds', () => {
  const cfg = standard();
  assert.equal(targetBlockFor(cfg, 'navMenu', 'pop'), 'a');
  assert.equal(targetBlockFor(cfg, 'musicToggle', 'pop'), 'a');
});

test('targetBlockFor: cover selected: nav goes to a flow block, toggle stays on the cover', () => {
  const cfg = standard();
  assert.equal(targetBlockFor(cfg, 'navMenu', 'cover'), 'a');
  assert.equal(targetBlockFor(cfg, 'musicToggle', 'cover'), 'cover');
});

test('targetBlockFor: a selected flow block is kept; nothing or an unknown id falls back', () => {
  const cfg = standard();
  assert.equal(targetBlockFor(cfg, 'navMenu', 'b'), 'b');
  assert.equal(targetBlockFor(cfg, 'musicToggle', 'b'), 'b');
  assert.equal(targetBlockFor(cfg, 'navMenu', null), 'a');
  assert.equal(targetBlockFor(cfg, 'navMenu', 'nope'), 'a');
});

test('targetBlockFor: no flow block gives null for nav and the cover for a toggle', () => {
  const cfg = config([block('cover', 'cover'), block('pop', 'popup')]);
  assert.equal(targetBlockFor(cfg, 'navMenu', null), null);
  assert.equal(targetBlockFor(cfg, 'navMenu', 'pop'), null);
  assert.equal(targetBlockFor(cfg, 'musicToggle', null), 'cover');
  assert.equal(targetBlockFor(cfg, 'musicToggle', 'pop'), 'cover');
});

test('navTargets: visible flow blocks in order, no cover, popup or hidden', () => {
  const cfg = config([
    block('cover', 'cover'),
    block('a', 'greeting'),
    block('h', 'custom', { hidden: true }),
    block('b', 'eventDetails'),
    block('pop', 'popup'),
  ]);
  assert.deepEqual(navTargets(cfg).map((b) => b.id), ['a', 'b']);
  assert.deepEqual(navTargets({ ...cfg, blocks: undefined }), []);
});

test('seedNavItems: first 5 targets, skips cover, popup and hidden, labels cut to 24 chars', () => {
  const blocks = [
    block('cover', 'cover'),
    block('hid', 'custom', { hidden: true }),
    ...['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'].map((id) => block(id, 'custom', { label: `Bagian ${id}` })),
    block('pop', 'popup'),
  ];
  const items = seedNavItems(config(blocks));
  assert.deepEqual(items.map((i) => i.blockId), ['b1', 'b2', 'b3', 'b4', 'b5']);
  assert.equal(items[0]!.label, 'Bagian b1');
  assert.equal('icon' in items[0]!, false);
  const long = seedNavItems(config([block('cover', 'cover'), block('x', 'custom', { label: 'x'.repeat(40) })]));
  assert.equal(long[0]!.label, 'x'.repeat(24));
  assert.deepEqual(seedNavItems(config([block('cover', 'cover')])), []);
});

test('seedNavItems: a blank block label falls back to the kind name', () => {
  const items = seedNavItems(config([block('cover', 'cover'), block('g', 'greeting', { label: '   ' })]));
  assert.equal(items[0]!.label, 'Salam');
});

test('setAutoplayOnOpen: on adds music.autoplayOnOpen, off removes the key, round trip is identical', () => {
  const cfg = standard();
  const on = setAutoplayOnOpen(cfg, true);
  assert.deepEqual(on.music, { autoplayOnOpen: true });
  assert.equal(cfg.music, undefined);
  const off = setAutoplayOnOpen(on, false);
  assert.equal('music' in off, false);
  assert.deepEqual(off, cfg);
  assert.deepEqual(setAutoplayOnOpen(cfg, false), cfg);
});

test('musicWarnings: toggle and action without a song, exact text', () => {
  const cfg = standard();
  assert.deepEqual(musicWarnings(cfg, false), []);
  const withToggle = addElementToBlock(cfg, 'a', toggle('t1'));
  assert.deepEqual(musicWarnings(withToggle, false), ['Tombol musik tidak punya lagu']);
  assert.deepEqual(musicWarnings(withToggle, true), []);
  const withAction = addElementToBlock(cfg, 'a', el('btn', { kind: 'button', interaction: { action: 'music', musicMode: 'toggle' } }));
  assert.deepEqual(musicWarnings(withAction, false), ['Aksi musik tidak punya lagu']);
  assert.deepEqual(musicWarnings(withAction, true), []);
  const both = addElementToBlock(withToggle, 'a', el('btn', { kind: 'button', interaction: { action: 'music', musicMode: 'play' } }));
  assert.deepEqual(musicWarnings(both, false), ['Tombol musik tidak punya lagu', 'Aksi musik tidak punya lagu']);
});

test('navWarnings: empty menu, once for bad targets, none for a good menu', () => {
  const cfg = standard();
  assert.deepEqual(navWarnings(cfg), []);
  const empty = addElementToBlock(cfg, 'a', nav('n1', { navItems: [] }));
  assert.deepEqual(navWarnings(empty), ['Menu kosong']);
  const absent = addElementToBlock(cfg, 'a', nav('n1', { navItems: undefined }));
  assert.deepEqual(navWarnings(absent), ['Menu kosong']);
  const good = addElementToBlock(cfg, 'a', nav('n1', { navItems: [{ blockId: 'a', label: 'A' }, { blockId: 'b', label: 'B' }] }));
  assert.deepEqual(navWarnings(good), []);
});

test('navWarnings: missing, popup, cover and hidden targets warn once, not per item', () => {
  const bad = [
    { blockId: 'gone', label: 'Hilang' },
    { blockId: 'pop', label: 'Popup' },
    { blockId: 'cover', label: 'Sampul' },
  ];
  const cfg = addElementToBlock(standard(), 'a', nav('n1', { navItems: [{ blockId: 'a', label: 'A' }, ...bad] }));
  assert.deepEqual(navWarnings(cfg), ['Item menu menunjuk bagian yang tidak ada']);
  const hiddenTarget = config([block('cover', 'cover'), block('a', 'greeting', { elements: [nav('n1', { navItems: [{ blockId: 'h', label: 'H' }] })] }), block('h', 'custom', { hidden: true })]);
  assert.deepEqual(navWarnings(hiddenTarget), ['Item menu menunjuk bagian yang tidak ada']);
});

test('removing a block used by a nav item keeps the item and raises the warning', () => {
  const items = [{ blockId: 'a', label: 'A' }, { blockId: 'b', label: 'B' }];
  const cfg = addElementToBlock(standard(), 'a', nav('n1', { navItems: items }));
  assert.deepEqual(navWarnings(cfg), []);
  const after = removeBlock(cfg, 'b');
  const kept = after.blocks!.flatMap((b) => b.elements).find((e) => e.id === 'n1')!;
  assert.deepEqual(kept.navItems, items);
  assert.deepEqual(navWarnings(after), ['Item menu menunjuk bagian yang tidak ada']);
});
