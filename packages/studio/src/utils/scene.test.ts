import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';
import { duplicateBlock, moveElementBetweenBlocks, type StudioBlock } from './studio-blocks';
import { createStudioState, studioReducer } from './studio-reducer';
import {
  SCENE_LIMITS,
  cameraGap,
  createCamera,
  disableScene,
  editPoint,
  enableScene,
  layerState,
  layerTransform,
  normalizeBlockScene,
  normalizeElementScene,
  normalizeScenes,
  reducedStops,
  sceneCoverScale,
  sceneErrors,
  sceneForNewElement,
  sceneWarnings,
  type BlockScene,
} from './scene';

const HOLDS = [
  { from: 14, to: 22 },
  { from: 46, to: 58 },
  { from: 68, to: 78 },
];
const SCENE: BlockScene = { screens: 8, horizonPct: 61.2, tilt: 40, holds: HOLDS };

const el = (id: string, patch: Partial<CanvasElement> = {}): CanvasElement =>
  ({
    id,
    kind: 'photoFrame',
    label: id,
    bindingKey: 'none',
    positionMode: 'free',
    x: 0,
    y: 0,
    width: 200,
    heightPx: 200,
    zIndex: 1,
    opacity: 1,
    ...patch,
  }) as CanvasElement;

const block = (id: string, patch: Partial<StudioBlock> = {}): StudioBlock => ({
  id,
  kind: 'custom',
  label: id,
  height: { mode: 'screen' },
  elements: [],
  ...patch,
});

const config = (blocks: StudioBlock[], renderRevision: 1 | 2 = 2): TemplateConfigV1 =>
  ({
    version: 1,
    layoutMode: 'blocks',
    renderRevision,
    theme: { primaryColor: '#111111', secondaryColor: '#222222', backgroundColor: '#ffffff', textColor: '#000000' },
    typography: { headingFont: 'playfair', bodyFont: 'inter' },
    sections: [],
    blocks: [block('cover', { kind: 'cover' }), ...blocks],
  }) as unknown as TemplateConfigV1;

// ── Camera ──

test('camera never goes backwards, stands still inside a stop and continues in a straight line after 100', () => {
  const cam = createCamera(HOLDS);
  for (let s = 0; s < 140; s += 0.5) assert.ok(cam(s + 0.5) >= cam(s), `mundur di ${s}`);
  for (const h of HOLDS) assert.ok(Math.abs(cam(h.to) - cam(h.from)) < 1e-6, 'bergerak saat berhenti');
  assert.ok(Math.abs(cam(150) - cam(100) - 50) < 1e-6);
});

test('a camera without stops is the scroll position itself', () => {
  const cam = createCamera();
  for (const s of [0, 12.34, 50, 99.9, 100, 250]) assert.ok(Math.abs(cam(s) - s) < 1e-6);
});

test('a layer is exactly as laid out at its `at` point and grows towards the camera', () => {
  const cam = createCamera(HOLDS);
  const scene = { at: 30, passAt: 90 };
  assert.ok(Math.abs(layerState(scene, cam, 30).scale - 1) < 1e-9);
  assert.ok(layerState(scene, cam, 10).scale < 1);
  assert.ok(layerState(scene, cam, 60).scale > 1);
});

test('two layers that the camera passes together always grow together', () => {
  const cam = createCamera(HOLDS);
  const ratio = (s: number) => layerState({ at: 0, passAt: 63.5 }, cam, s).scale / layerState({ at: 46, passAt: 63.5 }, cam, s).scale;
  const first = ratio(5);
  for (let s = 5; s <= 58; s += 1) assert.ok(Math.abs(ratio(s) - first) < 1e-6);
  // The paper castle sample: its small door becomes the big gate.
  const k = layerState({ at: 0, passAt: 63.5 }, cam, 46).scale;
  assert.ok(k > 8.7 && k < 8.9, String(k));
});

test('a passed layer fades out and is gone; an element without depth never scales', () => {
  const cam = createCamera();
  const scene = { at: 0, passAt: 50 };
  assert.equal(layerState(scene, cam, 40).opacity, 1);
  const fading = layerState(scene, cam, 48.5);
  assert.ok(fading.opacity > 0 && fading.opacity < 1);
  for (const s of [50, 51, 100]) assert.deepEqual([layerState(scene, cam, s).visible, layerState(scene, cam, s).opacity], [false, 0]);
  assert.ok(Number.isFinite(layerState(scene, cam, 50).scale));
  for (const s of [0, 50, 100]) assert.deepEqual(layerState(undefined, cam, s), { scale: 1, opacity: 1, visible: true, near: 0, open: 0 });
});

