import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement } from './template-studio-model';
import type { StudioBlock } from './studio-blocks';
import { layerRows, reorderFree, reorderFlow, sameLayerBucket } from './layer-order';

function mkEl(id: string, over: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id,
    kind: 'shape',
    label: id,
    scope: 'page',
    positionMode: 'free',
    x: 40,
    y: 40,
    width: 100,
    heightPx: 60,
    zIndex: 1,
    opacity: 1,
    ...over,
  };
}

function mkBlock(elements: CanvasElement[], over: Partial<StudioBlock> = {}): StudioBlock {
  return {
    id: 'blk_1',
    kind: 'custom',
    label: 'Bagian Uji',
    height: { mode: 'fixed', px: 600 },
    elements,
    ...over,
  };
}

test('layerRows: orders free from highest zIndex down, then flow and sticky in array order', () => {
  const block = mkBlock([
    mkEl('flow_1', { positionMode: 'flow', zIndex: 99, label: 'Alur Pertama' }),
    mkEl('free_low', { positionMode: 'free', zIndex: 2, label: 'Bebas Bawah' }),
    mkEl('sticky_mid', { positionMode: 'sticky', zIndex: 5, label: 'Lengket Tengah' }),
    mkEl('flow_2', { positionMode: 'flow', zIndex: 1, label: 'Alur Kedua' }),
    mkEl('free_top', { positionMode: 'free', zIndex: 12, label: 'Bebas Atas', groupId: 'grp_a' }),
  ]);

  const rows = layerRows(block);
  assert.deepStrictEqual(
    rows.map((r) => [r.id, r.mode]),
    [
      ['free_top', 'free'],
      ['free_low', 'free'],
      ['flow_1', 'flow'],
      ['sticky_mid', 'sticky'],
      ['flow_2', 'flow'],
    ],
  );
  assert.strictEqual(rows[0]!.groupId, 'grp_a');
  assert.strictEqual(rows[0]!.label, 'Bebas Atas');
});

test('layerRows: derives label from text when label is empty or default preset name, and keeps hidden rows', () => {
  const block = mkBlock([
    mkEl('t_hidden', { kind: 'text', label: 'Teks', text: 'Sifa & Satya', hidden: true, locked: true, zIndex: 3 }),
    mkEl('t_custom', { kind: 'text', label: 'Subjudul Atas', text: 'Kami mengundang', zIndex: 2 }),
    mkEl('t_blank', { kind: 'button', label: '', text: 'Buka Undangan', zIndex: 1 }),
  ]);

  const rows = layerRows(block);
  assert.strictEqual(rows.length, 3);
  assert.strictEqual(rows[0]!.id, 't_hidden');
  assert.strictEqual(rows[0]!.hidden, true);
  assert.strictEqual(rows[0]!.locked, true);
  assert.strictEqual(rows[0]!.label, 'Sifa & Satya');
  assert.strictEqual(rows[1]!.label, 'Subjudul Atas');
  assert.strictEqual(rows[2]!.label, 'Buka Undangan');
});

test('layerRows: marks outOfBounds accurately for 45-degree rotated element crossing frame edge', () => {
  const block = mkBlock([
    // 100x100 at x=12, y=100: unrotated [12..112] is inside 390,
    // rotated 45deg -> centerX=62, half-AABB=70.71 -> visual left = -8.71 < 0 (out of bounds!)
    mkEl('rot_oob', { x: 12, y: 100, width: 100, heightPx: 100, rotation: 45, zIndex: 3 }),
    mkEl('rot_in', { x: 40, y: 100, width: 100, heightPx: 100, rotation: 45, zIndex: 2 }),
    // Flow element even with negative x is never out-of-bounds
    mkEl('flow_el', { positionMode: 'flow', x: -50, y: -50, width: 390, heightPx: 80 }),
  ]);

  const rows = layerRows(block);
  const byId = new Map(rows.map((r) => [r.id, r]));
  assert.strictEqual(byId.get('rot_oob')!.outOfBounds, true);
  assert.strictEqual(byId.get('rot_in')!.outOfBounds, false);
  assert.strictEqual(byId.get('flow_el')!.outOfBounds, false);
});

