import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement } from '../utils/template-studio-model';
import { ElementTabBody, PhotoStyleFields } from './studio-element-inspector';
import { Slider } from './studio/inspector-controls';
import { UploadPhotoButton } from './studio/panel-assets';

function photo(extra: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: 'el-1', kind: 'photoFrame', label: 'Foto', x: 0, y: 0, width: 200, heightPx: 200,
    ...extra,
  } as CanvasElement;
}

function findSliders(node: unknown, out: Array<React.ReactElement<Record<string, unknown>>> = []) {
  if (Array.isArray(node)) node.forEach((n) => findSliders(n, out));
  else if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (el.type === Slider) out.push(el);
    else if (el.type === PhotoStyleFields) {
      // The photo section is a hook-free local component: expand it to reach its sliders.
      findSliders((el.type as (p: unknown) => unknown)(el.props), out);
    }
    findSliders(el.props.children, out);
  }
  return out;
}

test('photo Gaya tab shows the two pan sliders (default 50) and the hint', () => {
  const html = renderToStaticMarkup(
    React.createElement(ElementTabBody, { element: photo(), tab: 'gaya', onPatch: () => {} }),
  );
  assert.match(html, /Geser foto mendatar/);
  assert.match(html, /Geser foto tegak/);
  assert.match(html, /50%/);
  assert.match(html, /Dobel-klik foto di HP untuk menggeser langsung\./);
});

test('pan sliders patch focalX / focalY with separate merge keys', () => {
  const calls: Array<[Partial<CanvasElement>, string | undefined]> = [];
  const tree = ElementTabBody({
    element: photo({ focalX: 20, focalY: 70 }),
    tab: 'gaya',
    onPatch: (p, k) => calls.push([p, k]),
  });
  const sliders = findSliders(tree);
  const horizontal = sliders.find((s) => s.props.label === 'Geser foto mendatar');
  const vertical = sliders.find((s) => s.props.label === 'Geser foto tegak');
  assert.ok(horizontal && vertical);
  assert.strictEqual(horizontal.props.value, 20);
  assert.strictEqual(vertical.props.value, 70);
  (horizontal.props.onChange as (v: number) => void)(33);
  (vertical.props.onChange as (v: number) => void)(44);
  assert.deepStrictEqual(calls, [
    [{ focalX: 33 }, 'focalx-el-1'],
    [{ focalY: 44 }, 'focaly-el-1'],
  ]);
});

test('contain fit disables both sliders and shows the not-applicable hint', () => {
  const html = renderToStaticMarkup(
    React.createElement(ElementTabBody, { element: photo({ fit: 'contain' }), tab: 'gaya', onPatch: () => {} }),
  );
  assert.strictEqual((html.match(/type="range"[^>]*disabled/g) ?? []).length, 2);
  assert.match(html, /Tidak berlaku untuk Utuh \(contain\)/);
  assert.doesNotMatch(html, /Dobel-klik/);
});

function gaya(element: CanvasElement, naturalSize?: { w: number; h: number } | null): string {
  return renderToStaticMarkup(
    React.createElement(ElementTabBody, { element, tab: 'gaya', onPatch: () => {}, photoNaturalSize: naturalSize }),
  );
}
const disabledCount = (html: string) => (html.match(/type="range"[^>]*disabled/g) ?? []).length;

test('landscape image in a square frame: only the horizontal slider is enabled', () => {
  const tree = ElementTabBody({ element: photo(), tab: 'gaya', onPatch: () => {}, photoNaturalSize: { w: 400, h: 200 } });
  const sliders = findSliders(tree);
  assert.strictEqual(sliders.find((s) => s.props.label === 'Geser foto mendatar')?.props.disabled, false);
  assert.strictEqual(sliders.find((s) => s.props.label === 'Geser foto tegak')?.props.disabled, true);
  assert.match(gaya(photo(), { w: 400, h: 200 }), /Dobel-klik/);
});

test('image that fits the frame: both sliders disabled and the fit hint replaces the double-click hint', () => {
  const html = gaya(photo({ width: 240, heightPx: 160 }), { w: 3000, h: 2000 });
  assert.strictEqual(disabledCount(html), 2);
  assert.match(html, /Foto sudah pas dengan bingkai\. Ubah ukuran atau bentuk bingkai untuk memotong\./);
  assert.doesNotMatch(html, /Dobel-klik/);
});

test('unknown natural size (Otomatis) keeps both sliders enabled', () => {
  const html = gaya(photo(), null);
  assert.strictEqual(disabledCount(html), 0);
  assert.match(html, /Dobel-klik/);
});

test('double-click hint is hidden for flow/sticky or locked photos', () => {
  assert.doesNotMatch(gaya(photo({ positionMode: 'flow' }), null), /Dobel-klik/);
  assert.doesNotMatch(gaya(photo({ positionMode: 'sticky' }), null), /Dobel-klik/);
  assert.doesNotMatch(gaya(photo({ locked: true }), null), /Dobel-klik/);
  assert.match(gaya(photo({ positionMode: 'free' }), null), /Dobel-klik/);
});

test('upload finishing after the element is gone does not patch or toast', async () => {
  for (const exists of [false, true]) {
    const patches: unknown[] = [];
    let toasts = 0;
    const tree = ElementTabBody({
      element: photo(), tab: 'isi', onPatch: (p) => patches.push(p),
      images: [], onUploadImage: async () => 3, onPhotoReplaced: () => { toasts += 1; },
      elementStillExists: () => exists,
    });
    const btn = findByType(tree, UploadPhotoButton)[0];
    assert.ok(btn);
    (btn.props.onFile as (f: File) => void)({} as File);
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(patches.length, exists ? 1 : 0, `exists=${exists}`);
    assert.strictEqual(toasts, exists ? 1 : 0);
  }
});

function findByType(node: unknown, type: unknown, out: Array<React.ReactElement<Record<string, unknown>>> = []) {
  if (Array.isArray(node)) node.forEach((n) => findByType(n, type, out));
  else if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (el.type === type) out.push(el);
    findByType(el.props.children, type, out);
  }
  return out;
}
