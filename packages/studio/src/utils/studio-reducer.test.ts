import test from 'node:test';
import assert from 'node:assert';
import { studioReducer, createStudioState, canRemoveElement, addBlockAllowed, pasteResult, previewTransformAction, type StudioState, type StudioAction } from './studio-reducer';
import { createBlock, type StudioBlock } from './studio-blocks';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

function el(id: string, over: Partial<CanvasElement> = {}): CanvasElement {
  return { id, kind: 'text', label: id, scope: 'page', positionMode: 'free', x: 10, y: 20, width: 100, zIndex: 1, opacity: 1, ...over };
}
function blk(id: string, kind: StudioBlock['kind'], elements: CanvasElement[] = []): StudioBlock {
  return { ...createBlock(kind), id, elements };
}
function base(): StudioState {
  const config = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [blk('cover', 'cover', [el('c1')]), blk('ev', 'eventDetails'), blk('b1', 'custom', [el('e1'), el('f1', { positionMode: 'flow' })])],
  } as unknown as TemplateConfigV1;
  return createStudioState({ name: 'T', config });
}
function run(s: StudioState, ...actions: StudioAction[]): StudioState {
  return actions.reduce(studioReducer, s);
}
const ids = (s: StudioState) => s.snapshot.config.blocks!.map((b) => b.id);
const find = (s: StudioState, id: string) => s.snapshot.config.blocks!.find((b) => b.id === id)!;

test('createStudioState defaults', () => {
  const s = base();
  assert.deepStrictEqual([s.past.length, s.future.length, s.selectedBlockId, s.selectedElementId, s.focus, s.device], [0, 0, null, null, 'page', 'mobile']);
});

test('add / move / remove / undo / redo round trip', () => {
  let s = base();
  s = run(s, { type: 'addBlock', kind: 'gallery', afterBlockId: 'ev' });
  assert.strictEqual(ids(s).length, 4);
  assert.strictEqual(ids(s)[2] !== 'b1', true);
  const gid = ids(s)[2];
  s = run(s, { type: 'moveBlock', blockId: gid, toIndex: 3 });
  assert.strictEqual(ids(s)[3], gid);
  s = run(s, { type: 'removeBlock', blockId: gid });
  assert.strictEqual(ids(s).length, 3);
  s = run(s, { type: 'undo' }, { type: 'undo' }, { type: 'undo' });
  assert.deepStrictEqual(ids(s), ['cover', 'ev', 'b1']);
  assert.strictEqual(s.future.length, 3);
  s = run(s, { type: 'redo' }, { type: 'redo' }, { type: 'redo' });
  assert.deepStrictEqual(ids(s), ['cover', 'ev', 'b1']);
  assert.strictEqual(s.past.length, 3);
});

test('new action after undo clears future', () => {
  let s = run(base(), { type: 'rename', name: 'A' }, { type: 'undo' });
  assert.strictEqual(s.future.length, 1);
  s = run(s, { type: 'rename', name: 'B' });
  assert.strictEqual(s.future.length, 0);
  assert.strictEqual(s.snapshot.name, 'B');
});

test('Review Focus 4: delete block with selected element, undo, redo', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'e1' });
  s = run(s, { type: 'removeBlock', blockId: 'b1' });
  assert.strictEqual(s.selectedElementId, null);
  assert.strictEqual(s.selectedBlockId, null);
  s = run(s, { type: 'undo' });
  assert.ok(ids(s).includes('b1'));
  assert.strictEqual(s.selectedElementId, null);
  s = run(s, { type: 'redo' });
  assert.ok(!ids(s).includes('b1'));
  assert.strictEqual(s.selectedElementId, null);
});

test('undo clears selection that no longer exists', () => {
  let s = run(base(), { type: 'addElement', element: el('n1'), blockId: 'b1' });
  assert.strictEqual(s.selectedElementId, 'n1');
  s = run(s, { type: 'undo' });
  assert.strictEqual(s.selectedElementId, null);
});

test('30 updateElement with same mergeKey is one undo step', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'e1' });
  for (let i = 1; i <= 30; i++) {
    s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'e1', patch: { x: i }, mergeKey: 'drag' });
  }
  assert.strictEqual(s.past.length, 1);
  assert.strictEqual(find(s, 'b1').elements[0].x, 30);
  s = run(s, { type: 'undo' });
  assert.strictEqual(find(s, 'b1').elements[0].x, 10);
});

test('other action ends a merge run; different or empty key does not merge', () => {
  let s = base();
  const up = (x: number, mergeKey?: string): StudioAction => ({ type: 'updateElement', blockId: 'b1', elementId: 'e1', patch: { x }, mergeKey });
  s = run(s, up(1, 'k'), up(2, 'k'));
  assert.strictEqual(s.past.length, 1);
  s = run(s, { type: 'selectBlock', blockId: 'b1' }, up(3, 'k'));
  assert.strictEqual(s.past.length, 2);
  s = run(s, up(4, 'other'));
  assert.strictEqual(s.past.length, 3);
  s = run(s, up(5, ''), up(6, ''));
  assert.strictEqual(s.past.length, 5);
});

test('history cap 100 drops oldest', () => {
  let s = base();
  for (let i = 0; i < 120; i++) s = run(s, { type: 'rename', name: `n${i}` });
  assert.strictEqual(s.past.length, 100);
  assert.strictEqual(s.past[0].name, 'n19');
});

