import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESTIMATED_ELEMENT_HEIGHT_PX,
  clampGroupDelta,
  elementHeightPx,
  groupDropTransforms,
  resolveMovingElements,
  type DragElement,
} from './group-drag';

const el = (id: string, over: Partial<DragElement> = {}): DragElement => ({
  id,
  positionMode: 'free',
  locked: false,
  hidden: false,
  x: 0,
  y: 0,
  width: 100,
  heightPx: 50,
  ...over,
});

test('group-drag: pressing an unselected group member moves the whole group (I1)', () => {
  const a = el('a', { groupId: 'g1' });
  const b = el('b', { groupId: 'g1', x: 200 });
  const c = el('c');
  const moving = resolveMovingElements([a, b, c], a, [], { shiftKey: false, isSelected: false });
  assert.deepEqual(moving.map((e) => e.id), ['a', 'b']);
});

test('group-drag: group members that are locked, hidden or flow stay put', () => {
  const a = el('a', { groupId: 'g1' });
  const b = el('b', { groupId: 'g1', locked: true });
  const c = el('c', { groupId: 'g1', hidden: true });
  const d = el('d', { groupId: 'g1', positionMode: 'flow' });
  const e = el('e', { groupId: 'g1' });
  const moving = resolveMovingElements([a, b, c, d, e], a, [], { shiftKey: false, isSelected: false });
  assert.deepEqual(moving.map((m) => m.id), ['a', 'e']);
});

test('group-drag: shift-press and a member-only selection move just the element', () => {
  const a = el('a', { groupId: 'g1' });
  const b = el('b', { groupId: 'g1' });
  assert.deepEqual(
    resolveMovingElements([a, b], a, [], { shiftKey: true, isSelected: false }).map((e) => e.id),
    ['a'],
  );
  // Double-click entered the group: only `a` is selected.
  assert.deepEqual(
    resolveMovingElements([a, b], a, ['a'], { shiftKey: false, isSelected: true }).map((e) => e.id),
    ['a'],
  );
});

test('group-drag: an existing multi-selection moves its free unlocked members', () => {
  const a = el('a');
  const b = el('b');
  const c = el('c', { locked: true });
  const d = el('d');
  const moving = resolveMovingElements([a, b, c, d], a, ['a', 'b', 'c'], { shiftKey: false, isSelected: true });
  assert.deepEqual(moving.map((e) => e.id), ['a', 'b']);
});

test('group-drag: the delta is clamped once on the combined box so offsets survive (I2)', () => {
  // Two members 200 px apart; dragging far right must stop when the group's left edge hits 390-24.
  const rects = [
    { x: 0, y: 0, width: 100, height: 50 },
    { x: 200, y: 0, width: 100, height: 50 },
  ];
  const d = clampGroupDelta(rects, 1000, 0, 390, 600);
  assert.equal(d.dx, 366);
  assert.equal(d.dy, 0);
  // Upwards: the group's bottom keeps 24 px visible.
  const up = clampGroupDelta(rects, 0, -1000, 390, 600);
  assert.equal(up.dy, -26);
  // Auto block: no lower bound from the block.
  const down = clampGroupDelta(rects, 0, 5000, 390, null);
  assert.equal(down.dy, 2600);
});

test('group-drag: drop writes the same delta and one shared anchor to every member (I2)', () => {
  const a = el('a', { x: 10, y: 250, heightPx: 40 });
  const b = el('b', { x: 50, y: 300, heightPx: 40 });
  const heights = new Map([
    ['a', 40],
    ['b', 40],
  ]);
  const out = groupDropTransforms([a, b], heights, 5, 7, 1200);
  assert.deepEqual(out, [
    { elementId: 'a', patch: { x: 15, y: 257, anchorY: 'top' } },
    { elementId: 'b', patch: { x: 55, y: 307, anchorY: 'top' } },
  ]);
  // A group straddling the 1/3 line gets one anchor from the combined centre.
  const c = el('c', { y: 200, heightPx: 40 });
  const d2 = el('d', { y: 300, heightPx: 200 });
  const straddle = groupDropTransforms([c, d2], new Map(), 0, 0, 844);
  const anchors = new Set(straddle.map((t) => t.patch.anchorY));
  assert.equal(anchors.size, 1);
  assert.deepEqual([...anchors], ['center']);
});

test('group-drag: element height uses heightPx, then the measured DOM height, then the estimate (I6)', () => {
  assert.equal(elementHeightPx(el('a', { heightPx: 80 }), 33), 80);
  assert.equal(elementHeightPx(el('a', { heightPx: undefined }), 33.4), 33.4);
  assert.equal(elementHeightPx(el('a', { heightPx: undefined }), 0), ESTIMATED_ELEMENT_HEIGHT_PX);
  assert.equal(elementHeightPx(el('a', { heightPx: undefined }), undefined), ESTIMATED_ELEMENT_HEIGHT_PX);
});