test('from and to fade an element in and out, also in a very short window', () => {
  const cam = createCamera();
  const scene = { at: 20, from: 20, to: 40 };
  assert.equal(layerState(scene, cam, 20).visible, false);
  assert.ok(layerState(scene, cam, 21).opacity > 0 && layerState(scene, cam, 21).opacity < 1);
  assert.equal(layerState(scene, cam, 30).opacity, 1);
  assert.equal(layerState(scene, cam, 40).visible, false);
  assert.ok(layerState({ at: 20, from: 20, to: 21 }, cam, 20.5).opacity > 0.99);
});

test('a door goes from closed to open inside its own range', () => {
  const cam = createCamera();
  const scene = { at: 0, open: { side: 'left' as const, from: 40, to: 50 } };
  assert.equal(layerState(scene, cam, 39).open, 0);
  assert.ok(Math.abs(layerState(scene, cam, 45).open - 0.5) < 1e-9);
  assert.equal(layerState(scene, cam, 51).open, 1);
});

test('the door of the castle still meets the gate on shorter and taller screens', () => {
  const cam = createCamera(HOLDS);
  const horizon = 61.18;
  for (const [width, height] of [[390, 844], [360, 640], [390, 667], [430, 932], [480, 768]] as const) {
    const scale = width / 390;
    const cover = sceneCoverScale(height, scale);
    // Design points: castle door bottom (195, 541), gate door bottom (195, 733); both hang from the screen centre.
    const onScreen = (y: number, k: number) => {
      const t = layerTransform({ width, height, scale, horizonPct: horizon, k });
      return t.y + t.k * (height / 2 + (y - 422) * scale);
    };
    for (let s = 20; s <= 46; s += 2) {
      const castle = onScreen(541, layerState({ at: 0, passAt: 63.5 }, cam, s).scale);
      const gate = onScreen(733, layerState({ at: 46, passAt: 63.5 }, cam, s).scale);
      assert.ok(Math.abs(castle - gate) < 1.5 * scale * cover, `${width}x${height} di ${s}: ${castle} vs ${gate}`);
    }
  }
});

test('the scene covers a taller screen and is left alone on a shorter one', () => {
  assert.equal(sceneCoverScale(844, 1), 1);
  assert.equal(sceneCoverScale(640, 1), 1);
  assert.ok(Math.abs(sceneCoverScale(932, 1) - 932 / 844) < 1e-9);
  const t = layerTransform({ width: 390, height: 844, scale: 1, horizonPct: 50, k: 1 });
  assert.deepEqual(t, { x: 0, y: 0, k: 1 });
});

test('without motion every element is still shown at one of the stops', () => {
  const cam = createCamera(HOLDS);
  const elements = [
    { scene: { at: 0 } },
    { scene: { at: 30, from: 26, to: 34 } },
    { scene: { at: 31, from: 27, to: 36 } },
    { scene: { at: 88, from: 84, to: 92 } },
    { scene: { at: 60, passAt: 62 } },
    {},
  ];
  const stops = reducedStops(SCENE, elements);
  assert.equal(stops[0], 0);
  assert.equal(stops.at(-1), 100);
  assert.deepEqual([...stops].sort((a, b) => a - b), stops);
  for (const e of elements) assert.ok(stops.some((s) => layerState(e.scene, cam, s).opacity > 0.99), JSON.stringify(e));
  for (const h of HOLDS) assert.ok(stops.some((s) => s >= h.from && s <= h.to));
});

test('selecting an element brings the timeline to the point where it is fully shown', () => {
  assert.equal(editPoint({ at: 46, passAt: 70, from: 46 }, 0), 48);
  assert.equal(editPoint({ at: 30, passAt: 70 }, 90), 30);
  assert.equal(editPoint({ at: 0, from: 20, to: 40 }, 30), 30);
  assert.equal(editPoint({ at: 0, from: 20, to: 40 }, 90), 38);
  assert.equal(editPoint(undefined, 55), 55);
});

// ── Cleaning up data ──

test('normalizeBlockScene clamps numbers and drops stops that overlap or run backwards', () => {
  assert.equal(normalizeBlockScene(undefined), undefined);
  assert.equal(normalizeBlockScene('x'), undefined);
  assert.deepEqual(normalizeBlockScene({}), { screens: 5, horizonPct: 50, tilt: 40 });
  assert.deepEqual(normalizeBlockScene({ screens: 99, horizonPct: 1, tilt: -5, holds: [{ from: 10, to: 20 }, { from: 15, to: 30 }, { from: 50, to: 40 }, { from: 60, to: 70 }] }), {
    screens: 12,
    horizonPct: 20,
    tilt: 0,
    holds: [{ from: 10, to: 20 }, { from: 60, to: 70 }],
  });
  assert.equal(normalizeBlockScene({ holds: Array.from({ length: 9 }, (_, i) => ({ from: i * 10, to: i * 10 + 5 })) })?.holds?.length, SCENE_LIMITS.maxHolds);
});

