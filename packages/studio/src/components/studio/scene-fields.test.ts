import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createBlankStudioConfig } from '../../utils/studio-initial';
import type { StudioBlock } from '../../utils/studio-blocks';
import type { CanvasElement, TemplateConfigV1 } from '../../utils/template-studio-model';
import { createStudioState, studioReducer, type StudioAction } from '../../utils/studio-reducer';
import { validateEditorState } from '../../utils/template-studio-model';
import { BlockSceneFields, ElementSceneFields } from './scene-fields';
import { Seg, Slider, Toggle } from './inspector-controls';
import { SceneTimeline, followScenePoint } from './scene-timeline';

const photo = (id: string, patch: Partial<CanvasElement> = {}): CanvasElement =>
  ({ id, kind: 'photoFrame', label: id, bindingKey: 'none', positionMode: 'free', x: 0, y: 0, width: 200, heightPx: 200, zIndex: 1, ...patch }) as CanvasElement;
const stage = (patch: Partial<StudioBlock> = {}): StudioBlock => ({
  id: 'p', kind: 'custom', label: 'Panggung', height: { mode: 'screen' }, scene: { screens: 5, horizonPct: 50, tilt: 40 }, elements: [], ...patch,
});
const configWith = (...blocks: StudioBlock[]): TemplateConfigV1 => {
  const base = { ...createBlankStudioConfig(), renderRevision: 2 as const };
  return { ...base, blocks: [...(base.blocks ?? []), ...blocks] };
};

type Props = Record<string, unknown>;
/** Props of the control with this label in the rendered tree (function components with hooks are left alone). */
const control = (tree: unknown, type: unknown, label: string): Props | undefined => {
  let found: Props | undefined;
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (React.isValidElement(n)) {
      const e = n as React.ReactElement<Props>;
      if (e.type === type && e.props.label === label) found ??= e.props;
      walk(e.props.children);
    }
  };
  walk(tree);
  return found;
};

test('switching Panggung 3D on and off goes through the reducer and stays savable', () => {
  const plain = stage({ scene: undefined, height: { mode: 'auto' }, elements: [photo('a', { zIndex: 1 }), photo('b', { zIndex: 2 })] });
  let state = createStudioState({ name: 'Uji', config: configWith(plain) } as never);
  const dispatch = (a: StudioAction) => { state = studioReducer(state, a); };
  const block = () => state.snapshot.config.blocks!.find((b) => b.id === 'p')!;
  const toggle = () => control(BlockSceneFields({ block: block(), config: state.snapshot.config, dispatch, at: 0 }), Toggle, 'Panggung 3D')!;

  assert.equal(toggle().checked, false);
  (toggle().onChange as (v: boolean) => void)(true);
  assert.equal(block().height.mode, 'screen');
  assert.equal(block().scene?.screens, 5);
  assert.deepEqual(block().elements.map((e) => e.scene?.passAt), [400, 30]);
  assert.deepEqual(validateEditorState(state.snapshot).errors.filter((e) => /3D/.test(e.message)), []);

  const length = control(BlockSceneFields({ block: block(), config: state.snapshot.config, dispatch, at: 0 }), Slider, 'Panjang perjalanan')!;
  (length.onChange as (v: number) => void)(9);
  (length.onChange as (v: number) => void)(10);
  assert.equal(block().scene?.screens, 10);
  dispatch({ type: 'undo' });
  assert.equal(block().scene?.screens, 5, 'one drag is one undo step');

  (toggle().onChange as (v: boolean) => void)(false);
  assert.equal(block().scene, undefined);
  assert.ok(block().elements.every((e) => !('scene' in e)));
});

test('the switch is missing where a scene cannot run and locked when the design has three', () => {
  const none = (block: StudioBlock, config = configWith(block)) => renderToStaticMarkup(React.createElement(BlockSceneFields, { block, config, dispatch: () => {}, at: 0 }));
  assert.equal(none(stage({ kind: 'cover', scene: undefined })), '');
  assert.equal(none(stage({ kind: 'popup', scene: undefined })), '');
  assert.equal(none(stage({ scene: undefined }), { ...configWith(), renderRevision: 1 }), '');
  const fourth = stage({ id: 'd', scene: undefined });
  const html = none(fourth, configWith(stage({ id: 'a' }), stage({ id: 'b' }), stage({ id: 'c' }), fourth));
  assert.match(html, /disabled=""/);
  assert.match(html, /Maksimal 3 Panggung 3D/);
});

