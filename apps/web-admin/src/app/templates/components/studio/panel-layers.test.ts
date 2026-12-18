/* eslint-disable @typescript-eslint/no-explicit-any */
const fontPath = require.resolve('next/font/google');
const fakeFont = (name: string) => () => ({ className: `font-${name}`, style: { fontFamily: name } });
require.cache[fontPath] = {
  id: fontPath,
  filename: fontPath,
  loaded: true,
  exports: {
    Inter: fakeFont('inter'),
    Playfair_Display: fakeFont('playfair'),
    Lora: fakeFont('lora'),
    Montserrat: fakeFont('montserrat'),
    Cormorant_Garamond: fakeFont('cormorant'),
    Plus_Jakarta_Sans: fakeFont('jakarta'),
  },
} as any;

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement } from '../../utils/template-studio-model';
import type { StudioBlock } from '../../utils/studio-blocks';

function mkEl(id: string, over: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id,
    kind: 'shape',
    label: id,
    scope: 'page',
    positionMode: 'free',
    x: 40,
    y: 40,
    width: 100,
    heightPx: 60,
    zIndex: 1,
    opacity: 1,
    ...over,
  };
}

function mkBlock(elements: CanvasElement[]): StudioBlock {
  return {
    id: 'blk_test',
    kind: 'custom',
    label: 'Acara Utama',
    height: { mode: 'fixed', px: 600 },
    elements,
  };
}

test('PanelLayers: renders clear Indonesian empty state when selected block has no elements', async () => {
  const { PanelLayers } = await import('./panel-layers');
  const html = renderToStaticMarkup(
    React.createElement(PanelLayers, {
      block: mkBlock([]),
      selectedElementIds: [],
      images: [],
      ornaments: [],
      dispatch: () => {},
    }),
  );
  assert.match(html, /Acara Utama/);
  assert.match(html, /Belum ada elemen di bagian ini/);
});

test('PanelLayers: renders mode badges, OOB badge, group marker, selection state, and accessible Indonesian controls', async () => {
  const { PanelLayers } = await import('./panel-layers');
  const block = mkBlock([
    mkEl('el_flow', { kind: 'widget', widgetKey: 'eventDetails', label: 'Detail Acara', positionMode: 'flow' }),
    mkEl('el_sticky', { kind: 'divider', label: 'Pembatas', positionMode: 'sticky', zIndex: 2 }),
    mkEl('el_grp1', { kind: 'text', label: 'Judul', text: 'Sifa & Satya', zIndex: 5, groupId: 'grp_1' }),
    mkEl('el_oob', {
      kind: 'shape',
      label: 'Kotak Miring',
      x: 10,
      y: 100,
      width: 100,
      heightPx: 100,
      rotation: 45,
      zIndex: 8,
      groupId: 'grp_1',
      hidden: true,
      locked: true,
    }),
  ]);

  const html = renderToStaticMarkup(
    React.createElement(PanelLayers, {
      block,
      selectedElementIds: ['el_grp1'],
      images: [],
      ornaments: [],
      dispatch: () => {},
    }),
  );

  // Order: free el_oob (z=8) -> el_grp1 (z=5), then the flow list in array order: el_flow, el_sticky
  const idxOob = html.indexOf('Kotak Miring');
  const idxGrp1 = html.indexOf('Sifa &amp; Satya');
  const idxSticky = html.indexOf('Pembatas');
  const idxFlow = html.indexOf('Detail Acara');
  assert.ok(idxOob >= 0 && idxOob < idxGrp1 && idxGrp1 < idxFlow && idxFlow < idxSticky);
  // The sticky row sits in the flow list, not in the free stack (review I1).
  const flowListStart = html.indexOf('aria-label="Daftar lapisan ikut alur"');
  assert.ok(flowListStart >= 0 && flowListStart < idxFlow && flowListStart < idxSticky);

  // Badges: Bebas, Lengket, Ikut alur, Keluar batas, Grup
  assert.match(html, /Bebas/);
  assert.match(html, /Lengket/);
  assert.match(html, /Ikut alur/);
  assert.match(html, /Keluar batas/);
  assert.match(html, /Grup/);

  // Accessible Indonesian labels for hide/show, lock/unlock, reorder up/down, delete
  assert.match(html, /aria-label="Tampilkan Kotak Miring"/);
  assert.match(html, /aria-label="Buka kunci Kotak Miring"/);
  assert.match(html, /aria-label="Sembunyikan Sifa &amp; Satya"/);
  assert.match(html, /aria-label="Kunci Sifa &amp; Satya"/);
  assert.match(html, /aria-label="Naikkan urutan Sifa &amp; Satya"/);
  assert.match(html, /aria-label="Turunkan urutan Sifa &amp; Satya"/);
  assert.match(html, /disabled=""[^>]*aria-label="Hapus Detail Acara"/);

  // Selected row marked active
  assert.match(html, /data-layer-id="el_grp1"[^>]*class="[^"]*is-selected/);
});

test('StudioRightPanel: renders Bagian/Elemen and Lapisan tabs and switches views', async () => {
  const { StudioRightPanel } = await import('./studio-panels');
  const inspectorHtml = renderToStaticMarkup(
    React.createElement(
      StudioRightPanel,
      {
        activeTab: 'inspector',
        onTabChange: () => {},
        hasSelectedElement: false,
        layerCount: 3,
        layersView: React.createElement('div', null, 'ISI_LAPISAN'),
      },
      React.createElement('div', null, 'ISI_PENGATURAN'),
    ),
  );
  assert.match(inspectorHtml, /Bagian/);
  assert.match(inspectorHtml, /Lapisan/);
  assert.match(inspectorHtml, /ISI_PENGATURAN/);
  assert.doesNotMatch(inspectorHtml, /ISI_LAPISAN/);

  const layersHtml = renderToStaticMarkup(
    React.createElement(
      StudioRightPanel,
      {
        activeTab: 'lapisan',
        onTabChange: () => {},
        hasSelectedElement: true,
        layerCount: 3,
        layersView: React.createElement('div', null, 'ISI_LAPISAN'),
      },
      React.createElement('div', null, 'ISI_PENGATURAN'),
    ),
  );
  assert.match(layersHtml, /Elemen/);
  assert.match(layersHtml, /ISI_LAPISAN/);
  assert.doesNotMatch(layersHtml, /ISI_PENGATURAN/);
});