test('reorderFree: normalizes sequential zIndex, rewrites only free slots, never touches flow or sticky', () => {
  const block = mkBlock([
    mkEl('flow_1', { positionMode: 'flow', zIndex: 1 }),
    mkEl('free_a', { positionMode: 'free', zIndex: 10 }), // bottom of free (tie, lower index)
    mkEl('sticky_b', { positionMode: 'sticky', zIndex: 30 }),
    mkEl('free_d', { positionMode: 'free', zIndex: 10 }), // tie with free_a, later index -> above it
    mkEl('flow_2', { positionMode: 'flow', zIndex: 1 }),
    mkEl('free_c', { positionMode: 'free', zIndex: 25 }), // top of free
  ]);

  // Free order before (top -> bottom): [free_c, free_d, free_a]
  // Drag free_a (bottom) onto free_c (top) -> [free_a, free_c, free_d]
  const next = reorderFree(block, 'free_a', 'free_c');

  // Flow and sticky keep their exact slots and references; free slots (1, 3, 5) hold bottom -> top.
  assert.deepStrictEqual(
    next.map((e) => e.id),
    ['flow_1', 'free_d', 'sticky_b', 'free_c', 'flow_2', 'free_a'],
  );
  assert.strictEqual(next[0], block.elements[0]);
  assert.strictEqual(next[2], block.elements[2]);
  assert.strictEqual(next[4], block.elements[4]);

  const byId = new Map(next.map((e) => [e.id, e]));
  assert.strictEqual(byId.get('free_a')!.zIndex, 3);
  assert.strictEqual(byId.get('free_c')!.zIndex, 2);
  assert.strictEqual(byId.get('free_d')!.zIndex, 1);
  assert.strictEqual(byId.get('sticky_b')!.zIndex, 30);

  assert.deepStrictEqual(
    layerRows({ ...block, elements: next }).map((r) => r.id),
    ['free_a', 'free_c', 'free_d', 'flow_1', 'sticky_b', 'flow_2'],
  );

  // Cross-bucket reorders are rejected (free <-> flow, free <-> sticky)
  assert.strictEqual(reorderFree(block, 'free_a', 'flow_1'), block.elements);
  assert.strictEqual(reorderFree(block, 'flow_1', 'free_a'), block.elements);
  assert.strictEqual(reorderFree(block, 'free_a', 'sticky_b'), block.elements);
  assert.strictEqual(reorderFree(block, 'sticky_b', 'free_a'), block.elements);
});

test('review I1: sticky is listed and reordered with the flow bucket (renderer draws it in the flow column)', () => {
  const block = mkBlock([
    mkEl('free_p', { positionMode: 'free', zIndex: 5 }),
    mkEl('flow_a', { positionMode: 'flow', zIndex: 1 }),
    mkEl('sticky_s', { positionMode: 'sticky', zIndex: 20 }),
    mkEl('flow_b', { positionMode: 'flow', zIndex: 1 }),
  ]);
  const rows = layerRows(block);
  assert.deepStrictEqual(
    rows.map((r) => [r.id, r.mode]),
    [
      ['free_p', 'free'],
      ['flow_a', 'flow'],
      ['sticky_s', 'sticky'],
      ['flow_b', 'flow'],
    ],
  );

  // Move the sticky element to the top of the flow column; the free element keeps slot 0.
  const up = reorderFlow(block, 'sticky_s', 'flow_a');
  assert.deepStrictEqual(up.map((e) => e.id), ['free_p', 'sticky_s', 'flow_a', 'flow_b']);
  assert.strictEqual(up[0], block.elements[0]);
  for (const el of up) {
    assert.strictEqual(el.zIndex, block.elements.find((e) => e.id === el.id)!.zIndex);
  }
  // And a flow element can move below the sticky one.
  const down = reorderFlow(block, 'flow_a', 'sticky_s');
  assert.deepStrictEqual(down.map((e) => e.id), ['free_p', 'sticky_s', 'flow_a', 'flow_b']);
  // Mixing with the free bucket is refused.
  assert.strictEqual(reorderFlow(block, 'sticky_s', 'free_p'), block.elements);
});

