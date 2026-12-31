import test from 'node:test';
import assert from 'node:assert';
import {
  BLOCK_LIMITS,
  BLOCK_KIND_LABELS,
  newId,
  createBlock,
  addBlock,
  removeBlock,
  moveBlock,
  updateBlock,
  addElementToBlock,
  updateElementInBlock,
  removeElementFromBlock,
  duplicateElementInBlock,
  moveElementBetweenBlocks,
  anchorFromDropY,
  setElementPositionMode,
  widgetsInUse,
  findBlockOfElement,
  validateBlocks,
  nextFreeImageOrder,
  clampBackground,
  setBlockImageBackground,
  eventDetailsOptional,
  duplicateBlock,
  designHeightOfBlock,
  estimateFlowHeightPx,
} from './studio-blocks';
import { createPresetConfig, getPresetIds } from './template-studio-model';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

function el(id: string, over: Partial<CanvasElement> = {}): CanvasElement {
  return { id, kind: 'text', label: id, scope: 'page', x: 10, y: 20, width: 200, zIndex: 1, opacity: 1, ...over };
}

function base(): TemplateConfigV1 {
  const cfg = createPresetConfig(getPresetIds()[0]) as TemplateConfigV1;
  const cover = createBlock('cover');
  const details = createBlock('eventDetails');
  return { ...cfg, layoutMode: 'blocks', blocks: [cover, details] };
}

const ids = (c: TemplateConfigV1) => (c.blocks ?? []).map((b) => b.id);

test('limits and labels', () => {
  assert.strictEqual(BLOCK_LIMITS.maxBlocks, 16);
  assert.strictEqual(BLOCK_LIMITS.maxElementsPerBlock, 40);
  assert.strictEqual(BLOCK_LIMITS.maxElementsTotal, 240);
  assert.strictEqual(BLOCK_LIMITS.maxConfigBytesBlocks, 262144);
  assert.strictEqual(BLOCK_LIMITS.refWidth, 390);
  assert.strictEqual(BLOCK_LIMITS.refHeight, 844);
  assert.strictEqual(BLOCK_KIND_LABELS.cover, 'Sampul');
  assert.strictEqual(BLOCK_KIND_LABELS.eventDetails, 'Detail Acara');
});

test('newId and createBlock', () => {
  assert.match(newId('blk'), /^blk_[a-z0-9]{8}$/);
  assert.match(newId('el'), /^el_[a-z0-9]{8}$/);
  assert.strictEqual(createBlock('cover').height.mode, 'screen');
  assert.strictEqual(createBlock('greeting').height.mode, 'auto');
  assert.deepStrictEqual(createBlock('greeting').elements, []);
  assert.match(createBlock('greeting').id, /^blk_[a-z0-9]{8}$/);
});

test('addBlock inserts after id or appends, without mutating', () => {
  const cfg = base();
  const [coverId] = ids(cfg);
  const r1 = addBlock(cfg, 'greeting', coverId);
  assert.strictEqual(ids(r1.config)[1], r1.blockId);
  assert.strictEqual(ids(cfg).length, 2);
  const r2 = addBlock(cfg, 'closing');
  assert.strictEqual(ids(r2.config)[2], r2.blockId);
});

test('moveBlock keeps cover first and clamps index', () => {
  let cfg = addBlock(base(), 'greeting').config;
  cfg = addBlock(cfg, 'closing').config;
  const [coverId, , , x] = ids(cfg);
  assert.deepStrictEqual(ids(moveBlock(cfg, coverId, 3)), ids(cfg));
  assert.strictEqual(ids(moveBlock(cfg, x, 0))[1], x);
  assert.strictEqual(ids(moveBlock(cfg, x, 0))[0], coverId);
});

test('removeBlock protects cover and eventDetails', () => {
  const cfg = addBlock(base(), 'greeting').config;
  const [coverId, , detailsId] = [cfg.blocks![0].id, 0, cfg.blocks!.find((b) => b.kind === 'eventDetails')!.id];
  assert.deepStrictEqual(ids(removeBlock(cfg, coverId)), ids(cfg));
  assert.deepStrictEqual(ids(removeBlock(cfg, detailsId)), ids(cfg));
  const g = cfg.blocks!.find((b) => b.kind === 'greeting')!.id;
  assert.strictEqual(removeBlock(cfg, g).blocks!.length, 2);
});

test('updateBlock cannot hide eventDetails', () => {
  const cfg = base();
  const d = cfg.blocks!.find((b) => b.kind === 'eventDetails')!.id;
  const out = updateBlock(cfg, d, { hidden: true });
  assert.ok(!out.blocks!.find((b) => b.id === d)!.hidden);
  const out2 = updateBlock(cfg, d, { label: 'X' });
  assert.strictEqual(out2.blocks!.find((b) => b.id === d)!.label, 'X');
  const c = cfg.blocks![0].id;
  assert.strictEqual(updateBlock(cfg, c, { hidden: true }).blocks![0].hidden, true);
});

test('addElementToBlock enforces limits and widget uniqueness', () => {
  let cfg = base();
  const c = cfg.blocks![0].id;
  for (let i = 0; i < 40; i++) cfg = addElementToBlock(cfg, c, el(`e${i}`));
  assert.strictEqual(cfg.blocks![0].elements.length, 40);
  cfg = addElementToBlock(cfg, c, el('e41'));
  assert.strictEqual(cfg.blocks![0].elements.length, 40);

  let cfg2 = addBlock(base(), 'rsvp').config;
  const [, , r] = ids(cfg2);
  const w = el('w1', { kind: 'widget', widgetKey: 'rsvp' });
  cfg2 = addElementToBlock(cfg2, r, w);
  assert.strictEqual(widgetsInUse(cfg2).has('rsvp'), true);
  const d = cfg2.blocks!.find((b) => b.kind === 'eventDetails')!.id;
  const again = addElementToBlock(cfg2, d, el('w2', { kind: 'widget', widgetKey: 'rsvp' }));
  assert.strictEqual(findBlockOfElement(again, 'w2'), undefined);
});

test('addElementToBlock refuses past total of 240', () => {
  let cfg = base();
  for (let i = 0; i < 5; i++) cfg = addBlock(cfg, 'custom').config;
  // 6 blocks x 40 = 240
  const bs = cfg.blocks!.slice(0, 6);
  for (const b of bs) for (let i = 0; i < 40; i++) cfg = addElementToBlock(cfg, b.id, el(`${b.id}-${i}`));
  assert.strictEqual(cfg.blocks!.reduce((n, b) => n + b.elements.length, 0), 240);
  const extra = addBlock(cfg, 'custom');
  const out = addElementToBlock(extra.config, extra.blockId, el('more'));
  assert.strictEqual(findBlockOfElement(out, 'more'), undefined);
});

