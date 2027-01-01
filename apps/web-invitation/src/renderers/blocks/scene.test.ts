/* eslint-disable @typescript-eslint/no-explicit-any */
// Node test runner: stub CSS imports (only usable inside Next).
require.extensions['.css'] = (module: any) => {
  module.exports = {};
};

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeConfig, type NormalizedBlock } from '../../utils/config-normalizer';
import { parsePreviewMessage } from '../../preview/preview-protocol';
import { ENTER_EFFECT_IDS } from '../../utils/config-normalizer';
import {
  createPressHold,
  createTiltSource,
  idleTilt,
  nearestStop,
  needsTiltPermission,
  orientationTilt,
  sceneLengthPx,
  sceneProgress,
  smoothTowards,
} from './scene-motion';

let BlocksRenderer: typeof import('./BlocksRenderer').BlocksRenderer;
before(async () => {
  BlocksRenderer = (await import('./BlocksRenderer')).BlocksRenderer;
});

const SCENE = { screens: 8, horizonPct: 61.2, tilt: 40, holds: [{ from: 46, to: 58 }] };

const photo = (id: string, extra: Record<string, unknown> = {}) => ({
  id, kind: 'photoFrame', label: id, scope: 'page', positionMode: 'free',
  x: 0, y: 0, width: 390, heightPx: 844, zIndex: 1, opacity: 1, ...extra,
});

const config = (block: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  version: 1,
  theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
  sections: [],
  layoutMode: 'blocks',
  renderRevision: 2,
  blocks: [
    { id: 'cover', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
    { id: 'b', kind: 'custom', label: 'Panggung', height: { mode: 'screen' }, elements: [], ...block },
  ],
  ...extra,
});

const sceneBlockOf = (raw: Record<string, unknown>, extra?: Record<string, unknown>): NormalizedBlock =>
  normalizeConfig(config(raw, extra)).blocks![1]!;

function html(block: Record<string, unknown>, props: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    React.createElement(BlocksRenderer, {
      blocks: normalizeConfig(config(block)).blocks!,
      isOpened: true,
      renderRevision: 2,
      onOpenCover: () => {},
      renderElement: (el: { id: string }) => React.createElement('i', null, el.id),
      renderWidget: () => null,
      resolveImageAsset: () => undefined,
      themeBackground: '#fff',
      isPreview: false,
      selectedLayerId: null,
      selectedBlockId: null,
      scrollToBlockId: null,
      ...props,
    } as any),
  );
}

describe('scene config on the guest page', () => {
  it('keeps a valid scene and repairs broken numbers', () => {
    const b = sceneBlockOf({ scene: SCENE, elements: [photo('a', { scene: { at: 46, passAt: 63.5, from: 40 } })] });
    assert.deepEqual(b.scene, SCENE);
    assert.deepEqual(b.elements[0]!.scene, { at: 46, passAt: 63.5, from: 40 });
    const broken = sceneBlockOf({ scene: { screens: 'x', holds: 4 }, elements: [photo('a', { scene: { at: 50, passAt: 10 } })] });
    assert.deepEqual(broken.scene, { screens: 5, horizonPct: 50, tilt: 40 });
    assert.deepEqual(broken.elements[0]!.scene, { at: 50, passAt: 51 });
  });

  it('drops a scene where it cannot run, and depth without a scene', () => {
    const el = photo('a', { scene: { at: 0, passAt: 40 } });
    const cases: Array<[Record<string, unknown>, Record<string, unknown>?]> = [
      [{ scene: SCENE, elements: [el] }, { renderRevision: 1 }],
      [{ scene: SCENE, height: { mode: 'auto' }, elements: [el] }],
      [{ scene: SCENE, kind: 'popup', elements: [el] }],
      [{ elements: [el] }],
    ];
    for (const [raw, extra] of cases) {
      const b = sceneBlockOf(raw, extra);
      assert.ok(!('scene' in b) && b.elements.every((e) => !('scene' in e)), JSON.stringify(raw).slice(0, 60));
    }
    const flow = sceneBlockOf({ scene: SCENE, elements: [photo('a', { positionMode: 'flow', scene: { at: 0 } })] });
    assert.ok(flow.scene && !('scene' in flow.elements[0]!));
  });

  it('runs at most three scenes', () => {
    const blocks = ['a', 'b', 'c', 'd'].map((id) => ({ id, kind: 'custom', label: id, height: { mode: 'screen' }, scene: SCENE, elements: [] }));
    const out = normalizeConfig({ ...config({}), blocks }).blocks!;
    assert.equal(out.filter((b) => b.scene).length, 3);
  });
});