function zTieBlock(count: number): StudioBlock {
  // Mimic a block that has already been normalised once: ranks 0..(count-30) all sit at zIndex 30.
  const els: CanvasElement[] = [];
  for (let i = 0; i < count; i++) {
    els.push(mkEl(`e${String(i).padStart(2, '0')}`, { zIndex: Math.min(30, i + 1) }));
  }
  return mkBlock(els);
}

test('review I2: more than 30 free elements: reordering inside the zIndex-30 band changes the order and survives a JSON round trip', () => {
  const block = zTieBlock(35);
  const before = layerRows(block).map((r) => r.id);
  // Top 6 rows all have zIndex 30 and resolve by array order (later = on top).
  assert.deepStrictEqual(before.slice(0, 3), ['e34', 'e33', 'e32']);

  // Move the second row onto the first.
  const next = reorderFree(block, 'e33', 'e34');
  assert.notStrictEqual(next, block.elements);
  const after = layerRows({ ...block, elements: next }).map((r) => r.id);
  assert.deepStrictEqual(after.slice(0, 3), ['e33', 'e34', 'e32']);
  assert.deepStrictEqual(after.slice(3), before.slice(3));

  // zIndex stays inside the DTO range 1..30.
  for (const el of next) {
    assert.ok(el.zIndex >= 1 && el.zIndex <= 30, `${el.id} z=${el.zIndex}`);
  }
  // Renderer paints free elements in array order with zIndex: equal-z ties must follow the panel.
  const top = next.filter((e) => e.zIndex === 30).map((e) => e.id);
  assert.deepStrictEqual(top.slice(-2), ['e34', 'e33']);

  // Save/load (JSON) keeps the same projection.
  const roundTrip = JSON.parse(JSON.stringify({ ...block, elements: next })) as StudioBlock;
  assert.deepStrictEqual(layerRows(roundTrip).map((r) => r.id), after);

  // The ↓ button on the new top row moves it back.
  const back = reorderFree(roundTrip, 'e33', 'e34');
  assert.deepStrictEqual(layerRows({ ...block, elements: back }).map((r) => r.id), before);
});

test('review I2: a reorder that lands on the current order returns the same array (no empty undo step)', () => {
  const block = zTieBlock(3);
  assert.strictEqual(reorderFree(block, 'e01', 'e01'), block.elements);
  // Already normalised (z 1..3 in array order): moving e02 onto e01 and back yields identical content.
  const once = reorderFree(block, 'e02', 'e01');
  const twice = reorderFree({ ...block, elements: once }, 'e02', 'e01');
  assert.notStrictEqual(once, block.elements);
  assert.deepStrictEqual(twice.map((e) => [e.id, e.zIndex]), block.elements.map((e) => [e.id, e.zIndex]));
  // Unknown ids are refused without a new array.
  assert.strictEqual(reorderFree(block, 'zz', 'e01'), block.elements);
});

