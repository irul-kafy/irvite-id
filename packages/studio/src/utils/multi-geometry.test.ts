import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement } from './template-studio-model';
import {
  elementsInMarquee,
  alignElements,
  distributeElements,
  elementBoxRect,
} from './multi-geometry';
import { rotatedBounds } from './snap-geometry';

const mk = (overrides: Partial<CanvasElement> & { id: string }): CanvasElement => ({
  kind: 'shape',
  label: overrides.id,
  scope: 'page',
  positionMode: 'free',
  x: 0,
  y: 0,
  width: 100,
  heightPx: 60,
  zIndex: 1,
  opacity: 1,
  rotation: 0,
  ...overrides,
});

test('elementsInMarquee: picks intersecting free visible elements, ignores flow and hidden', () => {
  const els: CanvasElement[] = [
    mk({ id: 'free-in', x: 50, y: 50, width: 80, heightPx: 40 }),
    mk({ id: 'free-out', x: 250, y: 250, width: 80, heightPx: 40 }),
    mk({ id: 'flow-in', positionMode: 'flow', x: 0, y: 0, width: 390, heightPx: 100 }),
    mk({ id: 'hidden-in', hidden: true, x: 60, y: 60, width: 50, heightPx: 50 }),
    // 100x100 rotated 45deg at x=120, y=120 -> center (170,170), half-AABB ~70.71 -> left ~99.3, top ~99.3
    mk({ id: 'rot45', x: 120, y: 120, width: 100, heightPx: 100, rotation: 45 }),
  ];

  const picked = elementsInMarquee(els, { x: 40, y: 40, width: 65, height: 65 });
  // Marquee covers [40..105] x [40..105]: hits 'free-in' and rotated 'rot45' corner (99.3 < 105), excludes flow/hidden/out
  assert.deepStrictEqual(picked, ['free-in', 'rot45']);
});

test('alignElements: single element aligns to frame in all 6 directions', () => {
  const el = mk({ id: 'a', x: 80, y: 100, width: 100, heightPx: 60 });
  const frame = { width: 390, height: 600 };

  assert.strictEqual(alignElements([el], 'left', frame)[0]!.patch.x, 0);
  assert.strictEqual(alignElements([el], 'centerX', frame)[0]!.patch.x, 145);
  assert.strictEqual(alignElements([el], 'right', frame)[0]!.patch.x, 290);
  assert.strictEqual(alignElements([el], 'top', frame)[0]!.patch.y, 0);
  assert.strictEqual(alignElements([el], 'centerY', frame)[0]!.patch.y, 270);
  assert.strictEqual(alignElements([el], 'bottom', frame)[0]!.patch.y, 540);
});

test('alignElements: 2+ elements align to combined selection AABB and ignore flow/locked', () => {
  const a = mk({ id: 'a', x: 30, y: 40, width: 80, heightPx: 40 }); // right=110, bottom=80
  const b = mk({ id: 'b', x: 150, y: 120, width: 100, heightPx: 60 }); // right=250, bottom=180
  const locked = mk({ id: 'locked', x: 0, y: 0, width: 50, heightPx: 50, locked: true });
  const flow = mk({ id: 'flow', positionMode: 'flow', x: 0, y: 0, width: 390, heightPx: 50 });
  const frame = { width: 390, height: 600 };

  const leftPatches = alignElements([a, b, locked, flow], 'left', frame);
  assert.deepStrictEqual(
    leftPatches.map((p) => [p.id, p.patch.x]),
    [['b', 30]],
  );

  const rightPatches = alignElements([a, b, locked, flow], 'right', frame);
  assert.deepStrictEqual(
    rightPatches.map((p) => [p.id, p.patch.x]),
    [['a', 170]],
  );

  const centerYPatches = alignElements([a, b], 'centerY', frame);
  // combined top=40, bottom=180 -> centerY=110
  // a: height 40 -> y=90; b: height 60 -> y=80
  assert.deepStrictEqual(
    centerYPatches.map((p) => [p.id, p.patch.y]),
    [['a', 90], ['b', 80]],
  );
});

test('alignElements: rotated 45deg and 90deg elements align by visual AABB edges', () => {
  const frame = { width: 390, height: 600 };
  const rot90 = mk({ id: 'r90', x: 100, y: 100, width: 100, heightPx: 40, rotation: 90 });
  const [patch] = alignElements([rot90], 'left', frame);
  const after = rotatedBounds(elementBoxRect({ ...rot90, ...patch!.patch }));
  assert.ok(Math.abs(after.left - 0) <= 0.6, `expected visual left ~0, got ${after.left}`);

  const rot45 = mk({ id: 'r45', x: 120, y: 100, width: 100, heightPx: 100, rotation: 45 });
  const [patch45] = alignElements([rot45], 'right', frame);
  const after45 = rotatedBounds(elementBoxRect({ ...rot45, ...patch45!.patch }));
  assert.ok(Math.abs(after45.right - 390) <= 0.6, `expected visual right ~390, got ${after45.right}`);
});

test('distributeElements: evenly distributes 3+ elements horizontally and vertically, <3 is no-op', () => {
  const a = mk({ id: 'a', x: 20, y: 20, width: 40, heightPx: 40 }); // right 60, bottom 60
  const b = mk({ id: 'b', x: 70, y: 80, width: 60, heightPx: 40 }); // width 60
  const c = mk({ id: 'c', x: 260, y: 240, width: 40, heightPx: 60 }); // right 300, bottom 300

  assert.deepStrictEqual(distributeElements([a, b], 'horizontal'), []);

  // Horizontal: total span [20..300] = 280; total widths = 40+60+40 = 140; gap = 140 / 2 = 70
  // a stays at 20 (right 60), b moves to 60 + 70 = 130 (right 190), c stays at 260 (190+70=260)
  const hPatches = distributeElements([c, a, b], 'horizontal');
  assert.deepStrictEqual(
    hPatches.map((p) => [p.id, p.patch.x]),
    [['b', 130]],
  );

  // Vertical: total span [20..300] = 280; total heights = 40+40+60 = 140; gap = 70
  // a stays at 20 (bottom 60), b moves to 60 + 70 = 130 (bottom 170), c stays at 240 (170+70=240)
  const vPatches = distributeElements([c, a, b], 'vertical');
  assert.deepStrictEqual(
    vPatches.map((p) => [p.id, p.patch.y]),
    [['b', 130]],
  );
});

test('review M8: hidden elements are left out of align and distribute', () => {
  const els = [
    mk({ id: 'a', x: 10, y: 0 }),
    mk({ id: 'b', x: 200, y: 0 }),
    mk({ id: 'hid', x: 120, y: 0, hidden: true }),
  ];
  const aligned = alignElements(els, 'left', { width: 390, height: 600 });
  assert.ok(!aligned.some((p) => p.id === 'hid'));
  assert.ok(aligned.some((p) => p.id === 'b'));
  // Only 2 visible elements: distribute needs 3, so nothing moves (the hidden one does not count).
  assert.deepStrictEqual(distributeElements(els, 'horizontal'), []);
});

test('text fallback height uses lineHeight (Fase E1)', () => {
  const t = mk({ id: 't', kind: 'text', heightPx: undefined, fontSizePx: 20 });
  assert.strictEqual(elementBoxRect(t).height, 28);
  assert.strictEqual(elementBoxRect({ ...t, lineHeight: 2 }).height, 40);
});
