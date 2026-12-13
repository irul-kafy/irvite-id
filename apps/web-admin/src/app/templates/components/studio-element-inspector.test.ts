import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement } from '../utils/template-studio-model';
import { ElementTabBody, PhotoStyleFields } from './studio-element-inspector';
import { Slider } from './studio/inspector-controls';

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

test('pan sliders patch focalX / focalY with a shared merge key', () => {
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
    [{ focalX: 33 }, 'focal-el-1'],
    [{ focalY: 44 }, 'focal-el-1'],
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