test('reorderFlow: reorders flow elements in array without changing any zIndex or free element positions', () => {
  const block = mkBlock([
    mkEl('free_1', { positionMode: 'free', zIndex: 7 }),
    mkEl('flow_a', { positionMode: 'flow', zIndex: 4 }),
    mkEl('flow_b', { positionMode: 'flow', zIndex: 9 }),
    mkEl('free_2', { positionMode: 'free', zIndex: 2 }),
    mkEl('flow_c', { positionMode: 'flow', zIndex: 1 }),
  ]);

  // Move flow_c to flow_a's position (top of flow list): [flow_c, flow_a, flow_b]
  const next = reorderFlow(block, 'flow_c', 'flow_a');

  assert.deepStrictEqual(
    next.map((e) => e.id),
    ['free_1', 'flow_c', 'flow_a', 'free_2', 'flow_b'],
  );

  // No zIndex changed anywhere
  const origZ = new Map(block.elements.map((e) => [e.id, e.zIndex]));
  for (const el of next) {
    assert.strictEqual(el.zIndex, origZ.get(el.id));
  }
  // Free elements stay at exact indices 0 and 3
  assert.strictEqual(next[0], block.elements[0]);
  assert.strictEqual(next[3], block.elements[3]);

  // Cross-mode reorder (flow <-> free) is rejected
  assert.strictEqual(reorderFlow(block, 'flow_a', 'free_1'), block.elements);
  assert.strictEqual(reorderFlow(block, 'free_1', 'flow_a'), block.elements);
});

test('review I1/M9: sameLayerBucket lets sticky and flow share a bucket and keeps free apart (panel drop rule)', () => {
  assert.strictEqual(sameLayerBucket('free', 'free'), true);
  assert.strictEqual(sameLayerBucket('flow', 'flow'), true);
  assert.strictEqual(sameLayerBucket('flow', 'sticky'), true);
  assert.strictEqual(sameLayerBucket('sticky', 'flow'), true);
  assert.strictEqual(sameLayerBucket('free', 'sticky'), false);
  assert.strictEqual(sameLayerBucket('sticky', 'free'), false);
  assert.strictEqual(sameLayerBucket('free', 'flow'), false);
});

test('review M3: layersPanelBlock shows the selected block, the cover when focused on it, else nothing', async () => {
  const { layersPanelBlock } = await import('./layer-order');
  const cover = mkBlock([], { id: 'cov', kind: 'cover' });
  const a = mkBlock([], { id: 'a' });
  const b = mkBlock([], { id: 'b' });
  const blocks = [cover, a, b];
  assert.strictEqual(layersPanelBlock(blocks, b, 'page'), b);
  assert.strictEqual(layersPanelBlock(blocks, null, 'cover'), cover);
  assert.strictEqual(layersPanelBlock(blocks, null, 'page'), null);
  assert.strictEqual(layersPanelBlock([a], null, 'cover'), null);
});

test('D3 layerRows: a menu or docked music button is never out of bounds and has a label', () => {
  const rows = layerRows(
    mkBlock([
      mkEl('nav', { kind: 'navMenu', label: '', x: 0, y: 5000, width: 390, heightPx: undefined }),
      mkEl('mus', { kind: 'musicToggle', label: '', musicDock: 'topRight', x: 9000, y: 9000, width: 48, heightPx: undefined }),
    ]),
  );
  assert.deepEqual(rows.map((r) => [r.id, r.label, r.outOfBounds]), [
    ['mus', 'Musik', false],
    ['nav', 'Menu', false],
  ]);
});

test('layerRows: scenery with depth may be wider than the screen', () => {
  const wide = mkEl('sky', { x: -20, y: -40, width: 430, heightPx: 928, scene: { at: 0, passAt: 130 } });
  const stuck = mkEl('text', { x: 300, y: 40, width: 200, heightPx: 40, scene: { at: 0 } });
  const scene = { screens: 5, horizonPct: 50, tilt: 0 };
  const rows = (b: StudioBlock) => Object.fromEntries(layerRows(b).map((r) => [r.id, r.outOfBounds]));
  assert.deepEqual(rows(mkBlock([wide, stuck], { height: { mode: 'screen' }, scene })), { sky: false, text: true });
  assert.deepEqual(rows(mkBlock([wide], { height: { mode: 'screen' } })), { sky: true });
});
