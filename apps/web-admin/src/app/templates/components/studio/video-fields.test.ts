import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement, TemplateConfigV1 } from '../../utils/template-studio-model';
import type { StudioBlock } from '../../utils/studio-blocks';
import { ElementTabBody } from '../studio-element-inspector';
import { BlockInspector } from './block-inspector';
import { VideoFields, VideoPicker } from './video-fields';
import { Seg } from './inspector-controls';
import type { StudioVideoAsset } from './use-video-assets';

function video(extra: Partial<CanvasElement> = {}): CanvasElement {
  return { id: 'el-v', kind: 'video', label: 'Video', x: 0, y: 0, width: 300, heightPx: 200, videoAssetOrder: 0, ...extra } as CanvasElement;
}
const vids: StudioVideoAsset[] = [
  { order: 0, blob: new Blob(['a']) },
  { order: 2, blob: new Blob(['b']) },
];

type El = React.ReactElement<Record<string, unknown>>;
const EXPAND = new Set<unknown>([VideoFields, VideoPicker, BlockInspector]);

function walk(node: unknown, visit: (el: El) => void) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, visit));
  if (!React.isValidElement(node)) return;
  const el = node as El;
  visit(el);
  if (EXPAND.has(el.type)) walk((el.type as (p: unknown) => unknown)(el.props), visit);
  walk(el.props.children, visit);
}
function buttons(root: unknown, match: (el: El) => boolean): El[] {
  const out: El[] = [];
  walk(root, (el) => {
    if (el.type === 'button' && match(el)) out.push(el);
  });
  return out;
}
function segs(root: unknown, label: string): El[] {
  const out: El[] = [];
  walk(root, (el) => {
    if (el.type === Seg && el.props.label === label) out.push(el);
  });
  return out;
}

test('video Isi tab shows Video picker, Cara putar and no tap hint in autoplay', () => {
  const html = renderToStaticMarkup(React.createElement(ElementTabBody, { element: video(), tab: 'isi', onPatch: () => {}, videos: vids }));
  assert.match(html, /Cara putar/);
  assert.match(html, /Otomatis \(tanpa suara\)/);
  assert.match(html, /Ketuk untuk putar/);
  assert.match(html, /Pakai video 1/);
  assert.match(html, /Pakai video 3/);
  assert.doesNotMatch(html, /Musik latar dijeda/);
});

test('tap mode shows the music hint', () => {
  const html = renderToStaticMarkup(React.createElement(VideoFields, { element: video({ videoMode: 'tap' }), part: 'isi', onPatch: () => {}, videos: vids }));
  assert.match(html, /Video bersuara diputar saat tamu mengetuknya\. Musik latar dijeda selama video diputar\./);
});

test('picking Ketuk untuk putar patches videoMode tap', () => {
  const patches: Array<Partial<CanvasElement>> = [];
  const root = VideoFields({ element: video(), part: 'isi', onPatch: (p) => patches.push(p), videos: vids });
  const seg = segs(root, 'Cara putar')[0];
  (seg.props.onChange as (v: string) => void)('tap');
  assert.deepStrictEqual(patches, [{ videoMode: 'tap' }]);
});

test('picking a video thumbnail patches only videoAssetOrder (box kept)', () => {
  const patches: Array<Partial<CanvasElement>> = [];
  const root = VideoFields({ element: video(), part: 'isi', onPatch: (p) => patches.push(p), videos: vids });
  const b = buttons(root, (el) => el.props['aria-label'] === 'Pakai video 3')[0];
  (b.props.onClick as () => void)();
  assert.deepStrictEqual(patches, [{ videoAssetOrder: 2 }]);
});

test('no videos shows the empty hint in the element picker', () => {
  const html = renderToStaticMarkup(React.createElement(VideoFields, { element: video(), part: 'isi', onPatch: () => {}, videos: [] }));
  assert.match(html, /Unggah video di Aset untuk dipakai di sini\./);
});

test('video Gaya tab shows Isi bingkai and Sudut; Utuh patches videoFit', () => {
  const html = renderToStaticMarkup(React.createElement(ElementTabBody, { element: video(), tab: 'gaya', onPatch: () => {}, videos: vids }));
  assert.match(html, /Isi bingkai/);
  assert.match(html, /Penuh/);
  assert.match(html, /Utuh/);
  assert.match(html, /Sudut/);
  const patches: Array<Partial<CanvasElement>> = [];
  const root = VideoFields({ element: video(), part: 'gaya', onPatch: (p) => patches.push(p), videos: vids });
  walk(root, (el) => {
    if (typeof el.props.onChange === 'function' && el.props.label === 'Isi bingkai') (el.props.onChange as (v: string) => void)('contain');
  });
  assert.deepStrictEqual(patches, [{ videoFit: 'contain' }]);
});