describe('scene markup', () => {
  const raw = {
    scene: SCENE,
    elements: [
      photo('jauh', { scene: { at: 0, passAt: 63.5 } }),
      photo('gerbang', { zIndex: 4, scene: { at: 46, passAt: 63.5 } }),
      photo('kartu', { kind: 'text', text: 'Halo', zIndex: 9, scene: { at: 50, from: 48 } }),
      photo('pintu', { scene: { at: 0, passAt: 63.5, open: { side: 'left', from: 46, to: 54 } } }),
      photo('tombol', { kind: 'button', text: 'Peta' }),
    ],
  };

  it('guests get a tall section with a stage that sticks to the screen, drawn at the start of the journey', () => {
    const out = html(raw);
    assert.match(out, new RegExp(`data-block-id="b"[^>]*style="height:${844 + 8 * 844}px"`));
    assert.match(out, /class="gt-scene gt-scene--live"[^>]*style="height:844px"/);
    const layer = (id: string) => out.match(new RegExp(`<div class="gt-scene-layer"[^>]*>(?=<div class="gt-free-el"[^>]*data-element-id="${id}")`))?.[0] ?? '';
    assert.match(layer('jauh'), /data-scene-k="1"/);
    const gate = Number(layer('gerbang').match(/data-scene-k="([\d.]+)"/)?.[1]);
    assert.ok(gate > 0.05 && gate < 0.2, String(gate));
    assert.match(layer('kartu'), /visibility:hidden/);
    assert.match(out, /class="gt-scene-door gt-scene-door--left"/);
  });

  it('pictures do not swallow taps meant for what is behind them; buttons stay pressable', () => {
    const out = html(raw);
    const passive = (id: string) => new RegExp(`<div class="gt-scene-layer"[^>]*data-passive[^>]*>(?=<div class="gt-free-el"[^>]*data-element-id="${id}")`).test(out);
    assert.equal(passive('jauh'), true);
    assert.equal(passive('tombol'), false);
    const css = readFileSync(path.join(__dirname, 'scene.css'), 'utf8');
    assert.match(css, /\.gt-scene--live \.gt-scene-layer\[data-passive\] \.gt-free-el\s*\{\s*pointer-events:\s*none/);
  });

  it('the studio edits one screen at the timeline position', () => {
    const at = (s: number) => html(raw, { isPreview: true, scenePoint: { blockId: 'b', at: s } });
    assert.match(at(0), /data-block-id="b"[^>]*style="height:844px"/);
    assert.doesNotMatch(at(0), /gt-scene--live/);
    const gate = at(46).match(/<div class="gt-scene-layer"[^>]*data-scene-k="([\d.]+)"[^>]*>(?=<div class="gt-free-el"[^>]*data-element-id="gerbang")/);
    assert.equal(gate?.[1], '1');
    // Coba plays the real page.
    assert.match(html(raw, { isPreview: true, interactionsLive: true }), /gt-scene--live/);
  });

  it('a block without a scene has no trace of it', () => {
    assert.doesNotMatch(html({ elements: [photo('a')] }), /gt-scene/);
  });
});

describe('scene motion helpers', () => {
  it('progress only depends on how far the section has been scrolled, not on the address bar', () => {
    const length = sceneLengthPx(8, 1);
    assert.equal(length, 8 * 844);
    assert.equal(sceneProgress(0, length), 0);
    assert.equal(sceneProgress(300, length), 0);
    assert.equal(sceneProgress(-length / 2, length), 50);
    assert.equal(sceneProgress(-length * 2, length), 100);
  });

  it('smoothing reaches the target at the same speed on 60 and 120 Hz screens, and lands exactly', () => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < 6; i++) a = smoothTowards(a, 10, 1000 / 60);
    for (let i = 0; i < 12; i++) b = smoothTowards(b, 10, 1000 / 120);
    assert.ok(Math.abs(a - b) < 1e-9);
    assert.equal(smoothTowards(9.9995, 10, 16), 10);
    assert.ok(smoothTowards(0, 10, 5000) <= 10);
  });

  it('without motion the nearest stop is shown', () => {
    assert.equal(nearestStop([0, 52, 100], 20), 0);
    assert.equal(nearestStop([0, 52, 100], 30), 52);
    assert.equal(nearestStop([0, 52, 100], 99), 100);
  });

  it('does not ask for a sensor the surrounding page does not share', () => {
    const heard: string[] = [];
    const win = (allowed: boolean) =>
      ({
        document: { featurePolicy: { allowsFeature: () => allowed } },
        addEventListener: (type: string) => heard.push(type),
        removeEventListener: () => undefined,
      }) as unknown as Window;
    createTiltSource(win(false));
    assert.deepEqual(heard.splice(0), ['pointermove']);
    createTiltSource(win(true));
    assert.deepEqual(heard, ['deviceorientation', 'pointermove']);
  });

  it('phone tilt is measured from how the guest holds it, and stays in range', () => {
    const first = orientationTilt(null, 12, 50);
    assert.deepEqual([first.x, first.y], [0, 0]);
    const right = orientationTilt(first.base, 22, 50);
    assert.ok(right.x > 0.3 && right.x <= 1);
    assert.equal(orientationTilt(first.base, 90, 50).x, 1);
    let base = first.base;
    for (let i = 0; i < 2000; i++) base = orientationTilt(base, 32, 50).base;
    assert.ok(Math.abs(orientationTilt(base, 32, 50).x) < 0.05, 'a new way of holding becomes the middle');
    for (let t = 0; t < 20000; t += 500) assert.ok(Math.abs(idleTilt(t).x) <= 0.5 && Math.abs(idleTilt(t).y) <= 0.5);
  });

  it('asks iPhone for the sensor only when a shown scene tilts', () => {
    const blocks = (tilt: number, hidden = false) =>
      normalizeConfig(config({ scene: { ...SCENE, tilt }, hidden })).blocks!;
    assert.equal(needsTiltPermission(blocks(40)), true);
    assert.equal(needsTiltPermission(blocks(0)), false);
    assert.equal(needsTiltPermission(blocks(40, true)), false);
  });

  it('the tilt source listens once, sways without a sensor, and cleans up after itself', () => {
    const on: string[] = [];
    const off: string[] = [];
    const handlers: Record<string, (e: any) => void> = {};
    const win = {
      innerWidth: 400,
      innerHeight: 800,
      addEventListener: (t: string, h: any) => { on.push(t); handlers[t] = h; },
      removeEventListener: (t: string) => { off.push(t); },
    };
    const source = createTiltSource(win as any);
    assert.deepEqual(on.sort(), ['deviceorientation', 'pointermove']);
    assert.notDeepEqual(source.read(2500), { x: 0, y: 0 });
    handlers.deviceorientation!({ gamma: null, beta: null });
    assert.notDeepEqual(source.read(2500), { x: 0, y: 0 });
    handlers.pointermove!({ pointerType: 'touch', clientX: 0, clientY: 0 });
    handlers.pointermove!({ pointerType: 'mouse', clientX: 400, clientY: 400 });
    assert.deepEqual(source.read(0), { x: 1, y: 0 });
    source.stop();
    assert.deepEqual(off.sort(), ['deviceorientation', 'pointermove']);
  });
});