test('no-op results push no history', () => {
  let s = base();
  s = run(s, { type: 'removeBlock', blockId: 'cover' }, { type: 'removeBlock', blockId: 'ev' }, { type: 'moveBlock', blockId: 'b1', toIndex: Number.NaN },
    { type: 'addBlock', kind: 'cover' }, { type: 'addBlock', kind: 'eventDetails' }, { type: 'updateConfig', recipe: (c) => c },
    { type: 'removeElement' }, { type: 'duplicateElement' }, { type: 'nudge', dx: 1, dy: 1 }, { type: 'undo' });
  assert.strictEqual(s.past.length, 0);
});

test('addBlock refuses past 16 blocks and duplicate widget kinds', () => {
  let s = base();
  for (let i = 0; i < 20; i++) s = run(s, { type: 'addBlock', kind: 'custom' });
  assert.strictEqual(ids(s).length, 16);
  assert.strictEqual(s.past.length, 13);
  const w = el('w', { kind: 'widget', widgetKey: 'gallery' });
  const c = {
    version: 1, layoutMode: 'blocks',
    blocks: [blk('cover', 'cover'), blk('ev', 'eventDetails'), blk('g', 'custom', [w])],
  } as unknown as TemplateConfigV1;
  const s2 = run(createStudioState({ name: 'x', config: c }), { type: 'addBlock', kind: 'gallery' });
  assert.strictEqual(s2.past.length, 0);
});

test('addBlock selects the new block', () => {
  const s = run(base(), { type: 'addBlock', kind: 'gallery' });
  assert.strictEqual(s.selectedBlockId, ids(s)[3]);
});

test('selectElement sets block and focus', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'cover', elementId: 'c1' });
  assert.deepStrictEqual([s.selectedBlockId, s.selectedElementId, s.focus], ['cover', 'c1', 'cover']);
  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 'e1' });
  assert.strictEqual(s.focus, 'page');
  s = run(s, { type: 'clearSelection' });
  assert.deepStrictEqual([s.selectedBlockId, s.selectedElementId], [null, null]);
  assert.strictEqual(s.past.length, 0);
});

test('addElement defaults to selected block, else first non-cover', () => {
  let s = run(base(), { type: 'addElement', element: el('n1') });
  assert.ok(find(s, 'ev').elements.some((e) => e.id === 'n1'));
  s = run(s, { type: 'selectBlock', blockId: 'b1' }, { type: 'addElement', element: el('n2') });
  assert.ok(find(s, 'b1').elements.some((e) => e.id === 'n2'));
});

test('load resets history and selection; rename pushes history', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'e1' }, { type: 'rename', name: 'X' });
  assert.strictEqual(s.past.length, 1);
  s = run(s, { type: 'load', snapshot: base().snapshot });
  assert.deepStrictEqual([s.past.length, s.future.length, s.selectedBlockId, s.selectedElementId], [0, 0, null, null]);
});

test('nudge: flow element is a no-op, free moves, locked is no-op, shift amount passes through', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'f1' }, { type: 'nudge', dx: 5, dy: 5 });
  assert.strictEqual(s.past.length, 0);
  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 'e1' }, { type: 'nudge', dx: 10, dy: -1 });
  const e = find(s, 'b1').elements[0];
  assert.deepStrictEqual([e.x, e.y], [20, 19]);
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'e1', patch: { locked: true } }, { type: 'nudge', dx: 1, dy: 1 });
  assert.strictEqual(find(s, 'b1').elements[0].x, 20);
});

test('duplicateElement selects copy; widget duplicate is a no-op keeping selection', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'e1' }, { type: 'duplicateElement' });
  assert.strictEqual(find(s, 'b1').elements.length, 3);
  assert.notStrictEqual(s.selectedElementId, 'e1');
  const c = { version: 1, layoutMode: 'blocks', blocks: [blk('cover', 'cover'), blk('ev', 'eventDetails', [el('w', { kind: 'widget', widgetKey: 'eventDetails' })])] } as unknown as TemplateConfigV1;
  s = run(createStudioState({ name: 'x', config: c }), { type: 'selectElement', blockId: 'ev', elementId: 'w' }, { type: 'duplicateElement' });
  assert.strictEqual(s.selectedElementId, 'w');
  assert.strictEqual(s.past.length, 0);
});

test('removeElement clears selection; setPositionMode uses block height', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'f1' }, { type: 'setPositionMode', mode: 'free' });
  const f = find(s, 'b1').elements[1];
  assert.strictEqual(f.positionMode, 'free');
  assert.strictEqual(f.anchorY, 'top');
  s = run(s, { type: 'removeElement' });
  assert.strictEqual(find(s, 'b1').elements.length, 1);
  assert.strictEqual(s.selectedElementId, null);
});

test('setFocus and setDevice do not touch history', () => {
  const s = run(base(), { type: 'setFocus', focus: 'cover' }, { type: 'setDevice', device: 'desktop' });
  assert.deepStrictEqual([s.focus, s.device, s.past.length], ['cover', 'desktop', 0]);
});

test('updateBlock and updateConfig push history', () => {
  let s = run(base(), { type: 'updateBlock', blockId: 'b1', patch: { label: 'Z' } });
  assert.strictEqual(find(s, 'b1').label, 'Z');
  s = run(s, { type: 'updateConfig', recipe: (c) => ({ ...c, version: 1 as const, theme: { ...c.theme } }) });
  assert.strictEqual(s.past.length, 2);
});