test('update, remove, duplicate element', () => {
  let cfg = base();
  const c = cfg.blocks![0].id;
  cfg = addElementToBlock(cfg, c, el('a'));
  cfg = updateElementInBlock(cfg, c, 'a', { x: 99 });
  assert.strictEqual(cfg.blocks![0].elements[0].x, 99);
  const d = duplicateElementInBlock(cfg, c, 'a');
  assert.notStrictEqual(d.elementId, 'a');
  const copy = d.config.blocks![0].elements.find((e) => e.id === d.elementId)!;
  assert.strictEqual(copy.x, 111);
  assert.strictEqual(copy.y, 32);
  assert.strictEqual(cfg.blocks![0].elements.length, 1);
  const rm = removeElementFromBlock(d.config, c, 'a');
  assert.strictEqual(rm.blocks![0].elements.length, 1);
});

test('duplicate does not duplicate widgets', () => {
  let cfg = addBlock(base(), 'rsvp').config;
  const r = cfg.blocks![2].id;
  cfg = addElementToBlock(cfg, r, el('w', { kind: 'widget', widgetKey: 'rsvp' }));
  const d = duplicateElementInBlock(cfg, r, 'w');
  assert.strictEqual(d.config.blocks![2].elements.length, 1);
});

test('moveElementBetweenBlocks', () => {
  let cfg = base();
  const [c, d] = ids(cfg);
  cfg = addElementToBlock(cfg, c, el('a'));
  const out = moveElementBetweenBlocks(cfg, c, d, 'a', 300);
  assert.strictEqual(out.blocks![0].elements.length, 0);
  assert.strictEqual(out.blocks![1].elements[0].y, 300);
  assert.strictEqual(cfg.blocks![0].elements.length, 1);
});

test('anchorFromDropY', () => {
  assert.strictEqual(anchorFromDropY(100, 844), 'top');
  assert.strictEqual(anchorFromDropY(420, 844), 'center');
  assert.strictEqual(anchorFromDropY(800, 844), 'bottom');
});

test('setElementPositionMode', () => {
  const e = el('a', { x: 5, y: 700, width: 100 });
  const free = setElementPositionMode(e, 'free', 844);
  assert.strictEqual(free.positionMode, 'free');
  assert.strictEqual(free.anchorY, 'bottom');
  assert.strictEqual(free.x, 5);
  const noX = setElementPositionMode({ ...e, x: undefined as unknown as number }, 'free', 844);
  assert.strictEqual(noX.x, 145);
  const sticky = setElementPositionMode(e, 'sticky', 844);
  assert.strictEqual(sticky.positionMode, 'sticky');
  assert.strictEqual(sticky.stickyTopPx, 16);
  assert.strictEqual(setElementPositionMode(e, 'flow', 844).positionMode, 'flow');
  assert.strictEqual(e.positionMode, undefined);
});

test('validateBlocks', () => {
  assert.deepStrictEqual(validateBlocks(base()), []);
  assert.deepStrictEqual(validateBlocks({ ...base(), layoutMode: 'legacy' }), []);

  let many = base();
  for (let i = 0; i < 15; i++) many = addBlock(many, 'custom').config;
  assert.deepStrictEqual(validateBlocks(many), ['Maksimal 16 bagian']);

  const cfg = base();
  const noCover = { ...cfg, blocks: cfg.blocks!.slice(1) };
  assert.ok(validateBlocks(noCover).includes('Bagian Sampul harus ada dan paling atas'));
  const swapped = { ...cfg, blocks: [cfg.blocks![1], cfg.blocks![0]] };
  assert.ok(validateBlocks(swapped).includes('Bagian Sampul harus ada dan paling atas'));

  const hidden = { ...cfg, blocks: [cfg.blocks![0], { ...cfg.blocks![1], hidden: true }] };
  assert.deepStrictEqual(validateBlocks(hidden), []);
  const noDetails = { ...cfg, blocks: [cfg.blocks![0]] };
  assert.deepStrictEqual(validateBlocks(noDetails), []);
  const coverCustom = { ...cfg, blocks: [cfg.blocks![0], createBlock('custom')] };
  assert.deepStrictEqual(validateBlocks(coverCustom), []);
  const customCover = { ...cfg, blocks: [createBlock('custom'), cfg.blocks![0]] };
  assert.ok(validateBlocks(customCover).includes('Bagian Sampul harus ada dan paling atas'));

  const over = { ...cfg, blocks: [{ ...cfg.blocks![0], label: 'Sampul', elements: Array.from({ length: 41 }, (_, i) => el(`o${i}`)) }, cfg.blocks![1]] };
  assert.deepStrictEqual(validateBlocks(over), ['Bagian "Sampul" melebihi 40 elemen']);

  const dup = {
    ...cfg,
    blocks: [
      { ...cfg.blocks![0], elements: [el('w1', { kind: 'widget', widgetKey: 'gift' })] },
      { ...cfg.blocks![1], elements: [el('w2', { kind: 'widget', widgetKey: 'gift' })] },
    ],
  };
  assert.deepStrictEqual(validateBlocks(dup), ['Widget Hadiah dipakai lebih dari sekali']);
  const dupMap = {
    ...cfg,
    blocks: [
      { ...cfg.blocks![0], elements: [el('m1', { kind: 'widget', widgetKey: 'map' })] },
      { ...cfg.blocks![1], elements: [el('m2', { kind: 'widget', widgetKey: 'map' })] },
    ],
  };
  assert.deepStrictEqual(validateBlocks(dupMap), ['Widget Peta Lokasi dipakai lebih dari sekali']);
  // Legacy rsvpQr is the same widget as rsvp (the renderer normalizes it).
  const dupRsvp = {
    ...cfg,
    blocks: [
      { ...cfg.blocks![0], elements: [el('r1', { kind: 'widget', widgetKey: 'rsvp' })] },
      { ...cfg.blocks![1], elements: [el('r2', { kind: 'widget', widgetKey: 'rsvpQr' })] },
    ],
  };
  assert.deepStrictEqual(validateBlocks(dupRsvp), ['Widget RSVP dipakai lebih dari sekali']);

  const fixed = { ...cfg, blocks: [{ ...cfg.blocks![0], height: { mode: 'fixed' as const, px: 50 } }, cfg.blocks![1]] };
  assert.deepStrictEqual(validateBlocks(fixed), ['Tinggi tetap harus 120–2400 px']);
  const badMin = { ...cfg, blocks: [{ ...cfg.blocks![0], height: { mode: 'auto' as const, minPx: 50 } }, cfg.blocks![1]] };
  assert.deepStrictEqual(validateBlocks(badMin), ['Tinggi minimum bagian harus 120–2400 px']);
  const fixedOk = { ...cfg, blocks: [{ ...cfg.blocks![0], height: { mode: 'fixed' as const, px: 600 } }, cfg.blocks![1]] };
  assert.deepStrictEqual(validateBlocks(fixedOk), []);
});

