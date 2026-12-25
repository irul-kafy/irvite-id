import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { OriginChanges } from '../../utils/origin-diff';
import { changesText, OriginNote, OriginSummary } from './origin-changes';

const changes = (extra: Partial<OriginChanges> = {}): OriginChanges => ({
  blocks: new Set(),
  added: new Set(),
  removed: [],
  style: false,
  music: false,
  any: true,
  ...extra,
});

test('the summary counts what differs from the origin', () => {
  assert.equal(
    changesText(changes({ blocks: new Set(['a', 'b']), added: new Set(['c']), style: true, music: true })),
    '3 bagian, gaya, dan lagu berbeda dari desain asal.',
  );
  assert.equal(changesText(changes({ style: true })), 'Gaya berbeda dari desain asal.');
  assert.equal(changesText(changes()), 'Urutan atau tata letak berbeda dari desain asal.');
  assert.equal(changesText(changes({ any: false })), 'Sama dengan desain asal.');
});

test('the reset button only shows while something differs', () => {
  const html = (any: boolean) =>
    renderToStaticMarkup(React.createElement(OriginSummary, { changes: changes({ any, style: any }), disabled: false, onReset: () => {} }));
  assert.match(html(true), /<button[^>]*>Kembalikan semua<\/button>/);
  assert.doesNotMatch(html(false), /<button/);
});

test('a note names its part for screen readers and waits while busy', () => {
  const html = renderToStaticMarkup(
    React.createElement(OriginNote, { text: 'Lagu berbeda dari desain asal.', label: 'Kembalikan lagu', disabled: true, onReset: () => {} }),
  );
  assert.match(html, /<button[^>]*disabled=""[^>]*>Kembalikan lagu<\/button>/);
  assert.match(html, /Lagu berbeda dari desain asal\./);
});