describe('camera while an element is being dragged in the studio', () => {
  const fakeWindow = () => {
    const on = new Map<string, () => void>();
    return {
      on,
      win: {
        addEventListener: (name: string, fn: () => void) => on.set(name, fn),
        removeEventListener: (name: string, fn: () => void) => { if (on.get(name) === fn) on.delete(name); },
      } as unknown as Window,
    };
  };

  it('waits from the press until the release, although selecting the element moved the timeline', () => {
    const { on, win } = fakeWindow();
    const shown: (number | null)[] = [];
    const hold = createPressHold(win, (at) => shown.push(at));
    hold.press(10);
    assert.deepEqual(shown, [10]);
    hold.press(45);
    assert.deepEqual(shown, [10], 'a second finger does not move the camera either');
    on.get('pointerup')!();
    assert.deepEqual(shown, [10, null]);
    assert.equal(on.size, 0);
  });

  it('lets go when the browser takes over the gesture, and when the stage disappears', () => {
    const { on, win } = fakeWindow();
    const shown: (number | null)[] = [];
    const hold = createPressHold(win, (at) => shown.push(at));
    hold.press(0);
    on.get('pointercancel')!();
    assert.deepEqual(shown, [0, null], 'position 0 is a position, not "nothing held"');
    hold.press(20);
    hold.stop();
    assert.equal(on.size, 0);
  });
});

