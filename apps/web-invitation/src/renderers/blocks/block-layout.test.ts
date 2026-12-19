import test from 'node:test';
import assert from 'node:assert';
import type { NormalizedBlock, NormalizedBlockElement } from '../../utils/config-normalizer';
import {
  autoDesignHeightPx,
  blockHeightPx,
  columnWidth,
  freeElementBox,
  layoutScale,
  popupViewport,
} from './block-layout';

function el(over: Partial<NormalizedBlockElement>): NormalizedBlockElement {
  return {
    x: 20,
    y: 40,
    width: 100,
    anchorY: 'top',
    positionMode: 'free',
    hidden: false,
    marginTopPx: 0,
    marginBottomPx: 0,
    ...over,
  } as NormalizedBlockElement;
}

function block(height: NormalizedBlock['height'], elements: NormalizedBlockElement[] = []): NormalizedBlock {
  return { id: 'b1', kind: 'custom', label: 'B', hidden: false, height, elements };
}

const VIEWPORTS: Array<[number, number]> = [
  [360, 640],
  [390, 844],
  [430, 932],
];

test('columnWidth caps at 480 and scale is width/390', () => {
  assert.strictEqual(columnWidth(1440), 480);
  assert.strictEqual(columnWidth(360), 360);
  assert.ok(Math.abs(layoutScale(columnWidth(1440)) - 1.2308) < 0.0001);
  assert.strictEqual(layoutScale(390), 1);
});

test('bottom-anchored element at y=780 stays inside a screen block on all phones', () => {
  const elementHeight = 60;
  for (const [w, h] of VIEWPORTS) {
    const scale = layoutScale(columnWidth(w));
    const b = block({ mode: 'screen' });
    const blockH = blockHeightPx(b, { columnWidthPx: columnWidth(w), viewportHeightPx: h, flowHeightPx: 0 });
    assert.strictEqual(blockH, h);
    const box = freeElementBox(el({ y: 780, anchorY: 'bottom' }), {
      scale,
      blockHeightPx: blockH,
      designHeightPx: 844,
    });
    assert.ok(box.top >= 0, `top>=0 at ${w}x${h}, got ${box.top}`);
    assert.ok(box.top + elementHeight * scale <= blockH, `bottom inside at ${w}x${h}`);
  }
});

test('top-anchored y=40 -> top = 40*scale; left/width scale', () => {
  for (const [w, h] of VIEWPORTS) {
    const scale = layoutScale(columnWidth(w));
    const box = freeElementBox(el({ x: 10, y: 40, width: 200 }), { scale, blockHeightPx: h, designHeightPx: 844 });
    assert.strictEqual(box.top, 40 * scale);
    assert.strictEqual(box.left, 10 * scale);
    assert.strictEqual(box.width, 200 * scale);
  }
});

test('center-anchored y=422 -> top ~ blockHeight/2', () => {
  for (const [w, h] of VIEWPORTS) {
    const scale = layoutScale(columnWidth(w));
    const box = freeElementBox(el({ y: 422, anchorY: 'center' }), { scale, blockHeightPx: h, designHeightPx: 844 });
    assert.ok(Math.abs(box.top - h / 2) < 0.001);
  }
});

test('fixed block height scales px', () => {
  const b = block({ mode: 'fixed', px: 500 });
  assert.strictEqual(blockHeightPx(b, { columnWidthPx: 480, viewportHeightPx: 900, flowHeightPx: 0 }), 500 * (480 / 390));
});

test('auto block: flow 300 and free element y=500,h=100 -> 600*scale', () => {
  const b = block({ mode: 'auto' }, [el({ y: 500, heightPx: 100 })]);
  const scale = layoutScale(390);
  assert.strictEqual(blockHeightPx(b, { columnWidthPx: 390, viewportHeightPx: 844, flowHeightPx: 300 }), 600 * scale);
  assert.strictEqual(autoDesignHeightPx(b), 600);
});

test('auto block ignores hidden and non-free elements; min 120; default height 60', () => {
  const b = block({ mode: 'auto' }, [
    el({ y: 900, hidden: true }),
    el({ y: 900, positionMode: 'flow' }),
  ]);
  assert.strictEqual(autoDesignHeightPx(b), 120);
  const c = block({ mode: 'auto' }, [el({ y: 200 })]);
  assert.strictEqual(autoDesignHeightPx(c), 260);
  assert.strictEqual(blockHeightPx(b, { columnWidthPx: 390, viewportHeightPx: 844, flowHeightPx: 50 }), 120);
});

test('auto block with minPx: height and anchor use the minimum when content is shorter', () => {
  const b = block({ mode: 'auto', minPx: 380 }, [el({ y: 120, heightPx: 200 })]);
  assert.strictEqual(autoDesignHeightPx(b), 380);
  const scale = layoutScale(390);
  assert.strictEqual(blockHeightPx(b, { columnWidthPx: 390, viewportHeightPx: 844, flowHeightPx: 100 }), 380 * scale);
  // Taller content still wins.
  assert.strictEqual(blockHeightPx(b, { columnWidthPx: 390, viewportHeightPx: 844, flowHeightPx: 500 }), 500);
  const taller = block({ mode: 'auto', minPx: 380 }, [el({ y: 400, heightPx: 100 })]);
  assert.strictEqual(autoDesignHeightPx(taller), 500);
});

test('popupViewport: popup content lays out at the card width (12px margin each side, at most 480)', () => {
  assert.deepStrictEqual(popupViewport({ width: 390, height: 844 }), { width: 366, height: 844 });
  assert.deepStrictEqual(popupViewport({ width: 1280, height: 800 }), { width: 480, height: 800 });
  assert.strictEqual(popupViewport({ width: 10, height: 600 }).width, 1);
});