test('validateBlocks total element limit', () => {
  const cfg = base();
  const blocks = [cfg.blocks![0], cfg.blocks![1]];
  const filled = Array.from({ length: 7 }, (_, b) => ({
    ...createBlock('custom'),
    elements: Array.from({ length: 40 }, (_, i) => el(`t${b}-${i}`)),
  }));
  const out = validateBlocks({ ...cfg, blocks: [...blocks, ...filled] });
  assert.ok(out.includes('Maksimal 240 elemen'));
});

test('designHeightOfBlock: screen, fixed, auto', async () => {
  const { designHeightOfBlock, createBlock } = await import('./studio-blocks');
  const el = (y: number, heightPx?: number) =>
    ({ id: 'e', kind: 'text', label: 't', scope: 'page', positionMode: 'free', x: 0, y, width: 100, zIndex: 1, opacity: 1, heightPx }) as never;
  const screen = { ...createBlock('custom'), height: { mode: 'screen' as const } };
  assert.strictEqual(designHeightOfBlock(screen), 844);
  const fixed = { ...createBlock('custom'), height: { mode: 'fixed' as const, px: 500 } };
  assert.strictEqual(designHeightOfBlock(fixed), 500);
  const auto = createBlock('custom');
  assert.strictEqual(designHeightOfBlock(auto), 120);
  assert.strictEqual(designHeightOfBlock({ ...auto, elements: [el(100, 40), el(300)] }), 360);
  assert.strictEqual(designHeightOfBlock({ ...auto, elements: [el(10)] }), 120);
});

test('moveBlock ignores non-finite index', async () => {
  const { addBlock, moveBlock } = await import('./studio-blocks');
  const cfg = { version: 1, blocks: [{ id: 'c', kind: 'cover', label: 'c', height: { mode: 'screen' }, elements: [] }, { id: 'a', kind: 'custom', label: 'a', height: { mode: 'auto' }, elements: [] }] } as never;
  void addBlock;
  assert.strictEqual(moveBlock(cfg, 'a', Number.NaN), cfg);
});

test('nextFreeImageOrder returns the lowest free order, null when all 24 are used', () => {
  assert.strictEqual(nextFreeImageOrder([0, 1, 3]), 2);
  assert.strictEqual(nextFreeImageOrder([]), 0);
  assert.strictEqual(nextFreeImageOrder(Array.from({ length: 24 }, (_, i) => i)), null);
  assert.strictEqual(nextFreeImageOrder(Array.from({ length: 24 }, (_, i) => 23 - i)), null);
});

test('clampBackground clamps overlay, gradient angle and image order', () => {
  const bg = clampBackground({
    type: 'image',
    imageAssetOrder: 30.4,
    fit: 'cover',
    gradient: { from: '#000000', to: '#ffffff', angle: 400 },
    overlay: { direction: 'bottom', color: '#000000', opacity: 1.7, reach: 4 },
  });
  assert.strictEqual(bg.overlay?.opacity, 1);
  assert.strictEqual(bg.overlay?.reach, 10);
  assert.strictEqual(bg.gradient?.angle, 360);
  assert.strictEqual(bg.imageAssetOrder, 23);
  const low = clampBackground({
    type: 'gradient',
    gradient: { from: '#000000', to: '#ffffff', angle: -20 },
    overlay: { direction: 'top', color: '#000000', opacity: -1, reach: 400 },
  });
  assert.deepStrictEqual([low.gradient?.angle, low.overlay?.opacity, low.overlay?.reach], [0, 0, 100]);
  const nan = clampBackground({ type: 'none', overlay: { direction: 'even', color: '#000000', opacity: Number.NaN, reach: Number.NaN } });
  assert.deepStrictEqual([nan.overlay?.opacity, nan.overlay?.reach], [0.5, 60]);
});

test('updateBlock clamps a background patch', () => {
  const cfg = base();
  const coverId = cfg.blocks![0].id;
  const next = updateBlock(cfg, coverId, {
    background: { type: 'color', color: '#ffffff', overlay: { direction: 'bottom', color: '#000000', opacity: 5, reach: 0 } },
  });
  assert.deepStrictEqual(next.blocks![0].background?.overlay, { direction: 'bottom', color: '#000000', opacity: 1, reach: 10 });
});

test('setBlockImageBackground keeps the current overlay, fit and color', () => {
  const cfg = base();
  const coverId = cfg.blocks![0].id;
  const withBg = updateBlock(cfg, coverId, {
    background: { type: 'color', color: '#123456', fit: 'contain', overlay: { direction: 'top', color: '#000000', opacity: 0.3, reach: 40 } },
  });
  const next = setBlockImageBackground(withBg, coverId, 4);
  assert.deepStrictEqual(next.blocks![0].background, {
    type: 'image',
    color: '#123456',
    fit: 'contain',
    imageAssetOrder: 4,
    overlay: { direction: 'top', color: '#000000', opacity: 0.3, reach: 40 },
  });
  const fresh = setBlockImageBackground(cfg, coverId, 0);
  assert.deepStrictEqual(fresh.blocks![0].background, { type: 'image', imageAssetOrder: 0, fit: 'cover' });
  assert.strictEqual(setBlockImageBackground(cfg, 'missing', 0), cfg);
});

test('fixedHeightSeedPx: switching to Atur keeps the block at its current height', async () => {
  const { fixedHeightSeedPx, createBlock } = await import('./studio-blocks');
  const free = (y: number, heightPx?: number) =>
    ({ id: `f${y}`, kind: 'text', label: 't', scope: 'page', positionMode: 'free', x: 0, y, width: 100, zIndex: 1, opacity: 1, heightPx }) as CanvasElement;
  const flow = (over: Partial<CanvasElement>) =>
    ({ id: 'w', kind: 'widget', label: 'w', scope: 'page', positionMode: 'flow', x: 0, y: 0, width: 390, zIndex: 1, opacity: 1, ...over }) as CanvasElement;
  const auto = createBlock('custom');
  // 1 layar → one reference screen.
  assert.strictEqual(fixedHeightSeedPx({ ...auto, height: { mode: 'screen' } }), 844);
  // Already fixed: keep the stored px, clamped.
  assert.strictEqual(fixedHeightSeedPx({ ...auto, height: { mode: 'fixed', px: 500 } }), 500);
  assert.strictEqual(fixedHeightSeedPx({ ...auto, height: { mode: 'fixed', px: 9000 } }), 2400);
  // Ikut isi: the design height of free elements, never below 120.
  assert.strictEqual(fixedHeightSeedPx(auto), 120);
  assert.strictEqual(fixedHeightSeedPx({ ...auto, elements: [free(100, 40), free(300)] }), 360);
  assert.strictEqual(fixedHeightSeedPx({ ...auto, elements: [free(3000)] }), 2400);
  // Ikut isi with flow content (widgets, flow text) must not start at 120 and clip it.
  const withWidget = fixedHeightSeedPx({ ...createBlock('eventDetails'), elements: [flow({ widgetKey: 'eventDetails' })] });
  assert.ok(withWidget > 120, `flow widget block seeds above the minimum (got ${withWidget})`);
  const stacked = fixedHeightSeedPx({
    ...auto,
    elements: [flow({ kind: 'text', widgetKey: undefined, heightPx: 200, marginTopPx: 10, marginBottomPx: 20 }), flow({ kind: 'divider', widgetKey: undefined, heightPx: 100 })],
  });
  assert.strictEqual(stacked, 330);
});