test('normalizeElementScene keeps a usable scene from broken numbers', () => {
  assert.equal(normalizeElementScene(null), undefined);
  assert.deepEqual(normalizeElementScene({}), { at: 0 });
  assert.deepEqual(normalizeElementScene({ at: 50, passAt: 20 }), { at: 50, passAt: 51 });
  assert.deepEqual(normalizeElementScene({ at: 5, passAt: 9999, from: 40, to: 30 }), { at: 5, passAt: 1000, from: 40 });
  assert.deepEqual(normalizeElementScene({ at: 5, open: { side: 'down', from: 1, to: 2 } }), { at: 5 });
  assert.deepEqual(normalizeElementScene({ at: 5, open: { side: 'up', from: 10, to: 20 } }), { at: 5, open: { side: 'up', from: 10, to: 20 } });
  // A stop that swallows the whole distance: the camera would never get there.
  const inside = normalizeElementScene({ at: 47, passAt: 50 }, HOLDS);
  assert.ok(inside?.passAt !== undefined && cameraGap(47, inside.passAt, HOLDS) >= 1);
});

test('enabling a scene sets one screen and gives pictures a depth from their layer order', () => {
  const b = block('b', {
    height: { mode: 'auto' },
    elements: [el('depan', { zIndex: 9 }), el('belakang', { zIndex: 1 }), el('tengah', { zIndex: 5 }), el('judul', { kind: 'text', zIndex: 20 })],
  });
  const on = enableScene(b);
  assert.deepEqual(on.height, { mode: 'screen' });
  assert.deepEqual(on.scene, { screens: 5, horizonPct: 50, tilt: 40 });
  const pass = (id: string) => on.elements.find((e) => e.id === id)?.scene?.passAt ?? 0;
  assert.ok(pass('belakang') > pass('tengah') && pass('tengah') > pass('depan') && pass('depan') > 0);
  assert.equal(on.elements.find((e) => e.id === 'judul')?.scene, undefined);
  assert.deepEqual(sceneErrors(config([on])), []);
  const off = disableScene(on);
  assert.ok(!('scene' in off) && off.elements.every((e) => !('scene' in e)));
});

test('scene fields that no longer apply are removed, a valid config is returned as is', () => {
  const ok = config([block('a', { scene: SCENE, elements: [el('x', { scene: { at: 1, passAt: 40 } })] })]);
  assert.strictEqual(normalizeScenes(ok), ok);
  const cases: Array<[string, TemplateConfigV1]> = [
    ['tanpa panggung', config([block('a', { elements: [el('x', { scene: { at: 1 } })] })])],
    ['tinggi otomatis', config([block('a', { scene: SCENE, height: { mode: 'auto' }, elements: [el('x', { scene: { at: 1 } })] })])],
    ['popup', config([block('a', { kind: 'popup', scene: SCENE, elements: [el('x', { scene: { at: 1 } })] })])],
    ['revisi 1', config([block('a', { scene: SCENE, elements: [el('x', { scene: { at: 1 } })] })], 1)],
  ];
  for (const [name, c] of cases) {
    const b = normalizeScenes(c).blocks![1]!;
    assert.ok(!('scene' in b) && !('scene' in b.elements[0]!), name);
  }
  const flow = normalizeScenes(config([block('a', { scene: SCENE, elements: [el('x', { positionMode: 'flow', scene: { at: 1 } })] })]));
  assert.ok(flow.blocks![1]!.scene && !('scene' in flow.blocks![1]!.elements[0]!));
});

test('moving an element out of a scene and copying a fourth scene keep the design valid', () => {
  const scene = (id: string) => block(id, { scene: SCENE, elements: [el(`${id}-x`, { scene: { at: 1, passAt: 40 } })] });
  const moved = normalizeScenes(moveElementBetweenBlocks(config([scene('a'), block('b')]), 'a', 'b', 'a-x', 10));
  assert.deepEqual(sceneErrors(moved), []);
  const four = duplicateBlock(config([scene('a'), scene('b'), scene('c')]), 'c').config;
  assert.ok(sceneErrors(four).length > 0);
  const cleaned = normalizeScenes(four);
  assert.deepEqual(sceneErrors(cleaned), []);
  assert.equal(cleaned.blocks!.filter((b) => b.scene).length, 3);
});

test('the studio reducer cleans scenes on every change, in one undo step', () => {
  const state = createStudioState({ name: 'A', config: config([block('a', { scene: SCENE, elements: [el('x', { scene: { at: 1, passAt: 40 } })] })]) } as never);
  const next = studioReducer(state, { type: 'updateBlock', blockId: 'a', patch: { height: { mode: 'auto' } } });
  assert.ok(!('scene' in next.snapshot.config.blocks![1]!));
  assert.equal(next.past.length, 1);
  assert.ok(studioReducer(next, { type: 'undo' }).snapshot.config.blocks![1]!.scene);
});

