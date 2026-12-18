import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement } from './template-studio-model';
import type { StudioBlock } from './studio-blocks';
import { layerRows, reorderFree, reorderFlow } from './layer-order';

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

test('layerRows: orders free/sticky from highest zIndex down, then flow in array order', () => {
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
      ['sticky_mid', 'sticky'],
      ['free_low', 'free'],
      ['flow_1', 'flow'],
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

test('reorderFree: normalizes sequential zIndex without duplicates and does not touch flow array order', () => {
  const block = mkBlock([
    mkEl('flow_1', { positionMode: 'flow', zIndex: 1 }),
    mkEl('free_a', { positionMode: 'free', zIndex: 10 }), // currently bottom of free
    mkEl('sticky_b', { positionMode: 'sticky', zIndex: 10 }), // tie -> above free_a
    mkEl('flow_2', { positionMode: 'flow', zIndex: 1 }),
    mkEl('free_c', { positionMode: 'free', zIndex: 25 }), // currently top of free
  ]);

  // Visual free/sticky order before: [free_c (25), sticky_b (10, idx 2), free_a (10, idx 1)]
  // Drag free_a (bottom) onto free_c (top) -> new top-to-bottom: [free_a, free_c, sticky_b]
  const next = reorderFree(block, 'free_a', 'free_c');

  // Array order of elements (especially flow_1, flow_2) is completely preserved!
  assert.deepStrictEqual(
    next.map((e) => e.id),
    ['flow_1', 'free_a', 'sticky_b', 'flow_2', 'free_c'],
  );

  // Flow elements are untouched references with unchanged zIndex
  assert.strictEqual(next[0], block.elements[0]);
  assert.strictEqual(next[3], block.elements[3]);

  // Free/sticky zIndexes are sequential 1..3 without duplicates: free_a=3, free_c=2, sticky_b=1
  const byId = new Map(next.map((e) => [e.id, e]));
  assert.strictEqual(byId.get('free_a')!.zIndex, 3);
  assert.strictEqual(byId.get('free_c')!.zIndex, 2);
  assert.strictEqual(byId.get('sticky_b')!.zIndex, 1);

  const rowsAfter = layerRows({ ...block, elements: next });
  assert.deepStrictEqual(
    rowsAfter.map((r) => r.id),
    ['free_a', 'free_c', 'sticky_b', 'flow_1', 'flow_2'],
  );

  // Cross-mode reorder (free <-> flow) is rejected (returns original array)
  assert.strictEqual(reorderFree(block, 'free_a', 'flow_1'), block.elements);
  assert.strictEqual(reorderFree(block, 'flow_1', 'free_a'), block.elements);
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