test('changing a background away from video drops videoAssetOrder', () => {
  const cfg = base();
  const id = cfg.blocks![0].id;
  const withVideo = updateBlock(cfg, id, { background: { type: 'video', videoAssetOrder: 1 } });
  assert.strictEqual(withVideo.blocks![0].background?.videoAssetOrder, 1);
  const color = updateBlock(withVideo, id, { background: { ...withVideo.blocks![0].background!, type: 'color', color: '#112233' } });
  assert.strictEqual(color.blocks![0].background?.videoAssetOrder, undefined);
  assert.strictEqual(color.blocks![0].background?.color, '#112233');
});

test('duplicateBlock: clones non-cover block after source, remaps ids & groupIds, skips duplicate widgets, rejects cover', async () => {
  const { duplicateBlock } = await import('./studio-blocks');
  const cfg = base();
  const coverId = cfg.blocks![0].id;
  // Cover cannot be duplicated
  const coverAttempt = duplicateBlock(cfg, coverId);
  assert.strictEqual(coverAttempt.blockId, null);
  assert.strictEqual(coverAttempt.config, cfg);

  const customBlock = cfg.blocks![1];
  const el1: CanvasElement = {
    id: 'el_a',
    kind: 'text',
    label: 'Judul',
    scope: 'page',
    positionMode: 'free',
    x: 20,
    y: 40,
    width: 120,
    zIndex: 1,
    opacity: 1,
    groupId: 'grp_orig',
  };
  const el2: CanvasElement = {
    id: 'el_b',
    kind: 'shape',
    label: 'Kotak',
    scope: 'page',
    positionMode: 'free',
    x: 20,
    y: 90,
    width: 120,
    zIndex: 1,
    opacity: 1,
    groupId: 'grp_orig',
  };
  const widgetEl: CanvasElement = {
    id: 'el_w',
    kind: 'widget',
    widgetKey: 'rsvp',
    label: 'RSVP',
    scope: 'page',
    positionMode: 'flow',
    x: 0,
    y: 0,
    width: 390,
    zIndex: 1,
    opacity: 1,
  };
  let seeded = addElementToBlock(cfg, customBlock.id, el1);
  seeded = addElementToBlock(seeded, customBlock.id, el2);
  seeded = addElementToBlock(seeded, customBlock.id, widgetEl);

  const dup = duplicateBlock(seeded, customBlock.id);
  assert.ok(dup.blockId);
  assert.strictEqual(dup.config.blocks!.length, seeded.blocks!.length + 1);
  const cloned = dup.config.blocks![2]!;
  assert.strictEqual(cloned.id, dup.blockId);
  // Duplicate rsvp widget skipped -> 2 elements
  assert.strictEqual(cloned.elements.length, 2);
  assert.notStrictEqual(cloned.elements[0]!.id, 'el_a');
  assert.ok(cloned.elements[0]!.groupId);
  assert.notStrictEqual(cloned.elements[0]!.groupId, 'grp_orig');
  assert.strictEqual(cloned.elements[0]!.groupId, cloned.elements[1]!.groupId);
});

test('review M11: a duplicated widget-kind block becomes a custom block', async () => {
  const { duplicateBlock } = await import('./studio-blocks');
  for (const kind of ['rsvp', 'location', 'gallery', 'countdown'] as const) {
    const cfg = base();
    const withKind = addBlock(cfg, kind);
    const res = duplicateBlock(withKind.config, withKind.blockId);
    const copy = res.config.blocks!.find((b) => b.id === res.blockId)!;
    assert.strictEqual(copy.kind, 'custom', kind);
  }
  const cfg = base();
  const greet = addBlock(cfg, 'greeting');
  const res = duplicateBlock(greet.config, greet.blockId);
  assert.strictEqual(res.config.blocks!.find((b) => b.id === res.blockId)!.kind, 'greeting');
});

test('review M13: validateBlocks rejects a malformed groupId in Indonesian', () => {
  const cfg = base();
  const bad = addElementToBlock(cfg, cfg.blocks![1]!.id, el('g1', { positionMode: 'free', groupId: 'bad id!' }));
  const errors = validateBlocks(bad);
  assert.ok(errors.some((e) => e.includes('grup')), errors.join(' | '));
  const ok = addElementToBlock(cfg, cfg.blocks![1]!.id, el('g2', { positionMode: 'free', groupId: 'grp_ok-1' }));
  assert.ok(!validateBlocks(ok).some((e) => e.includes('grup')));
});

test('review M12: normalizeGroups dissolves one-member groups and keeps the config when valid', async () => {
  const { normalizeGroups } = await import('./studio-blocks');
  const cfg = base();
  let c = addElementToBlock(cfg, cfg.blocks![1]!.id, el('a', { positionMode: 'free', groupId: 'g' }));
  c = addElementToBlock(c, cfg.blocks![1]!.id, el('b', { positionMode: 'free', groupId: 'g' }));
  assert.strictEqual(normalizeGroups(c), c);
  const lonely = addElementToBlock(c, cfg.blocks![1]!.id, el('z', { positionMode: 'free', groupId: 'solo' }));
  const n = normalizeGroups(lonely);
  assert.strictEqual(n.blocks![1]!.elements.find((e) => e.id === 'z')!.groupId, undefined);
  assert.strictEqual(n.blocks![1]!.elements.find((e) => e.id === 'a')!.groupId, 'g');
});

test('validateBlocks: ornament libraryKey only on ornaments and only known keys', () => {
  const withEls = (elements: CanvasElement[]): TemplateConfigV1 => {
    const cfg = base();
    return { ...cfg, blocks: [cfg.blocks![0], { ...cfg.blocks![1], elements }] };
  };
  const MSG = 'Ada hiasan pustaka yang tidak dikenal. Hapus hiasan itu lalu tambahkan lagi dari panel Tambah.';
  assert.deepStrictEqual(validateBlocks(withEls([el('o1', { kind: 'ornament', libraryKey: 'bunga-melati' })])), []);
  assert.deepStrictEqual(validateBlocks(withEls([el('o1', { kind: 'ornament', assetOrder: 0 })])), []);
  assert.deepStrictEqual(validateBlocks(withEls([el('o1', { kind: 'ornament', libraryKey: 'bunga-tidak-ada' })])), [MSG]);
  assert.deepStrictEqual(validateBlocks(withEls([el('o1', { kind: 'ornament', libraryKey: 'Bad Key' })])), [MSG]);
  assert.deepStrictEqual(validateBlocks(withEls([el('t1', { libraryKey: 'bunga-melati' })])), [MSG]);
});

