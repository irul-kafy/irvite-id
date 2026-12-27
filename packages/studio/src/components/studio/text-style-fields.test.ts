import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TextStyleFields } from './text-style-fields';
import type { CanvasElement } from '../../utils/template-studio-model';

const el = (over: Partial<CanvasElement> = {}): CanvasElement =>
  ({ id: 't1', kind: 'text', label: 'T', scope: 'page', positionMode: 'free', x: 0, y: 0, width: 50, heightPx: 20, zIndex: 1, opacity: 1, ...over }) as CanvasElement;
const render = (e: CanvasElement) => renderToStaticMarkup(React.createElement(TextStyleFields, { element: e, onPatch: () => {} }));

test('shadow controls show without a preset effect', () => {
  const html = render(el({ textShadowColor: '#00000059' }));
  assert.match(html, /Bayangan/);
  assert.match(html, /Blur/);
  assert.doesNotMatch(html, /shadow-silenced-hint/);
});

test('shadow controls are replaced by a hint while a preset effect is active', () => {
  const html = render(el({ textEffect: 'neon', textShadowColor: '#00000059' }));
  assert.match(html, /shadow-silenced-hint/);
  assert.doesNotMatch(html, /Blur/);
  assert.doesNotMatch(html, /Kekuatan bayangan/);
});