describe('preview protocol and the new enter effect', () => {
  const message = (scenePoint: unknown) =>
    parsePreviewMessage({ type: 'TEMPLATE_PREVIEW_UPDATE', version: 1, payload: { name: 'A', config: config({}), scenePoint } });

  it('reads the timeline position and ignores anything malformed', () => {
    assert.deepEqual(message({ blockId: 'b', at: 46 })?.payload.scenePoint, { blockId: 'b', at: 46 });
    assert.deepEqual(message({ blockId: 'b', at: 460 })?.payload.scenePoint, { blockId: 'b', at: 100 });
    assert.equal(message(null)?.payload.scenePoint, null);
    for (const bad of [undefined, 5, { blockId: 1, at: 2 }, { blockId: 'b', at: NaN }, { blockId: 'b' }]) {
      const m = message(bad);
      assert.ok(m && !('scenePoint' in m.payload), JSON.stringify(bad));
    }
  });

  it('standUp has its own animation', () => {
    assert.ok((ENTER_EFFECT_IDS as readonly string[]).includes('standUp'));
    const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
    assert.match(css, /\.gt-enter--standUp\.gt-enter--play \{ animation-name: gtBlkStandUp; \}/);
    assert.match(css, /@keyframes gtBlkStandUp/);
  });
});

it('nothing around the stage is its own scroll box, or it would scroll away instead of sticking', () => {
  const rulesOf = (file: string) =>
    [...readFileSync(path.join(process.cwd(), file), 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
      selectors: selector!.split(',').map((s) => s.trim().split(/\s+/).at(-1)!),
      body: body!,
    }));
  const boxes = (file: string, names: string[]) => rulesOf(file).filter((r) => r.selectors.some((s) => names.includes(s)));
  for (const [file, names] of [
    ['src/app/globals.css', ['body']],
    ['src/app/preview/template/preview.css', ['body', '.preview-host', '.preview-renderer']],
  ] as const) {
    const found = boxes(file, [...names]);
    assert.ok(found.length >= names.length, file);
    for (const rule of found) assert.doesNotMatch(rule.body, /overflow(-[xy])?:\s*(hidden|auto|scroll)/, rule.selectors.join());
    assert.ok(boxes(file, ['html']).some((r) => /overflow-x:\s*hidden/.test(r.body)), 'sideways scrolling stays off');
  }
});