const config = { theme: { backgroundColor: '#ffffff', primaryColor: '#111111' } } as unknown as TemplateConfigV1;
function block(background?: StudioBlock['background']): StudioBlock {
  return { id: 'b1', kind: 'custom', label: 'Bagian', height: { mode: 'auto' }, background, elements: [] } as unknown as StudioBlock;
}
function blockProps(b: StudioBlock, videos: StudioVideoAsset[], dispatch: (a: unknown) => void = () => {}) {
  return {
    block: b, config, tab: 'latar' as const, onTabChange: () => {}, dispatch: dispatch as never,
    images: [], uploading: false, onUploadImage: async () => null, onOpenAssets: () => {}, videos,
  };
}

test('block Latar lists Video next to Foto', () => {
  const html = renderToStaticMarkup(React.createElement(BlockInspector, blockProps(block(), vids)));
  assert.match(html, />Video</);
  assert.match(html, />Foto</);
});

test('choosing Video latar dispatches a video background with the first video', () => {
  const actions: Array<{ type: string; patch?: { background?: unknown } }> = [];
  const root = BlockInspector(blockProps(block(), vids, (a) => actions.push(a as never)));
  const b = buttons(root, (el) => el.props['aria-pressed'] === false && el.props.children === 'Video')[0];
  (b.props.onClick as () => void)();
  const bg = actions[0].patch?.background as { type: string; videoAssetOrder?: number };
  assert.strictEqual(bg.type, 'video');
  assert.strictEqual(bg.videoAssetOrder, 0);
});

test('with a video background, picking a thumbnail patches videoAssetOrder', () => {
  const actions: Array<{ patch?: { background?: unknown } }> = [];
  const root = BlockInspector(blockProps(block({ type: 'video', videoAssetOrder: 0 }), vids, (a) => actions.push(a as never)));
  const b = buttons(root, (el) => el.props['aria-label'] === 'Pakai video 3')[0];
  (b.props.onClick as () => void)();
  assert.deepStrictEqual(actions[0].patch?.background, { type: 'video', videoAssetOrder: 2 });
});

test('video latar shows hint and overlay controls; empty state when no videos', () => {
  const html = renderToStaticMarkup(React.createElement(BlockInspector, blockProps(block({ type: 'video', videoAssetOrder: 0 }), vids)));
  assert.match(html, /Latar video selalu tanpa suara\. Sampul video tampil sebelum video dimuat\./);
  assert.match(html, /Gradasi di atas/);
  const empty = renderToStaticMarkup(React.createElement(BlockInspector, blockProps(block({ type: 'video' }), [])));
  assert.match(empty, /Unggah video di Aset untuk dipakai sebagai latar\./);
});

test('switching an image background to Video keeps its overlay and fallback color', () => {
  const actions: Array<{ patch?: { background?: unknown } }> = [];
  const overlay = { direction: 'bottom', color: '#123456', opacity: 0.4 };
  const root = BlockInspector(blockProps(
    block({ type: 'image', imageAssetOrder: 0, color: '#abcdef', overlay } as never),
    vids,
    (a) => actions.push(a as never),
  ));
  const b = buttons(root, (el) => el.props['aria-pressed'] === false && el.props.children === 'Video')[0];
  (b.props.onClick as () => void)();
  const bg = actions[0].patch?.background as Record<string, unknown>;
  assert.strictEqual(bg.type, 'video');
  assert.strictEqual(bg.color, '#abcdef');
  assert.deepStrictEqual(bg.overlay, overlay);
});

test('switching a video background to Warna drops videoAssetOrder', () => {
  const actions: Array<{ patch?: { background?: unknown } }> = [];
  const root = BlockInspector(blockProps(
    block({ type: 'video', videoAssetOrder: 2, color: '#abcdef' } as never),
    vids,
    (a) => actions.push(a as never),
  ));
  const b = buttons(root, (el) => el.props['aria-pressed'] === false && el.props.children === 'Warna')[0];
  (b.props.onClick as () => void)();
  const bg = actions[0].patch?.background as Record<string, unknown>;
  assert.strictEqual(bg.type, 'color');
  assert.strictEqual(bg.color, '#abcdef');
  assert.ok(!('videoAssetOrder' in bg), 'videoAssetOrder is dropped');
});

test('the overlay group of a video background is labelled for video', () => {
  const html = renderToStaticMarkup(React.createElement(BlockInspector, blockProps(block({ type: 'video', videoAssetOrder: 0 }), vids)));
  assert.match(html, /aria-label="Arah gradasi di atas video"/);
  const image = renderToStaticMarkup(React.createElement(BlockInspector, blockProps(block({ type: 'image' } as never), vids)));
  assert.match(image, /aria-label="Arah gradasi di atas foto"/);
});