test('validateBlocks: element interactions are validated', () => {
  const withEls = (elements: CanvasElement[]): TemplateConfigV1 => {
    const cfg = base();
    return { ...cfg, blocks: [cfg.blocks![0], { ...cfg.blocks![1], elements }] };
  };
  const btn = (interaction: unknown, over: Partial<CanvasElement> = {}) =>
    el('b1', { kind: 'button', label: 'Tombol', ...over, interaction: interaction as CanvasElement['interaction'] });
  assert.deepStrictEqual(validateBlocks(withEls([btn({ action: 'openLink', url: 'https://x.com' })])), []);
  assert.deepStrictEqual(validateBlocks(withEls([btn({ action: 'openLink', url: 'javascript:alert(1)' })])), [
    'Tautan "javascript:alert(1)" tidak valid pada elemen "Tombol"',
  ]);
  assert.strictEqual(validateBlocks(withEls([btn({ action: 'openLink', url: 'http://x.com' })])).length, 1);
  assert.strictEqual(validateBlocks(withEls([btn({ action: 'zoomPhoto' }, { kind: 'text' })])).length, 1);
  assert.strictEqual(validateBlocks(withEls([btn({ action: 'openInvitation' }, { kind: 'widget', widgetKey: 'rsvp' })])).length, 1);
  assert.strictEqual(validateBlocks(withEls([btn({ action: 'copyText', text: 'a'.repeat(501) })])).length, 1);
  assert.deepStrictEqual(validateBlocks(withEls([btn({ action: 'copyText', text: '' })])), []);
  assert.deepStrictEqual(validateBlocks(withEls([btn({ action: 'copyText' })])), []);
  assert.deepStrictEqual(validateBlocks(withEls([btn({ action: 'openInvitation' }, { kind: 'video' })])), [
    'Elemen "Tombol" tidak mendukung aksi klik',
  ]);
});

test('duplicateBlock keeps jumpToBlock pointing at the original block id', async () => {
  const { duplicateBlock } = await import('./studio-blocks');
  const cfg = base();
  const target = cfg.blocks![1]!;
  const source = { ...createBlock('custom'), elements: [el('j', { kind: 'button', interaction: { action: 'jumpToBlock', blockId: target.id } })] };
  const seeded: TemplateConfigV1 = { ...cfg, blocks: [...cfg.blocks!, source] };
  const res = duplicateBlock(seeded, source.id);
  const dup = res.config.blocks!.find((b) => b.id === res.blockId)!;
  assert.strictEqual(dup.elements[0]!.interaction?.blockId, target.id);
});

test('popup blocks: label, limit, hidden rule, startHidden, popupBlockIds (Fase D2)', async () => {
  const { popupBlockIds } = await import('./studio-blocks');
  assert.strictEqual(BLOCK_KIND_LABELS.popup, 'Popup');
  assert.strictEqual(BLOCK_LIMITS.maxPopupBlocks, 5);
  assert.deepStrictEqual(createBlock('popup').height, { mode: 'auto' });

  let cfg = base();
  for (let i = 0; i < 5; i++) cfg = { ...cfg, blocks: [...cfg.blocks!, createBlock('popup')] };
  assert.deepStrictEqual(validateBlocks(cfg), []);
  const six = { ...cfg, blocks: [...cfg.blocks!, createBlock('popup')] };
  assert.ok(validateBlocks(six).includes('Maksimal 5 popup'));

  const pop = createBlock('popup');
  const hiddenPopup = { ...base(), blocks: [...base().blocks!, { ...pop, hidden: true }] };
  assert.ok(validateBlocks(hiddenPopup).includes('Popup tidak boleh disembunyikan'));
  assert.deepStrictEqual(popupBlockIds([pop, { ...pop, id: 'x', hidden: true }, createBlock('custom')]), [pop.id]);

  const withEl = (startHidden: unknown) => {
    const c = base();
    const e = { id: 'e1', kind: 'text', label: 'Teks', scope: 'page', x: 0, y: 0, width: 30, zIndex: 1, opacity: 1, startHidden } as unknown as CanvasElement;
    return { ...c, blocks: c.blocks!.map((b, i) => (i === 1 ? { ...b, elements: [e] } : b)) };
  };
  assert.deepStrictEqual(validateBlocks(withEl(true)), []);
  assert.equal(validateBlocks(withEl('yes')).length, 1);
});

test('popup rows sort after flow blocks (Fase D2)', async () => {
  const { blockListOrder } = await import('./studio-blocks');
  const cover = { ...createBlock('cover'), id: 'c' };
  const p1 = { ...createBlock('popup'), id: 'p1' };
  const a = { ...createBlock('custom'), id: 'a' };
  const p2 = { ...createBlock('popup'), id: 'p2' };
  const b = { ...createBlock('closing'), id: 'b' };
  assert.deepStrictEqual(blockListOrder([cover, p1, a, p2, b]).map((x) => x.id), ['c', 'a', 'b', 'p1', 'p2']);
  const flowOnly = [cover, a, b];
  assert.deepStrictEqual(blockListOrder(flowOnly).map((x) => x.id), ['c', 'a', 'b']);
});

test('duplicate section clones a popup with fresh ids and keeps the 5 limit (Fase D2)', async () => {
  const { duplicateBlock } = await import('./studio-blocks');
  const cfg = base();
  const outside = cfg.blocks![1]!;
  const pop = {
    ...createBlock('popup'),
    label: 'Amplop',
    elements: [
      el('msg', { startHidden: true }),
      el('btn', { kind: 'button', interaction: { action: 'toggleElements', targetIds: ['msg', 'far'] } }),
    ],
  };
  const seeded: TemplateConfigV1 = {
    ...cfg,
    blocks: cfg.blocks!.map((b) => (b.id === outside.id ? { ...b, elements: [el('far')] } : b)).concat(pop),
  };
  const res = duplicateBlock(seeded, pop.id);
  assert.ok(res.blockId && res.blockId !== pop.id);
  const dup = res.config.blocks!.find((b) => b.id === res.blockId)!;
  assert.strictEqual(dup.kind, 'popup');
  assert.strictEqual(dup.label, 'Amplop (Salinan)');
  const [msg, btn] = dup.elements;
  assert.ok(msg!.id !== 'msg' && btn!.id !== 'btn');
  assert.strictEqual(msg!.startHidden, true);
  // A target inside the copied block now points at its own copy; one outside keeps its id.
  assert.deepStrictEqual(btn!.interaction?.targetIds, [msg!.id, 'far']);
  // The source keeps its own targets.
  assert.deepStrictEqual(res.config.blocks!.find((b) => b.id === pop.id)!.elements[1]!.interaction?.targetIds, ['msg', 'far']);

  let full = seeded;
  for (let i = 0; i < 4; i++) full = { ...full, blocks: [...full.blocks!, createBlock('popup')] };
  const refused = duplicateBlock(full, pop.id);
  assert.strictEqual(refused.blockId, null);
  assert.strictEqual(refused.config, full);
});

