import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioPersiapanPanel } from './studio-persiapan-panel';
import { createBlock, type StudioBlock } from '../utils/studio-blocks';
import { createElementPreset } from '../utils/element-presets';
import { createEditorSnapshot, createPresetConfig, getPresetIds } from '../utils/template-studio-model';

const render = (renderRevision?: 1 | 2, extraBlocks: StudioBlock[] = [], forEvent = false) => {
  const cfg = createPresetConfig(getPresetIds()[0]);
  const config = {
    ...cfg,
    layoutMode: 'blocks' as const,
    blocks: [{ ...createBlock('cover'), elements: [] }, ...extraBlocks],
    ...(renderRevision ? { renderRevision } : {}),
  };
  return renderToStaticMarkup(
    React.createElement(StudioPersiapanPanel, {
      snapshot: createEditorSnapshot('Template uji', config),
      hasBackground: false,
      hasMusic: false,
      ornamentCount: 0,
      onJumpToTab: () => undefined,
      onSave: () => undefined,
      saving: false,
      forEvent,
    }),
  );
};

test('StudioPersiapanPanel rev 2 empty cover shows the bawaan subtitle', () => {
  const html = render(2);
  assert.match(html, /memakai tombol bawaan/);
  assert.doesNotMatch(html, /Tamu tidak bisa masuk dari sampul/);
});

test('StudioPersiapanPanel rev 1 empty cover keeps the missing-opener subtitle', () => {
  const html = render(1);
  assert.match(html, /Tamu tidak bisa masuk dari sampul/);
});

test('StudioPersiapanPanel tells where to fix a menu and a music button', () => {
  const theme = createPresetConfig(getPresetIds()[0]).theme;
  const html = render(2, [
    { ...createBlock('custom'), elements: [createElementPreset('navMenu', theme), createElementPreset('musicToggle', theme)] },
  ]);
  const helpAfter = (title: string) => html.split(`<strong>${title}</strong><span>`)[1]?.split('</span>')[0];
  assert.strictEqual(helpAfter('Menu kosong'), 'Klik menu di kanvas, lalu perbaiki itemnya di tab Isi.');
  assert.strictEqual(helpAfter('Tombol musik tidak punya lagu'), 'Unggah lagu di panel Aset, atau hapus tombol dan aksi musiknya.');
});

test('StudioPersiapanPanel of an event leaves out what only the catalog needs', () => {
  const html = render(2, [], true);
  assert.doesNotMatch(html, /Kategori Template|Contoh Mempelai|katalog|Template/);
  assert.match(html, /sebelum menayangkan desain/);
  assert.match(html, />Simpan draf<\/button>/);
  assert.match(render(2), /Kategori Template/);
});
