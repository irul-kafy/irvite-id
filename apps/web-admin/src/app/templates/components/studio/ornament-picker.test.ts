import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrnamentPicker } from './ornament-picker';
import { PanelAdd } from './panel-add';
import { createBlock } from '../../utils/studio-blocks';
import { ornamentsInCategory } from '../../utils/ornament-library';

const ORIGIN = 'http://localhost:3002';

function renderPicker(templateOrnaments: { slot: 'ornament'; order: number; blob: Blob }[] = []) {
  return renderToStaticMarkup(
    React.createElement(OrnamentPicker, {
      invitationOrigin: ORIGIN,
      color: '#C5A365',
      templateOrnaments,
      onPickLibrary: () => {},
      onPickTemplate: () => {},
    }),
  );
}

test('OrnamentPicker shows category tabs Bunga, Daun, Garis, Bingkai, Ikon with Bunga selected', () => {
  const html = renderPicker();
  assert.match(html, /role="tablist"[^>]*aria-label="Kategori hiasan"/);
  const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['Bunga', 'Daun', 'Garis', 'Bingkai', 'Ikon']);
  assert.match(html, /role="tab" aria-selected="true"[^>]*>Bunga</);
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
  const tile = html.match(/<button[^>]*aria-controls="sx-ornament-picker"[^>]*>/)?.[0];
  assert.ok(tile, 'Hiasan tile rendered');
  assert.doesNotMatch(tile, /disabled/);
  assert.match(tile, /aria-expanded="false"/);
  assert.doesNotMatch(html, /Unggah hiasan dulu di Aset/);
});