test('duplicate section keeps openPopup pointing at the same popup (Fase D2)', async () => {
  const { duplicateBlock } = await import('./studio-blocks');
  const cfg = base();
  const page = cfg.blocks![1]!;
  const seeded: TemplateConfigV1 = {
    ...cfg,
    blocks: cfg.blocks!.map((b) =>
      b.id === page.id ? { ...b, elements: [el('o', { kind: 'button', interaction: { action: 'openPopup', popupBlockId: 'blk_p' } })] } : b,
    ),
  };
  const res = duplicateBlock(seeded, page.id);
  const dup = res.config.blocks!.find((b) => b.id === res.blockId)!;
  assert.deepStrictEqual(dup.elements[0]!.interaction, { action: 'openPopup', popupBlockId: 'blk_p' });
});

test('addBlock keeps flow blocks before popups, even when a popup is selected (Fase D2, M-5)', () => {
  const pop = addBlock(base(), 'popup');
  const [coverId, detailsId] = ids(pop.config);
  // A flow block added "after" the selected popup lands after the last flow block.
  const afterPopup = addBlock(pop.config, 'greeting', pop.blockId);
  assert.deepStrictEqual(ids(afterPopup.config), [coverId, detailsId, afterPopup.blockId, pop.blockId]);
  // Without a selection it does the same.
  const appended = addBlock(pop.config, 'closing');
  assert.deepStrictEqual(ids(appended.config), [coverId, detailsId, appended.blockId, pop.blockId]);
  // After a flow block it still inserts right there.
  const afterCover = addBlock(pop.config, 'closing', coverId);
  assert.deepStrictEqual(ids(afterCover.config), [coverId, afterCover.blockId, detailsId, pop.blockId]);
  // A second popup still goes last.
  const pop2 = addBlock(afterPopup.config, 'popup', coverId);
  assert.strictEqual(ids(pop2.config).at(-1), pop2.blockId);
});

test('validateBlocks reports text style errors', () => {
  const cfg = base();
  const bad = { ...cfg, renderRevision: 2 as const, blocks: [cfg.blocks![0], { ...cfg.blocks![1], elements: [el('t1', { lineHeight: 5 })] }] };
  assert.strictEqual(validateBlocks(bad).length, 1);
});

test('validateBlocks unchanged for configs without text style fields', () => {
  const cfg = base();
  const ok = { ...cfg, renderRevision: 2 as const, blocks: [cfg.blocks![0], { ...cfg.blocks![1], elements: [el('t1', { fontSizePx: 120 })] }] };
  assert.deepStrictEqual(validateBlocks(ok), []);
  const rev1 = { ...ok, renderRevision: 1 as const };
  assert.strictEqual(validateBlocks(rev1).length, 1);
});

test('duplicateElementInBlock keeps text style fields (Fase E1)', () => {
  let cfg = base();
  const [c] = ids(cfg);
  const style = {
    letterSpacingPx: 2.5, lineHeight: 1.8, textTransform: 'uppercase', textDecoration: 'line-through',
    textShadowColor: '#00000080', textShadowX: 3, textShadowY: -4, textShadowBlur: 12,
  } as const;
  cfg = addElementToBlock(cfg, c, el('a', style));
  const d = duplicateElementInBlock(cfg, c, 'a');
  const copy = d.config.blocks![0].elements.find((e) => e.id === d.elementId)!;
  for (const [k, v] of Object.entries(style)) {
    assert.strictEqual((copy as unknown as Record<string, unknown>)[k], v, k);
  }
});

test('eventDetailsOptional is true only for blocks + revision 2', () => {
  assert.strictEqual(eventDetailsOptional({ layoutMode: 'blocks', renderRevision: 2 }), true);
  assert.strictEqual(eventDetailsOptional({ layoutMode: 'blocks', renderRevision: 1 }), false);
  assert.strictEqual(eventDetailsOptional({ layoutMode: 'blocks' }), false);
  assert.strictEqual(eventDetailsOptional({ layoutMode: 'legacy', renderRevision: 2 }), false);
  assert.strictEqual(eventDetailsOptional(null), false);
  assert.strictEqual(eventDetailsOptional(undefined), false);
});

test('Fase E3: rev 2 removeBlock removes Detail Acara but still protects the cover', () => {
  const cfg = { ...base(), renderRevision: 2 as const };
  const coverId = cfg.blocks![0].id;
  const detailsId = cfg.blocks!.find((b) => b.kind === 'eventDetails')!.id;
  assert.deepStrictEqual(ids(removeBlock(cfg, coverId)), ids(cfg));
  assert.deepStrictEqual(ids(removeBlock(cfg, detailsId)), [coverId]);
});

test('Fase E3: rev 2 updateBlock hides Detail Acara but still refuses to hide a popup', () => {
  const cfg = { ...addBlock({ ...base(), renderRevision: 2 as const }, 'popup').config };
  const d = cfg.blocks!.find((b) => b.kind === 'eventDetails')!.id;
  const p = cfg.blocks!.find((b) => b.kind === 'popup')!.id;
  assert.strictEqual(updateBlock(cfg, d, { hidden: true }).blocks!.find((b) => b.id === d)!.hidden, true);
  assert.ok(!updateBlock(cfg, p, { hidden: true }).blocks!.find((b) => b.id === p)!.hidden);
});

test('validateBlocks reports widget style errors (Fase E2)', () => {
  const cfg = base();
  const withStyle = (widgetStyle: unknown) => ({
    ...cfg,
    renderRevision: 2 as const,
    blocks: [
      cfg.blocks![0],
      { ...cfg.blocks![1], elements: [el('w1', { kind: 'widget', widgetKey: 'rsvp', widgetStyle } as Partial<CanvasElement>)] },
    ],
  });
  assert.strictEqual(validateBlocks(withStyle({ borderWidthPx: 99 })).length, 1);
  assert.deepStrictEqual(validateBlocks(withStyle({ borderWidthPx: 3, textColor: '#112233' })), []);
  assert.deepStrictEqual(validateBlocks(withStyle(undefined)), []);
});

// ── Fase D3: musicToggle and navMenu ──

const d3Toggle = (id: string, over: Partial<CanvasElement> = {}): CanvasElement =>
  el(id, { kind: 'musicToggle', label: 'Musik', width: 48, musicDock: 'inline', musicShape: 'circle', ...over });
const d3Nav = (id: string, over: Partial<CanvasElement> = {}): CanvasElement =>
  el(id, { kind: 'navMenu', label: 'Menu', width: 390, x: 0, y: 0, navItems: [{ blockId: 'x', label: 'X' }], ...over });
const d3Config = (): TemplateConfigV1 => {
  const cfg = base();
  return { ...cfg, renderRevision: 2, blocks: [...cfg.blocks!, createBlock('popup')] };
};
const coverId = (c: TemplateConfigV1) => c.blocks![0]!.id;
const flowId = (c: TemplateConfigV1) => c.blocks![1]!.id;
const popupId = (c: TemplateConfigV1) => c.blocks![2]!.id;
const elementsOf = (c: TemplateConfigV1, blockId: string) => c.blocks!.find((b) => b.id === blockId)!.elements;