// ── Rules ──

test('sceneErrors names every rule that the API also refuses', () => {
  const one = (scene: unknown, elements: CanvasElement[] = []) => sceneErrors(config([block('a', { scene: scene as BlockScene, elements })]));
  assert.deepEqual(one(SCENE), []);
  for (const bad of [{ ...SCENE, screens: 1 }, { ...SCENE, screens: 2.5 }, { ...SCENE, horizonPct: 90 }, { ...SCENE, tilt: 101 }, { ...SCENE, holds: [{ from: 30, to: 20 }] }, { ...SCENE, holds: [{ from: 10, to: 30 }, { from: 20, to: 40 }] }]) {
    assert.equal(one(bad).length, 1, JSON.stringify(bad));
  }
  for (const bad of [{ at: -1 }, { at: 101 }, { at: 20, passAt: 20 }, { at: 20, passAt: 1001 }, { at: 47, passAt: 50 }, { at: 1, from: 30, to: 20 }, { at: 1, open: { side: 'left', from: 20, to: 10 } }]) {
    assert.equal(one(SCENE, [el('x', { scene: bad as never })]).length, 1, JSON.stringify(bad));
  }
});

test('sceneWarnings: too many pictures at once, flow content taller than the screen, and pictures nobody sees', () => {
  const many = Array.from({ length: 17 }, (_, i) => el(`g${i}`, { scene: { at: 0, passAt: 200 } }));
  assert.match(sceneWarnings(config([block('a', { scene: SCENE, elements: many })])).join('\n'), /17 gambar/);
  const spread = many.map((e, i) => ({ ...e, scene: i < 9 ? { at: 0, to: 40 } : { at: 60, from: 50 } }));
  assert.deepEqual(sceneWarnings(config([block('a', { scene: SCENE, elements: spread })])), []);
  const tall = el('w', { kind: 'widget', widgetKey: 'rsvp', positionMode: 'flow', marginTopPx: 400, heightPx: undefined });
  assert.match(sceneWarnings(config([block('a', { scene: SCENE, elements: [tall] })])).join('\n'), /lebih tinggi/);
  const never = el('n', { label: 'Awan', scene: { at: 0, passAt: 30, from: 50 } });
  assert.match(sceneWarnings(config([block('a', { scene: SCENE, elements: [never] })])).join('\n'), /Awan/);
});

test('a new element appears where the timeline stands', () => {
  const b = block('a', { scene: SCENE });
  const photo = sceneForNewElement(el('p'), b, 46);
  assert.equal(photo.scene?.at, 46);
  assert.equal(layerState(photo.scene, createCamera(HOLDS), 46).opacity, 1);
  const text = sceneForNewElement(el('t', { kind: 'text' }), b, 46);
  assert.equal(text.scene?.passAt, undefined);
  assert.equal(layerState(text.scene, createCamera(HOLDS), 20).visible, false);
  assert.equal(sceneForNewElement(el('t', { kind: 'text' }), b, 0).scene, undefined);
  assert.equal(sceneForNewElement(el('p'), block('b'), 46).scene, undefined);
  assert.deepEqual(sceneErrors(config([{ ...b, elements: [photo, text] }])), []);
});

test('a longer stop never makes an existing layer unsavable', () => {
  const block = {
    id: 'b', kind: 'content', label: 'Panggung', height: { mode: 'screen' },
    scene: { screens: 5, horizonPct: 50, tilt: 0, holds: [{ from: 10, to: 60 }] },
    elements: [el('near', { scene: { at: 10, passAt: 30 } }), el('far', { scene: { at: 0, passAt: 400 } })],
  } as unknown as StudioBlock;
  const config = { layoutMode: 'blocks', renderRevision: 2, blocks: [block] } as unknown as TemplateConfigV1;
  const fixed = normalizeScenes(config);
  assert.equal(fixed.blocks![0]!.elements[0]!.scene!.passAt, 61);
  assert.equal(fixed.blocks![0]!.elements[1], block.elements[1]);
  assert.deepEqual(sceneErrors(fixed), []);
  assert.equal(normalizeScenes(fixed), fixed);
});

test('an element added to a scene lands in front of the scenery', () => {
  const b = { ...block('a'), scene: SCENE, elements: [el('wall', { zIndex: 18 }), el('card', { zIndex: 29 })] };
  assert.equal(sceneForNewElement(el('t', { kind: 'text', zIndex: 10 }), b, 0).zIndex, 30);
  assert.equal(sceneForNewElement(el('p', { zIndex: 10 }), { ...b, elements: [el('top', { zIndex: 30 })] }, 46).zIndex, 30);
  assert.equal(sceneForNewElement(el('p', { zIndex: 10 }), { ...b, elements: [] }, 46).zIndex, 10);
});
