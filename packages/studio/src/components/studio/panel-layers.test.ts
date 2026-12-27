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

test('review M5: right panel tabs are a proper tablist with roving tabindex and a labelled tabpanel', async () => {
  const { StudioRightPanel, nextRightTab } = await import('./studio-panels');
  const html = renderToStaticMarkup(
    React.createElement(
      StudioRightPanel,
      {
        activeTab: 'lapisan',
        onTabChange: () => {},
        hasSelectedElement: false,
        layerCount: 2,
        layersView: React.createElement('div', null, 'ISI_LAPISAN'),
      },
      React.createElement('div', null, 'ISI_PENGATURAN'),
    ),
  );
  assert.match(html, /role="tablist"/);
  assert.match(html, /id="sx-right-tab-inspector"[^>]*aria-selected="false"[^>]*aria-controls="sx-right-tabpanel"[^>]*tabindex="-1"/);
  assert.match(html, /id="sx-right-tab-lapisan"[^>]*aria-selected="true"[^>]*aria-controls="sx-right-tabpanel"[^>]*tabindex="0"/);
  assert.match(html, /role="tabpanel"[^>]*id="sx-right-tabpanel"[^>]*aria-labelledby="sx-right-tab-lapisan"/);
  // ←/→ (and Home/End) move between the two tabs.
  assert.strictEqual(nextRightTab('inspector', 'ArrowRight'), 'lapisan');
  assert.strictEqual(nextRightTab('lapisan', 'ArrowRight'), 'inspector');
  assert.strictEqual(nextRightTab('lapisan', 'ArrowLeft'), 'inspector');
  assert.strictEqual(nextRightTab('lapisan', 'Home'), 'inspector');
  assert.strictEqual(nextRightTab('inspector', 'End'), 'lapisan');
  assert.strictEqual(nextRightTab('inspector', 'Enter'), null);
});

test('review M7/M2/M4: edge step buttons stay focusable, eventDetails cannot be hidden, library ornament thumb URL', async () => {
  const { PanelLayers } = await import('./panel-layers');
  const render = (elements: CanvasElement[], invitationOrigin?: string) =>
    renderToStaticMarkup(
      React.createElement(PanelLayers, {
        block: mkBlock(elements),
        selectedElementIds: [],
        images: [],
        ornaments: [],
        invitationOrigin,
        dispatch: () => {},
      }),
    );
  const html = render([
    mkEl('a', { label: 'Atas', zIndex: 2 }),
    mkEl('b', { label: 'Bawah', zIndex: 1 }),
    mkEl('ev', { kind: 'widget', widgetKey: 'eventDetails', label: 'Detail Acara', positionMode: 'flow' }),
  ]);
  // M7: the top row's ↑ is aria-disabled (not disabled) so focus is not dropped after moving to the top.
  assert.match(html, /aria-disabled="true"[^>]*aria-label="Naikkan urutan Atas"/);
  assert.doesNotMatch(html, /disabled=""[^>]*aria-label="Naikkan urutan Atas"/);
  assert.match(html, /aria-disabled="true"[^>]*aria-label="Turunkan urutan Bawah"/);
  assert.match(html, /data-layer-step="up"/);
  // M2: the required eventDetails widget cannot be hidden (same rule as delete).
  assert.match(html, /disabled=""[^>]*aria-label="Sembunyikan Detail Acara"/);
  // …but a hidden one (older data) can still be shown again.
  const hiddenEv = render([mkEl('ev', { kind: 'widget', widgetKey: 'eventDetails', label: 'Detail Acara', positionMode: 'flow', hidden: true })]);
  assert.doesNotMatch(hiddenEv, /disabled=""[^>]*aria-label="Tampilkan Detail Acara"/);
  // Hidden rows can still be deleted.
  const hiddenShape = render([mkEl('h', { label: 'Kotak', hidden: true })]);
  assert.doesNotMatch(hiddenShape, /disabled=""[^>]*aria-label="Hapus Kotak"/);
  // M4: library ornament thumbnail uses the shared URL helper (no double slash).
  const orn = render([mkEl('o', { kind: 'ornament', label: 'Bunga', libraryKey: 'floral-corner' })], 'http://inv.test/');
  assert.match(orn, /http:\/\/inv\.test\/ornaments\/library\/floral-corner\.svg/);
  const themed = renderToStaticMarkup(
    React.createElement(PanelLayers, {
      block: mkBlock([mkEl('o', { kind: 'ornament', label: 'Bunga', libraryKey: 'floral-corner' })]),
      selectedElementIds: [],
      images: [],
      invitationOrigin: 'http://inv.test',
      ornamentColor: '#aa8844',
      dispatch: () => {},
    }),
  );
  assert.match(themed, /background-color:#aa8844/);
});

test('PanelLayers eventDetailsOptional enables hide and delete of the eventDetails widget', async () => {
  const { PanelLayers } = await import('./panel-layers');
  const render = (eventDetailsOptional?: boolean) =>
    renderToStaticMarkup(
      React.createElement(PanelLayers, {
        block: mkBlock([mkEl('ev', { kind: 'widget', widgetKey: 'eventDetails', label: 'Detail Acara', positionMode: 'flow' })]),
        selectedElementIds: [],
        images: [],
        ornaments: [],
        eventDetailsOptional,
        dispatch: () => {},
      }),
    );
  const on = render(true);
  assert.doesNotMatch(on, /disabled=""[^>]*aria-label="Sembunyikan Detail Acara"/);
  assert.doesNotMatch(on, /disabled=""[^>]*aria-label="Hapus Detail Acara"/);
  const off = render();
  assert.match(off, /disabled=""[^>]*aria-label="Sembunyikan Detail Acara"/);
  assert.match(off, /disabled=""[^>]*aria-label="Hapus Detail Acara"/);
});