test('D3 addElementToBlock: one menu, three music buttons, never in a popup, menu not in the cover', () => {
  const cfg = d3Config();
  const withNav = addElementToBlock(cfg, flowId(cfg), d3Nav('n1'));
  assert.strictEqual(elementsOf(withNav, flowId(cfg)).length, 1);
  assert.strictEqual(addElementToBlock(withNav, flowId(cfg), d3Nav('n2')), withNav);
  assert.strictEqual(addElementToBlock(cfg, coverId(cfg), d3Nav('n1')), cfg);
  assert.strictEqual(addElementToBlock(cfg, popupId(cfg), d3Nav('n1')), cfg);
  assert.strictEqual(addElementToBlock(cfg, popupId(cfg), d3Toggle('t1')), cfg);
  assert.strictEqual(elementsOf(addElementToBlock(cfg, coverId(cfg), d3Toggle('t1')), coverId(cfg)).length, 1);
  let three = cfg;
  for (const id of ['t1', 't2', 't3']) three = addElementToBlock(three, flowId(cfg), d3Toggle(id));
  assert.strictEqual(elementsOf(three, flowId(cfg)).length, 3);
  assert.strictEqual(addElementToBlock(three, coverId(cfg), d3Toggle('t4')), three);
});

test('D3 addElementToBlock: revision 1 and legacy refuse both kinds', () => {
  const cfg = d3Config();
  const rev1 = { ...cfg, renderRevision: 1 as const };
  assert.strictEqual(addElementToBlock(rev1, flowId(cfg), d3Toggle('t1')), rev1);
  assert.strictEqual(addElementToBlock(rev1, flowId(cfg), d3Nav('n1')), rev1);
  const none = { ...cfg, renderRevision: undefined };
  assert.strictEqual(addElementToBlock(none, flowId(cfg), d3Toggle('t1')), none);
});

test('D3 duplicateElementInBlock: a toggle copies until the limit, a menu never', () => {
  const start = d3Config();
  const flow = flowId(start);
  let cfg = addElementToBlock(start, flow, d3Toggle('t1'));
  const r = duplicateElementInBlock(cfg, flow, 't1');
  assert.notStrictEqual(r.elementId, 't1');
  assert.strictEqual(elementsOf(r.config, flow).length, 2);
  cfg = duplicateElementInBlock(r.config, flow, 't1').config;
  assert.strictEqual(elementsOf(cfg, flow).length, 3);
  assert.strictEqual(duplicateElementInBlock(cfg, flow, 't1').config, cfg);
  const withNav = addElementToBlock(start, flow, d3Nav('n1'));
  const same = duplicateElementInBlock(withNav, flow, 'n1');
  assert.strictEqual(same.config, withNav);
  assert.strictEqual(same.elementId, 'n1');
});

test('D3 duplicateBlock: the copy skips the menu and toggles beyond 3', () => {
  let cfg = d3Config();
  const flow = flowId(cfg);
  cfg = addElementToBlock(cfg, flow, d3Nav('n1'));
  for (const id of ['t1', 't2']) cfg = addElementToBlock(cfg, flow, d3Toggle(id));
  cfg = addElementToBlock(cfg, flow, el('txt'));
  const r = duplicateBlock(cfg, flow);
  const copy = r.config.blocks!.find((b) => b.id === r.blockId)!;
  assert.deepStrictEqual(copy.elements.map((e) => e.kind), ['musicToggle', 'text']);
  assert.strictEqual(r.config.blocks!.flatMap((b) => b.elements).filter((e) => e.kind === 'navMenu').length, 1);
  assert.strictEqual(r.config.blocks!.flatMap((b) => b.elements).filter((e) => e.kind === 'musicToggle').length, 3);
});

test('D3 moveElementBetweenBlocks: a menu or toggle cannot move into a popup, a menu not into the cover', () => {
  let cfg = d3Config();
  const flow = flowId(cfg);
  cfg = addElementToBlock(cfg, flow, d3Nav('n1'));
  cfg = addElementToBlock(cfg, flow, d3Toggle('t1'));
  assert.strictEqual(moveElementBetweenBlocks(cfg, flow, popupId(cfg), 'n1', 10), cfg);
  assert.strictEqual(moveElementBetweenBlocks(cfg, flow, popupId(cfg), 't1', 10), cfg);
  assert.strictEqual(moveElementBetweenBlocks(cfg, flow, coverId(cfg), 'n1', 10), cfg);
  const moved = moveElementBetweenBlocks(cfg, flow, coverId(cfg), 't1', 10);
  assert.deepStrictEqual(elementsOf(moved, coverId(cfg)).map((e) => e.id), ['t1']);
});

test('D3 designHeightOfBlock and estimateFlowHeightPx ignore fixed-layer elements', () => {
  const plain = { ...createBlock('custom'), elements: [el('a', { y: 10, heightPx: 50 })] };
  const flowPlain = { ...createBlock('custom'), elements: [el('f', { positionMode: 'flow', heightPx: 50 })] };
  const noise = [
    d3Nav('n1', { y: 900, heightPx: 400 }),
    d3Toggle('t1', { musicDock: 'topRight', y: 700 }),
    d3Nav('n2', { positionMode: 'flow', heightPx: 300 }),
    d3Toggle('t2', { musicDock: 'bottomLeft', positionMode: 'flow', heightPx: 300 }),
  ];
  const plainHeight = designHeightOfBlock(plain);
  const flowHeight = estimateFlowHeightPx(flowPlain);
  assert.strictEqual(designHeightOfBlock({ ...plain, elements: [...plain.elements, ...noise] }), plainHeight);
  assert.strictEqual(estimateFlowHeightPx({ ...flowPlain, elements: [...flowPlain.elements, ...noise] }), flowHeight);
  // An inline toggle is a normal element and still counts.
  assert.ok(designHeightOfBlock({ ...plain, elements: [...plain.elements, d3Toggle('t3', { y: 500, heightPx: 48 })] }) > plainHeight);
});

