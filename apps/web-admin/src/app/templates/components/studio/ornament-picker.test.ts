import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrnamentPicker } from './ornament-picker';
import { PanelAdd } from './panel-add';
import { createBlock } from '../../utils/studio-blocks';
import { ornamentsInCategory } from '../../utils/ornament-library';

const ORIGIN = 'http://localhost:3002';

function renderPicker(templateOrnaments: { slot: 'ornament'; order: number; blob: Blob }[] = [], color = '#C5A365') {
  return renderToStaticMarkup(
    React.createElement(OrnamentPicker, {
      invitationOrigin: ORIGIN,
      color,
      templateOrnaments,
      onPickLibrary: () => {},
      onPickTemplate: () => {},
    }),
  );
}

test('OrnamentPicker shows category toggle buttons Bunga, Daun, Garis, Bingkai, Ikon with Bunga pressed', () => {
  const html = renderPicker();
  assert.match(html, /role="group"[^>]*aria-label="Kategori hiasan"/);
  const tabs = [...html.matchAll(/aria-pressed="(?:true|false)"[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['Bunga', 'Daun', 'Garis', 'Bingkai', 'Ikon']);
  assert.match(html, /aria-pressed="true"[^>]*>Bunga</);
  assert.equal([...html.matchAll(/aria-pressed="true"/g)].length, 1);
  // No half-implemented tab pattern: no tablist/tab/tabpanel roles without arrow keys.
  assert.doesNotMatch(html, /role="tab(list|panel)?"/);
});

test('OrnamentPicker thumbnails fall back to ink when the theme colour is too light on the white tile', () => {
  const html = renderPicker([], '#FFFFF0');
  assert.match(html, /background-color:#1c2420/);
  assert.doesNotMatch(html, /background-color:#FFFFF0/);
});

test('OrnamentPicker grid lists the selected category with labelled buttons and mask thumbnails from the invitation origin', () => {
  const html = renderPicker();
  const bunga = ornamentsInCategory('bunga');
  const labels = [...html.matchAll(/aria-label="Tambah hiasan ([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, bunga.map((i) => i.label));
  assert.match(html, /mask-image:url\(&quot;http:\/\/localhost:3002\/ornaments\/library\/bunga-melati\.svg&quot;\)/);
  assert.match(html, /background-color:#C5A365/);
});

test('OrnamentPicker "Hiasan template" lists uploaded ornament assets, or explains how to add one', () => {
  const empty = renderPicker();
  assert.match(empty, /Hiasan template/);
  assert.match(empty, /Belum ada hiasan unggahan/);
  const withAssets = renderPicker([
    { slot: 'ornament', order: 0, blob: new Blob(['a'], { type: 'image/png' }) },
    { slot: 'ornament', order: 2, blob: new Blob(['b'], { type: 'image/png' }) },
  ]);
  assert.match(withAssets, /aria-label="Tambah hiasan template 1"/);
  assert.match(withAssets, /aria-label="Tambah hiasan template 3"/);
  assert.doesNotMatch(withAssets, /Belum ada hiasan unggahan/);
});

test('PanelAdd: the Hiasan tile is enabled without template ornament assets and toggles the picker', () => {
  const html = renderToStaticMarkup(
    React.createElement(PanelAdd, {
      blocks: [createBlock('cover')],
      onAdd: () => {},
      onDragStateChange: () => {},
      onUploadPhoto: () => {},
      invitationOrigin: ORIGIN,
      ornamentColor: '#C5A365',
      templateOrnaments: [],
      onAddLibraryOrnament: () => {},
      onAddTemplateOrnament: () => {},
    }),
  );
  const tile = html.match(/<button[^>]*aria-expanded="false"[^>]*>/)?.[0];
  assert.ok(tile, 'Hiasan tile rendered');
  assert.doesNotMatch(tile, /disabled/);
  assert.doesNotMatch(tile, /aria-controls/, 'aria-controls only while the picker (its target) exists');
  assert.doesNotMatch(html, /Unggah hiasan dulu di Aset/);
});