test('addBlock location is refused when a map widget already exists', () => {
  const c = {
    version: 1, layoutMode: 'blocks',
    blocks: [blk('cover', 'cover'), blk('ev', 'eventDetails'), blk('m', 'custom', [el('w', { kind: 'widget', widgetKey: 'map' })])],
  } as unknown as TemplateConfigV1;
  const s = run(createStudioState({ name: 'x', config: c }), { type: 'addBlock', kind: 'location' });
  assert.strictEqual(s.past.length, 0);
  assert.strictEqual(ids(s).length, 3);
});

test('setPositionMode to the current mode is a no-op (undefined counts as free)', () => {
  const s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'e1' }, { type: 'setPositionMode', mode: 'free' });
  assert.strictEqual(s.past.length, 0);
  assert.strictEqual(find(s, 'b1').elements[0].anchorY, undefined);
});

test('setPositionMode round trip free -> flow -> free keeps width and x', () => {
  let s = run(base(), { type: 'selectElement', blockId: 'b1', elementId: 'e1' });
  const before = find(s, 'b1').elements.find((e) => e.id === 'e1')!;
  s = run(s, { type: 'setPositionMode', mode: 'flow' });
  assert.strictEqual(find(s, 'b1').elements.find((e) => e.id === 'e1')!.positionMode, 'flow');
  s = run(s, { type: 'setPositionMode', mode: 'free' });
  const after = find(s, 'b1').elements.find((e) => e.id === 'e1')!;
  assert.deepStrictEqual([after.positionMode, after.width, after.x, after.y], ['free', before.width, before.x, before.y]);
  assert.strictEqual(s.past.length, 2);
});

test('removeElement refuses the eventDetails widget', () => {
  const config = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [blk('cover', 'cover'), blk('ev', 'eventDetails', [el('w', { kind: 'widget', widgetKey: 'eventDetails' }), el('t')])],
  } as unknown as TemplateConfigV1;
  let s = run(createStudioState({ name: 'T', config }), { type: 'selectElement', blockId: 'ev', elementId: 'w' }, { type: 'removeElement' });
  assert.deepStrictEqual(find(s, 'ev').elements.map((e) => e.id), ['w', 't']);
  assert.strictEqual(s.past.length, 0);
  assert.strictEqual(s.selectedElementId, 'w');
  s = run(s, { type: 'selectElement', blockId: 'ev', elementId: 't' }, { type: 'removeElement' });
  assert.deepStrictEqual(find(s, 'ev').elements.map((e) => e.id), ['w']);
});

test('updateBlock with the same mergeKey is one undo step; other actions end the run', () => {
  const bg = (opacity: number) => ({ type: 'color' as const, color: '#ffffff', overlay: { direction: 'bottom' as const, color: '#000000', opacity, reach: 50 } });
  let s = base();
  for (let i = 1; i <= 10; i++) s = run(s, { type: 'updateBlock', blockId: 'b1', patch: { background: bg(i / 10) }, mergeKey: 'ov' });
  assert.strictEqual(s.past.length, 1);
  assert.strictEqual(find(s, 'b1').background?.overlay?.opacity, 1);
  s = run(s, { type: 'selectBlock', blockId: 'b1' }, { type: 'updateBlock', blockId: 'b1', patch: { background: bg(0.2) }, mergeKey: 'ov' });
  assert.strictEqual(s.past.length, 2);
  s = run(s, { type: 'undo' });
  assert.strictEqual(find(s, 'b1').background?.overlay?.opacity, 1);
  s = run(s, { type: 'undo' });
  assert.strictEqual(find(s, 'b1').background, undefined);
});

test('each preview drag (one transform on pointer-up) is its own undo step', () => {
  let s = base();
  s = run(s, previewTransformAction('b1', 'e1', { x: 50 }), previewTransformAction('b1', 'e1', { x: 80 }));
  assert.strictEqual(s.past.length, 2);
  s = run(s, { type: 'undo' });
  assert.strictEqual(find(s, 'b1').elements[0].x, 50);
});

test('Fase C1: multi-select, group/ungroup, click selects group, double-click selects member', () => {
  const c = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [
      blk('cover', 'cover'),
      blk('b1', 'custom', [
        el('e1', { x: 20, y: 20 }),
        el('e2', { x: 100, y: 20 }),
        el('f1', { positionMode: 'flow', x: 0, y: 0 }),
      ]),
    ],
  } as unknown as TemplateConfigV1;
  let s = createStudioState({ name: 'T', config: c });

  s = run(
    s,
    { type: 'selectElement', blockId: 'b1', elementId: 'e1' },
    { type: 'toggleSelectElement', blockId: 'b1', elementId: 'e2' },
  );
  assert.deepStrictEqual(s.selectedElementIds, ['e1', 'e2']);

  s = run(s, { type: 'groupSelection' });
  const g1 = find(s, 'b1').elements.find((e) => e.id === 'e1')!.groupId;
  const g2 = find(s, 'b1').elements.find((e) => e.id === 'e2')!.groupId;
  assert.ok(g1 && g1 === g2);

  s = run(s, { type: 'clearSelection' }, { type: 'selectElement', blockId: 'b1', elementId: 'e2' });
  assert.deepStrictEqual(s.selectedElementIds, ['e2', 'e1']);

  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 'e2', memberOnly: true });
  assert.deepStrictEqual(s.selectedElementIds, ['e2']);

  s = run(s, { type: 'ungroupSelection' });
  assert.strictEqual(find(s, 'b1').elements.find((e) => e.id === 'e1')!.groupId, undefined);
  assert.strictEqual(find(s, 'b1').elements.find((e) => e.id === 'e2')!.groupId, undefined);
});