test('D3 validateBlocks: Indonesian messages for each rule', () => {
  const flow = (cfg: TemplateConfigV1, ...els: CanvasElement[]) => {
    let next = cfg;
    next = { ...next, blocks: next.blocks!.map((b, i) => (i === 1 ? { ...b, elements: els } : b)) };
    return next;
  };
  const rev2 = d3Config();
  assert.deepStrictEqual(validateBlocks(flow(rev2, d3Toggle('t1'), d3Nav('n1'))), []);
  assert.ok(validateBlocks(flow({ ...rev2, renderRevision: 1 }, d3Toggle('t1'))).includes('Tombol musik "Musik" hanya untuk template revisi 2'));
  assert.ok(validateBlocks(flow({ ...rev2, renderRevision: 1 }, d3Nav('n1'))).includes('Menu "Menu" hanya untuk template revisi 2'));
  assert.ok(validateBlocks(flow(rev2, d3Toggle('t1', { width: 23 }))).includes('Ukuran tombol musik "Musik" harus 24–96 px'));
  assert.ok(validateBlocks(flow(rev2, d3Toggle('t1', { width: 97 }))).includes('Ukuran tombol musik "Musik" harus 24–96 px'));
  assert.deepStrictEqual(validateBlocks(flow(rev2, d3Toggle('t1', { width: 24 }), d3Toggle('t2', { width: 96 }))), []);
  assert.ok(validateBlocks(flow(rev2, d3Toggle('a'), d3Toggle('b'), d3Toggle('c'), d3Toggle('d'))).includes('Maksimal 3 tombol musik'));
  assert.ok(validateBlocks(flow(rev2, d3Nav('a'), d3Nav('b'))).includes('Hanya boleh ada satu menu'));
  const inPopup = { ...rev2, blocks: rev2.blocks!.map((b, i) => (i === 2 ? { ...b, elements: [d3Nav('n1')] } : b)) };
  assert.ok(validateBlocks(inPopup).includes('Menu "Menu" tidak boleh berada di popup'));
  const toggleInPopup = { ...rev2, blocks: rev2.blocks!.map((b, i) => (i === 2 ? { ...b, elements: [d3Toggle('t1')] } : b)) };
  assert.ok(validateBlocks(toggleInPopup).includes('Tombol musik "Musik" tidak boleh berada di popup'));
  const inCover = { ...rev2, blocks: rev2.blocks!.map((b, i) => (i === 0 ? { ...b, elements: [d3Nav('n1')] } : b)) };
  assert.ok(validateBlocks(inCover).includes('Menu "Menu" tidak boleh berada di sampul'));
  assert.deepStrictEqual(validateBlocks({ ...rev2, blocks: rev2.blocks!.map((b, i) => (i === 0 ? { ...b, elements: [d3Toggle('t1')] } : b)) }), []);
  assert.ok(validateBlocks(flow(rev2, d3Nav('n1', { navItems: Array.from({ length: 9 }, () => ({ blockId: 'x', label: 'X' })) }))).includes('Menu "Menu" maksimal 8 item'));
  for (const bad of [{ blockId: 'a b', label: 'X' }, { blockId: 'x', label: '' }, { blockId: 'x', label: '   ' }, { blockId: 'x', label: 'y'.repeat(25) }, { blockId: 'x', label: 'X', icon: 'star' }]) {
    assert.ok(validateBlocks(flow(rev2, d3Nav('n1', { navItems: [bad as never] }))).includes('Ada item pada menu "Menu" yang tidak valid'));
  }
  assert.ok(validateBlocks(flow(rev2, d3Nav('n1', { navFontSize: 19 }))).some((m) => m.includes('Ukuran huruf menu')));
  assert.ok(validateBlocks(flow(rev2, d3Nav('n1', { navBgColor: 'red' }))).some((m) => m.includes('Warna latar menu')));
  assert.ok(validateBlocks(flow(rev2, d3Toggle('t1', { musicIconColor: '#11223380' }))).some((m) => m.includes('Warna ikon tombol musik')));
});

test('D3 validateBlocks: no error for an empty, absent or dangling menu', () => {
  const flow = (...els: CanvasElement[]) => {
    const cfg = d3Config();
    return { ...cfg, blocks: cfg.blocks!.map((b, i) => (i === 1 ? { ...b, elements: els } : b)) };
  };
  assert.deepStrictEqual(validateBlocks(flow(d3Nav('n1', { navItems: [] }))), []);
  assert.deepStrictEqual(validateBlocks(flow(d3Nav('n1', { navItems: undefined }))), []);
  assert.deepStrictEqual(validateBlocks(flow(d3Nav('n1', { navItems: [{ blockId: 'gone', label: 'Hilang' }] }))), []);
});

test('D3 validateBlocks: interaction on a menu or toggle is refused, a music action needs a mode', () => {
  const flow = (...els: CanvasElement[]) => {
    const cfg = d3Config();
    return { ...cfg, blocks: cfg.blocks!.map((b, i) => (i === 1 ? { ...b, elements: els } : b)) };
  };
  const action = { action: 'openInvitation' as const };
  assert.ok(validateBlocks(flow(d3Nav('n1', { interaction: action }))).includes('Elemen "Menu" tidak mendukung aksi klik'));
  assert.ok(validateBlocks(flow(d3Toggle('t1', { interaction: action }))).includes('Elemen "Musik" tidak mendukung aksi klik'));
  const btn = (interaction: CanvasElement['interaction']) => el('b1', { kind: 'button', label: 'Tombol', interaction });
  assert.deepStrictEqual(validateBlocks(flow(btn({ action: 'music', musicMode: 'toggle' }))), []);
  assert.ok(validateBlocks(flow(btn({ action: 'music' }))).includes('Mode musik pada elemen "Tombol" belum dipilih'));
  assert.ok(validateBlocks({ ...flow(btn({ action: 'music', musicMode: 'play' })), renderRevision: 1 }).includes('Aksi musik pada elemen "Tombol" hanya untuk template revisi 2'));
});

test('isDesignMostlyEmpty warns on empty blocks, cover-only blocks, or no enabled legacy sections', async () => {
  const { isDesignMostlyEmpty } = await import('./studio-blocks');
  const emptyCfg = base();
  assert.strictEqual(isDesignMostlyEmpty(emptyCfg), true);

  const coverOnly: TemplateConfigV1 = {
    ...emptyCfg,
    blocks: [
      { ...emptyCfg.blocks![0], elements: [el('c1')] },
      { ...emptyCfg.blocks![1], elements: [] },
    ],
  };
  assert.strictEqual(isDesignMostlyEmpty(coverOnly), true);

  const withHiddenBody: TemplateConfigV1 = {
    ...emptyCfg,
    blocks: [
      { ...emptyCfg.blocks![0], elements: [el('c1')] },
      { ...emptyCfg.blocks![1], hidden: true, elements: [el('b1')] },
    ],
  };
  assert.strictEqual(isDesignMostlyEmpty(withHiddenBody), true);

  const withBodyEl: TemplateConfigV1 = {
    ...emptyCfg,
    blocks: [
      emptyCfg.blocks![0],
      { ...emptyCfg.blocks![1], elements: [el('b1')] },
    ],
  };
  assert.strictEqual(isDesignMostlyEmpty(withBodyEl), false);

  const legacyEmpty: TemplateConfigV1 = {
    ...emptyCfg,
    layoutMode: 'legacy',
    sections: [{ id: 'hero', enabled: false, order: 0, variant: 'default' }],
  };
  assert.strictEqual(isDesignMostlyEmpty(legacyEmpty), true);

  const legacyFilled: TemplateConfigV1 = {
    ...legacyEmpty,
    sections: [{ id: 'hero', enabled: true, order: 0, variant: 'default' }],
  };
  assert.strictEqual(isDesignMostlyEmpty(legacyFilled), false);
});