test('stops: add at the timeline, and remove', () => {
  const sent: StudioAction[] = [];
  const block = stage({ scene: { screens: 5, horizonPct: 50, tilt: 0, holds: [{ from: 10, to: 20 }] } });
  const tree = BlockSceneFields({ block, config: configWith(block), dispatch: (a) => sent.push(a), at: 46 });
  const buttons: Props[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (React.isValidElement(n)) {
      const e = n as React.ReactElement<Props>;
      if (e.type === 'button') buttons.push(e.props);
      walk(e.props.children);
    }
  };
  walk(tree);
  const patchOf = (i: number) => (sent[i] as Extract<StudioAction, { type: 'updateBlock' }>).patch.scene;
  (buttons.find((b) => b['aria-label'] === 'Hapus berhenti 1')!.onClick as () => void)();
  assert.equal('holds' in patchOf(0)!, false);
  (buttons.find((b) => b.children === 'Tambah berhenti di 46%')!.onClick as () => void)();
  assert.deepEqual(patchOf(1)!.holds, [{ from: 10, to: 20 }, { from: 46, to: 54 }]);
});

test('element controls: depth or stuck, distance, and a door that starts at the timeline', () => {
  const patches: Array<Partial<CanvasElement>> = [];
  const fields = (element: CanvasElement) => ElementSceneFields({ block: stage(), element, at: 46, onPatch: (p) => patches.push(p) });
  const text = photo('t', { kind: 'text' });
  const mode = control(fields(text), Seg, 'Mode 3D')!;
  assert.equal(mode.value, 'stuck');
  (mode.onChange as (v: string) => void)('depth');
  assert.deepEqual(patches.pop(), { scene: { at: 46, passAt: 86 } });

  const near = photo('n', { scene: { at: 10, passAt: 40 } });
  assert.equal(control(fields(near), Seg, 'Mode 3D')!.value, 'depth');
  (control(fields(near), Seg, 'Mode 3D')!.onChange as (v: string) => void)('stuck');
  assert.deepEqual(patches.pop(), { scene: undefined });
  (control(fields(near), Slider, 'Pas di layar saat')!.onChange as (v: number) => void)(20);
  assert.deepEqual(patches.pop(), { scene: { at: 20, passAt: 50 } });
  (control(fields(near), Seg, 'Terbuka seperti pintu')!.onChange as (v: string) => void)('right');
  assert.deepEqual(patches.pop(), { scene: { at: 10, passAt: 40, open: { side: 'right', from: 46, to: 56 } } });
});

test('element controls explain why a flowing element has no depth, and are missing outside a scene', () => {
  const html = (block: StudioBlock, element: CanvasElement) =>
    renderToStaticMarkup(React.createElement(ElementSceneFields, { block, element, at: 0, onPatch: () => {} }) as React.ReactElement);
  assert.match(html(stage(), photo('g', { positionMode: 'flow' })), /Ikut alur/);
  assert.equal(html(stage({ scene: undefined }), photo('a')), '');
});

test('the timeline shows the stops and the layout point of the selected element', () => {
  const block = stage({ scene: { screens: 5, horizonPct: 50, tilt: 0, holds: [{ from: 10, to: 20 }, { from: 50, to: 60 }] } });
  const html = renderToStaticMarkup(
    React.createElement(SceneTimeline, { block, element: photo('a', { label: 'Gapura', scene: { at: 46, passAt: 80 } }), at: 12, onChange: () => {} }),
  );
  assert.match(html, /type="range"[^>]*aria-label="Posisi perjalanan"/);
  assert.match(html, /left:10%;width:10%/);
  assert.match(html, /left:50%;width:10%/);
  assert.match(html, /left:46%/);
  assert.match(html, /12%/);
});

test('the timeline goes to an element when it is selected and stays put while it is dragged around', () => {
  const block = stage();
  const a = photo('a', { scene: { at: 46, passAt: 80 } });
  let t = followScenePoint({ key: '', at: 0 }, block, null);
  assert.equal(t.at, 0);
  t = followScenePoint(t, block, a);
  assert.equal(t.at, 46);
  t = { ...t, at: 70 };
  assert.equal(followScenePoint(t, block, { ...a, x: 99, scene: { at: 46, passAt: 90 } }), t, 'moving it or its distance changes nothing');
  assert.equal(followScenePoint(t, block, { ...a, scene: { at: 50, passAt: 90 } }).at, 50);
  // A text stuck to the screen keeps the timeline, unless it is not shown there.
  assert.equal(followScenePoint(t, block, photo('b', { kind: 'text' })).at, 70);
  assert.equal(followScenePoint(t, block, photo('c', { kind: 'text', scene: { at: 0, from: 80 } })).at, 82);
  assert.equal(followScenePoint(t, stage({ id: 'other' }), null).at, 0);
  assert.equal(followScenePoint(t, null, null).at, 0);
});

test('the add-stop button names the place the new stop really gets', () => {
  const at = (point: number) => {
    const block = stage({ scene: { screens: 5, horizonPct: 50, tilt: 0, holds: [{ from: 46, to: 58 }] } });
    return renderToStaticMarkup(BlockSceneFields({ block, config: configWith(block), dispatch: () => undefined, at: point }));
  };
  assert.match(at(52), /Tambah berhenti di (38|58)%/);
  assert.match(at(10), /Tambah berhenti di 10%/);
});