test('Fase C1: batch updateElements, multi-delete, multi-duplicate, pasteElements, duplicateBlock, layoutLocked', () => {
  const c = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [
      blk('cover', 'cover'),
      blk('b1', 'custom', [el('e1', { x: 20, y: 20 }), el('e2', { x: 80, y: 40 })]),
    ],
  } as unknown as TemplateConfigV1;
  let s = createStudioState({ name: 'T', config: c });

  s = run(
    s,
    { type: 'selectElements', blockId: 'b1', elementIds: ['e1', 'e2'] },
    {
      type: 'updateElements',
      blockId: 'b1',
      patches: [
        { elementId: 'e1', patch: { color: '#ff0000' } },
        { elementId: 'e2', patch: { color: '#ff0000' } },
      ],
    },
  );
  assert.strictEqual(s.past.length, 1);
  assert.strictEqual(find(s, 'b1').elements[0]!.color, '#ff0000');
  assert.strictEqual(find(s, 'b1').elements[1]!.color, '#ff0000');

  s = run(s, { type: 'toggleLayoutLock' });
  assert.strictEqual(s.layoutLocked, true);
  s = run(s, { type: 'nudge', dx: 10, dy: 0 });
  assert.strictEqual(find(s, 'b1').elements[0]!.x, 20);

  s = run(s, { type: 'toggleLayoutLock', locked: false }, { type: 'nudge', dx: 10, dy: 5 });
  assert.strictEqual(find(s, 'b1').elements[0]!.x, 30);
  assert.strictEqual(find(s, 'b1').elements[1]!.x, 90);

  s = run(s, { type: 'duplicateElement' });
  assert.strictEqual(find(s, 'b1').elements.length, 4);
  assert.strictEqual(s.selectedElementIds.length, 2);

  s = run(s, { type: 'removeElement' });
  assert.strictEqual(find(s, 'b1').elements.length, 2);
  assert.deepStrictEqual(s.selectedElementIds, []);

  s = run(s, { type: 'duplicateBlock', blockId: 'b1' });
  assert.strictEqual(s.snapshot.config.blocks!.length, 3);
  assert.ok(s.selectedBlockId && s.selectedBlockId !== 'b1');

  s = run(s, { type: 'pasteElements', elements: [el('p1', { x: 50, y: 50 })], blockId: 'b1' });
  assert.strictEqual(find(s, 'b1').elements.length, 3);
  assert.deepStrictEqual(s.selectedElementIds, ['p1']);
});

function c1State(elements: CanvasElement[]): StudioState {
  const config = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [blk('cover', 'cover'), blk('b1', 'custom', elements)],
  } as unknown as TemplateConfigV1;
  return createStudioState({ name: 'T', config });
}
const elOf = (s: StudioState, id: string) => find(s, 'b1').elements.find((e) => e.id === id);

test('review M5: preview transforms skip locked and flow elements and everything while the layout is locked', () => {
  let s = c1State([el('e1'), el('lk', { locked: true }), el('fl', { positionMode: 'flow' })]);
  s = run(s, previewTransformAction('b1', 'lk', { x: 99 }), previewTransformAction('b1', 'fl', { x: 99 }));
  assert.strictEqual(elOf(s, 'lk')!.x, 10);
  assert.strictEqual(elOf(s, 'fl')!.x, 10);
  assert.strictEqual(s.past.length, 0);
  s = run(s, {
    type: 'updateElements',
    blockId: 'b1',
    fromPreview: true,
    patches: [
      { elementId: 'e1', patch: { x: 40 } },
      { elementId: 'lk', patch: { x: 40 } },
    ],
  });
  assert.strictEqual(elOf(s, 'e1')!.x, 40);
  assert.strictEqual(elOf(s, 'lk')!.x, 10);
  s = run(s, { type: 'toggleLayoutLock', locked: true }, previewTransformAction('b1', 'e1', { x: 70 }));
  assert.strictEqual(elOf(s, 'e1')!.x, 40);
  // Studio-side edits (inspector) are not filtered.
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'lk', patch: { color: '#000000' } });
  assert.strictEqual(elOf(s, 'lk')!.color, '#000000');
});

test('review M8: pasteResult reports the elements that actually fit', () => {
  const full = Array.from({ length: 39 }, (_, i) => el(`x${i}`));
  const s = c1State(full);
  const res = pasteResult(s.snapshot.config, 'b1', [el('p1'), el('p2'), el('p3')]);
  assert.strictEqual(res.targetId, 'b1');
  assert.deepStrictEqual(res.addedIds, ['p1']);
  const after = run(s, { type: 'pasteElements', elements: [el('p1'), el('p2')], blockId: 'b1' });
  assert.deepStrictEqual(after.selectedElementIds, ['p1']);
});

test('review M12: groups left with fewer than 2 free members are dissolved', () => {
  let s = c1State([el('a', { groupId: 'g' }), el('b', { groupId: 'g' }), el('c', { groupId: 'h' }), el('d', { groupId: 'h' })]);
  // Deleting one member of a pair.
  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 'a', memberOnly: true }, { type: 'removeElement' });
  assert.strictEqual(elOf(s, 'b')!.groupId, undefined);
  // setPositionMode moving one member to flow.
  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 'c', memberOnly: true }, { type: 'setPositionMode', mode: 'flow' });
  assert.strictEqual(elOf(s, 'd')!.groupId, undefined);
  // A single-element duplicate does not join the source's group.
  let t = c1State([el('a', { groupId: 'g' }), el('b', { groupId: 'g' })]);
  t = run(t, { type: 'selectElement', blockId: 'b1', elementId: 'a', memberOnly: true }, { type: 'duplicateElement' });
  const copy = find(t, 'b1').elements[2]!;
  assert.strictEqual(copy.groupId, undefined);
  assert.strictEqual(elOf(t, 'a')!.groupId, 'g');
  // groupSelection stealing a member from a pair dissolves the leftover.
  let u = c1State([el('a', { groupId: 'g' }), el('b', { groupId: 'g' }), el('c')]);
  u = run(u, { type: 'selectElements', blockId: 'b1', elementIds: ['b', 'c'] });
  u = run(u, { type: 'groupSelection' });
  assert.strictEqual(elOf(u, 'a')!.groupId, undefined);
  assert.ok(elOf(u, 'b')!.groupId && elOf(u, 'b')!.groupId === elOf(u, 'c')!.groupId);
});

test('review M14: nudge and multi-duplicate keep x/y inside the API range', () => {
  let s = c1State([el('a', { x: 2595, y: -198 }), el('b', { x: 2595, y: -198 })]);
  s = run(s, { type: 'selectElements', blockId: 'b1', elementIds: ['a', 'b'] }, { type: 'nudge', dx: 10, dy: -10 });
  assert.strictEqual(elOf(s, 'a')!.x, 2600);
  assert.strictEqual(elOf(s, 'a')!.y, -200);
  s = run(s, { type: 'duplicateElement' });
  const copies = find(s, 'b1').elements.slice(2);
  assert.ok(copies.every((e) => e.x === 2600));
});

test('Fase C2: setElementsOrder, toggleHidden, toggleLocked each push 1 undo step and validate permutations', () => {
  const e1 = el('e1', { zIndex: 1, text: 'Awal' });
  const e2 = el('e2', { zIndex: 2 });
  const f1 = el('f1', { positionMode: 'flow' });
  const f2 = el('f2', { positionMode: 'flow' });
  let s = c1State([e1, f1, e2, f2]);

  // No-op order pushes 0 history
  s = run(s, { type: 'setElementsOrder', blockId: 'b1', elements: find(s, 'b1').elements });
  assert.strictEqual(s.past.length, 0);

  // Invalid permutation (missing an element) is ignored
  s = run(s, { type: 'setElementsOrder', blockId: 'b1', elements: [e1, f1, e2] });
  assert.strictEqual(s.past.length, 0);

  // Valid reorder (e.g. reorderFlow + reorderFree output) pushes 1 undo step
  const reordered = [{ ...e1, zIndex: 2 }, f2, { ...e2, zIndex: 1 }, f1];
  s = run(s, { type: 'setElementsOrder', blockId: 'b1', elements: reordered });
  assert.strictEqual(s.past.length, 1);
  assert.deepStrictEqual(find(s, 'b1').elements.map((e) => e.id), ['e1', 'f2', 'e2', 'f1']);
  assert.strictEqual(elOf(s, 'e1')!.zIndex, 2);

  // toggleHidden works with or without blockId and pushes 1 undo step
  s = run(s, { type: 'toggleHidden', elementId: 'e2' });
  assert.strictEqual(s.past.length, 2);
  assert.strictEqual(elOf(s, 'e2')!.hidden, true);
  s = run(s, { type: 'toggleHidden', blockId: 'b1', elementId: 'e2' });
  assert.strictEqual(s.past.length, 3);
  assert.strictEqual(elOf(s, 'e2')!.hidden, false);

  // toggleLocked blocks preview move/resize/nudge while keeping text & style editable, in 1 undo step
  s = run(s, { type: 'toggleLocked', elementId: 'e1' });
  assert.strictEqual(s.past.length, 4);
  assert.strictEqual(elOf(s, 'e1')!.locked, true);

  // Preview bridge move/resize rejected on locked element
  s = run(
    s,
    previewTransformAction('b1', 'e1', { x: 220, y: 180, width: 260 }),
    { type: 'selectElement', blockId: 'b1', elementId: 'e1' },
    { type: 'nudge', dx: 15, dy: 15 },
  );
  assert.strictEqual(elOf(s, 'e1')!.x, 10);
  assert.strictEqual(elOf(s, 'e1')!.width, 100);
  assert.strictEqual(s.past.length, 4);

  // Content & style edits still succeed on locked element
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'e1', patch: { text: 'Diubah saat terkunci', color: '#123456' } });
  assert.strictEqual(elOf(s, 'e1')!.text, 'Diubah saat terkunci');
  assert.strictEqual(elOf(s, 'e1')!.color, '#123456');
  assert.strictEqual(s.past.length, 5);

  // Undo restores step-by-step cleanly (back to initial unlocked undefined)
  s = run(s, { type: 'undo' });
  assert.strictEqual(elOf(s, 'e1')!.text, 'Awal');
  s = run(s, { type: 'undo' });
  assert.strictEqual(Boolean(elOf(s, 'e1')!.locked), false);

  // Toggling lock on then off explicitly sets locked=false
  s = run(s, { type: 'toggleLocked', blockId: 'b1', elementId: 'e1' });
  assert.strictEqual(elOf(s, 'e1')!.locked, true);
  s = run(s, { type: 'toggleLocked', blockId: 'b1', elementId: 'e1' });
  assert.strictEqual(elOf(s, 'e1')!.locked, false);

  // Targeted removeElement by id removes unselected row and respects eventDetails protection
  s = run(s, { type: 'removeElement', blockId: 'b1', elementId: 'f2' });
  assert.ok(!elOf(s, 'f2'));
  assert.strictEqual(s.selectedElementId, 'e1');
});

test('review I3: updateElement/updateElements drop geometry patches for a locked element, content still applies', () => {
  let s = c1State([el('lk', { locked: true, rotation: 5 }), el('free')]);
  // Pure geometry patch on a locked element: no change, no undo step.
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'lk', patch: { x: 200, y: 90, width: 300, heightPx: 80, rotation: 45, flipX: true, flipY: true } });
  assert.strictEqual(s.past.length, 0);
  assert.strictEqual(elOf(s, 'lk')!.x, 10);
  assert.strictEqual(elOf(s, 'lk')!.rotation, 5);
  // Mixed patch keeps the content part.
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'lk', patch: { x: 200, color: '#112233', text: 'Halo' } });
  assert.strictEqual(s.past.length, 1);
  assert.strictEqual(elOf(s, 'lk')!.x, 10);
  assert.strictEqual(elOf(s, 'lk')!.color, '#112233');
  assert.strictEqual(elOf(s, 'lk')!.text, 'Halo');
  // Batch (align / paste style): the locked one is filtered, the unlocked one moves.
  s = run(s, {
    type: 'updateElements',
    blockId: 'b1',
    patches: [
      { elementId: 'lk', patch: { x: 0, y: 0 } },
      { elementId: 'free', patch: { x: 0, y: 0 } },
    ],
  });
  assert.strictEqual(s.past.length, 2);
  assert.strictEqual(elOf(s, 'lk')!.x, 10);
  assert.strictEqual(elOf(s, 'free')!.x, 0);
  // Batch where only locked geometry remains is a no-op.
  s = run(s, { type: 'updateElements', blockId: 'b1', patches: [{ elementId: 'lk', patch: { width: 10 } }] });
  assert.strictEqual(s.past.length, 2);
  // A patch that unlocks in the same step may move it.
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'lk', patch: { locked: false, x: 33 } });
  assert.strictEqual(elOf(s, 'lk')!.x, 33);
});

test('review M2: the required eventDetails widget cannot be hidden, but an already hidden one can be shown', () => {
  const ev = el('w', { kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow' });
  let s = c1State([ev, el('t')]);
  s = run(s, { type: 'toggleHidden', blockId: 'b1', elementId: 'w' });
  assert.strictEqual(Boolean(elOf(s, 'w')!.hidden), false);
  assert.strictEqual(s.past.length, 0);
  let h = c1State([{ ...ev, hidden: true }]);
  h = run(h, { type: 'toggleHidden', blockId: 'b1', elementId: 'w' });
  assert.strictEqual(elOf(h, 'w')!.hidden, false);
  assert.strictEqual(h.past.length, 1);
});

test('review M9: targeted removeElement refuses eventDetails, dissolves a 1-member group, trims the selection, ignores unknown ids, deletes hidden', () => {
  const ev = el('w', { kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow' });
  let s = c1State([ev, el('a', { groupId: 'g' }), el('b', { groupId: 'g' }), el('c'), el('hid', { hidden: true })]);

  s = run(s, { type: 'removeElement', blockId: 'b1', elementId: 'w' });
  assert.ok(elOf(s, 'w'));
  assert.strictEqual(s.past.length, 0);

  s = run(s, { type: 'removeElement', blockId: 'nope', elementId: 'a' }, { type: 'removeElement', blockId: 'b1', elementId: 'nope' });
  assert.strictEqual(s.past.length, 0);

  s = run(s, { type: 'selectElements', blockId: 'b1', elementIds: ['a', 'c'] });
  s = run(s, { type: 'removeElement', blockId: 'b1', elementId: 'a' });
  assert.ok(!elOf(s, 'a'));
  assert.strictEqual(elOf(s, 'b')!.groupId, undefined);
  assert.deepStrictEqual(s.selectedElementIds, ['c']);
  assert.strictEqual(s.past.length, 1);

  s = run(s, { type: 'removeElement', blockId: 'b1', elementId: 'hid' });
  assert.ok(!elOf(s, 'hid'));
  assert.strictEqual(s.past.length, 2);
});

test('addBlock(popup) is refused at 5 popups and appends popups after every other block (Fase D2)', async () => {
  const { addBlockAllowed } = await import('./studio-reducer');
  let s = base();
  for (let i = 0; i < 5; i++) s = run(s, { type: 'addBlock', kind: 'popup', afterBlockId: 'cover' });
  const popups = () => s.snapshot.config.blocks!.filter((b) => b.kind === 'popup');
  assert.strictEqual(popups().length, 5);
  // Every popup sits after the flow blocks, whatever block was selected.
  assert.deepStrictEqual(ids(s).slice(0, 3), ['cover', 'ev', 'b1']);
  assert.strictEqual(addBlockAllowed(s.snapshot.config, 'popup'), false);
  assert.strictEqual(addBlockAllowed(s.snapshot.config, 'custom'), true);
  const past = s.past.length;
  s = run(s, { type: 'addBlock', kind: 'popup' });
  assert.strictEqual(popups().length, 5);
  assert.strictEqual(s.past.length, past);
});

test('a popup block cannot be hidden (Fase D2)', () => {
  let s = run(base(), { type: 'addBlock', kind: 'popup' });
  const pid = s.selectedBlockId!;
  s = run(s, { type: 'updateBlock', blockId: pid, patch: { hidden: true } });
  assert.strictEqual(Boolean(find(s, pid).hidden), false);
});

test('duplicateElement remaps toggle targets inside the copied set, single and multi (Fase D2)', () => {
  const tog = (id: string, targetIds: string[]) => el(id, { kind: 'button', interaction: { action: 'toggleElements', targetIds } });
  // Single: a self-targeting toggler points at its own copy.
  let s = c1State([tog('t', ['t', 'far'])]);
  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 't' }, { type: 'duplicateElement' });
  const single = find(s, 'b1').elements[1]!;
  assert.deepStrictEqual(single.interaction?.targetIds, [single.id, 'far']);
  assert.deepStrictEqual(elOf(s, 't')!.interaction?.targetIds, ['t', 'far']);

  // Multi: targets inside the selection map to the copies, startHidden survives, others keep ids.
  let m = c1State([el('msg', { startHidden: true }), tog('t2', ['msg', 'far'])]);
  m = run(m, { type: 'selectElements', blockId: 'b1', elementIds: ['msg', 't2'] }, { type: 'duplicateElement' });
  const [cMsg, cTog] = find(m, 'b1').elements.slice(2);
  assert.strictEqual(cMsg!.startHidden, true);
  assert.deepStrictEqual(cTog!.interaction?.targetIds, [cMsg!.id, 'far']);
});

test('multi-duplicate keeps text style fields (Fase E1)', () => {
  const style = { letterSpacingPx: 2.5, lineHeight: 1.8, textShadowColor: '#00000080', textShadowBlur: 12 } as const;
  const config = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [blk('b1', 'custom', [el('e1', style), el('e2', style)])],
  } as unknown as TemplateConfigV1;
  let s = createStudioState({ name: 'T', config });
  s = run(s, { type: 'selectElement', blockId: 'b1', elementId: 'e1' });
  s = { ...s, selectedElementIds: ['e1', 'e2'] };
  s = run(s, { type: 'duplicateElement' });
  const els = find(s, 'b1').elements;
  assert.strictEqual(els.length, 4);
  for (const copy of els.filter((e) => e.id !== 'e1' && e.id !== 'e2')) {
    for (const [k, v] of Object.entries(style)) {
      assert.strictEqual((copy as unknown as Record<string, unknown>)[k], v, k);
    }
  }
});

// Fase E3: Detail Acara is deletable on revision 2 only.
function e3Config(revision: 1 | 2 | undefined, withWidget = true): TemplateConfigV1 {
  const w = el('w', { kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow' });
  return {
    version: 1,
    layoutMode: 'blocks',
    ...(revision ? { renderRevision: revision } : {}),
    theme: { primaryColor: '#111111', secondaryColor: '#222222', backgroundColor: '#ffffff', textColor: '#000000' },
    blocks: [blk('cover', 'cover', [el('c1')]), blk('ev', 'eventDetails', withWidget ? [w, el('t')] : []), blk('b1', 'custom', [el('e1')])],
  } as unknown as TemplateConfigV1;
}
const e3State = (revision: 1 | 2 | undefined, withWidget = true) =>
  createStudioState({ name: 'T', config: e3Config(revision, withWidget) });

test('canRemoveElement: the eventDetails widget needs the optional flag', () => {
  const w = { kind: 'widget' as const, widgetKey: 'eventDetails' as const };
  assert.strictEqual(canRemoveElement(w), false);
  assert.strictEqual(canRemoveElement(w, false), false);
  assert.strictEqual(canRemoveElement(w, true), true);
  assert.strictEqual(canRemoveElement({ kind: 'text' }), true);
});

test('rev 2: removeBlock eventDetails undo/redo', () => {
  let s = run(e3State(2), { type: 'removeBlock', blockId: 'ev' });
  assert.deepStrictEqual(ids(s), ['cover', 'b1']);
  assert.strictEqual(s.past.length, 1);
  s = run(s, { type: 'undo' });
  assert.deepStrictEqual(ids(s), ['cover', 'ev', 'b1']);
  assert.deepStrictEqual(find(s, 'ev').elements.map((e) => e.id), ['w', 't']);
  s = run(s, { type: 'redo' });
  assert.deepStrictEqual(ids(s), ['cover', 'b1']);
});

test('rev 2: delete and re-add Detail Acara block seeds the widget', () => {
  let s = run(e3State(2), { type: 'removeBlock', blockId: 'ev' });
  assert.strictEqual(addBlockAllowed(s.snapshot.config, 'eventDetails'), true);
  const before = s.past.length;
  s = run(s, { type: 'addBlock', kind: 'eventDetails' });
  assert.strictEqual(s.past.length, before + 1);
  const added = s.snapshot.config.blocks!.filter((b) => b.kind === 'eventDetails');
  assert.strictEqual(added.length, 1);
  assert.strictEqual(added[0]!.elements.length, 1);
  const [w] = added[0]!.elements;
  assert.deepStrictEqual([w!.kind, w!.widgetKey, w!.positionMode], ['widget', 'eventDetails', 'flow']);
  assert.strictEqual(addBlockAllowed(s.snapshot.config, 'eventDetails'), false);
});

test('rev 2: re-added block stays empty when the widget lives elsewhere', () => {
  const config = e3Config(2, false);
  config.blocks![2]!.elements.push(el('w', { kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow' }));
  let s = createStudioState({ name: 'T', config });
  s = run(s, { type: 'removeBlock', blockId: 'ev' }, { type: 'addBlock', kind: 'eventDetails' });
  const added = s.snapshot.config.blocks!.find((b) => b.kind === 'eventDetails')!;
  assert.deepStrictEqual(added.elements, []);
});

test('rev 2: eventDetails widget can be removed (single, targeted, multi) and hidden', () => {
  let s = run(e3State(2), { type: 'selectElement', blockId: 'ev', elementId: 'w' }, { type: 'removeElement' });
  assert.deepStrictEqual(find(s, 'ev').elements.map((e) => e.id), ['t']);
  s = run(e3State(2), { type: 'removeElement', blockId: 'ev', elementId: 'w' });
  assert.deepStrictEqual(find(s, 'ev').elements.map((e) => e.id), ['t']);
  const free = e3Config(2);
  free.blocks![1]!.elements[0] = el('w', { kind: 'widget', widgetKey: 'eventDetails' });
  s = run(createStudioState({ name: 'T', config: free }), { type: 'selectElements', blockId: 'ev', elementIds: ['w', 't'] }, { type: 'removeElement' });
  assert.deepStrictEqual(find(s, 'ev').elements, []);
  s = run(e3State(2), { type: 'toggleHidden', blockId: 'ev', elementId: 'w' });
  assert.strictEqual(find(s, 'ev').elements[0]!.hidden, true);
  s = run(s, { type: 'undo' });
  assert.ok(!find(s, 'ev').elements[0]!.hidden);
});

test('rev 1 keeps Detail Acara protected', () => {
  for (const rev of [undefined, 1] as const) {
    const s0 = e3State(rev);
    const config = s0.snapshot.config;
    const s = run(
      s0,
      { type: 'removeBlock', blockId: 'ev' },
      { type: 'removeElement', blockId: 'ev', elementId: 'w' },
      { type: 'toggleHidden', blockId: 'ev', elementId: 'w' },
      { type: 'updateBlock', blockId: 'ev', patch: { hidden: true } },
    );
    assert.strictEqual(s.snapshot.config.blocks!.length, 3);
    assert.strictEqual(find(s, 'ev').elements.length, 2);
    assert.ok(!find(s, 'ev').elements[0]!.hidden);
    assert.ok(!find(s, 'ev').hidden);
    assert.strictEqual(s.past.length, 0);
    assert.strictEqual(config, s0.snapshot.config);
  }
  const noDetails = createStudioState({
    name: 'T',
    config: { ...e3Config(1), blocks: e3Config(1).blocks!.filter((b) => b.id !== 'ev') },
  });
  const s = run(noDetails, { type: 'addBlock', kind: 'eventDetails' });
  assert.deepStrictEqual(s.snapshot.config.blocks!.find((b) => b.kind === 'eventDetails')!.elements, []);
});

// ── Music button size stays 24..96 (Fase D3 fix wave) ──

function withMusic(): StudioState {
  const music = el('m1', { kind: 'musicToggle', width: 48, musicDock: 'inline', musicShape: 'circle' });
  const config = {
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    blocks: [blk('cover', 'cover'), blk('b1', 'custom', [music, el('t1', { width: 100 })])],
  } as unknown as TemplateConfigV1;
  return createStudioState({ name: 'T', config });
}
const widthOf = (s: StudioState, id: string) => find(s, 'b1').elements.find((e) => e.id === id)!.width;

test('canvas resize of a music button is clamped to 24..96 (single and multi transform)', () => {
  let s = withMusic();
  s = run(s, previewTransformAction('b1', 'm1', { width: 150 }));
  assert.strictEqual(widthOf(s, 'm1'), 96);
  s = run(s, previewTransformAction('b1', 'm1', { width: 5 }));
  assert.strictEqual(widthOf(s, 'm1'), 24);
  s = run(s, { type: 'updateElements', blockId: 'b1', fromPreview: true, patches: [{ elementId: 'm1', patch: { width: 400 } }, { elementId: 't1', patch: { width: 400 } }] });
  assert.strictEqual(widthOf(s, 'm1'), 96);
  assert.strictEqual(widthOf(s, 't1'), 400);
});

test('an inspector width patch of a music button is clamped too, other kinds untouched', () => {
  let s = withMusic();
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'm1', patch: { width: 200 } });
  assert.strictEqual(widthOf(s, 'm1'), 96);
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 'm1', patch: { width: 60 } });
  assert.strictEqual(widthOf(s, 'm1'), 60);
  s = run(s, { type: 'updateElement', blockId: 'b1', elementId: 't1', patch: { width: 500 } });
  assert.strictEqual(widthOf(s, 't1'), 500);
});
