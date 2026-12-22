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
import { createBlankStudioConfig } from '../../utils/studio-initial';
import type { StudioBlock } from '../../utils/studio-blocks';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';

const blocks = (): StudioBlock[] => [
  { id: 'cover', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
  { id: 'ev', kind: 'eventDetails', label: 'Detail Acara', height: { mode: 'auto' }, elements: [] },
];

const configOf = (renderRevision?: 1 | 2): TemplateConfigV1 => {
  const base = createBlankStudioConfig();
  const next = { ...base, blocks: blocks() } as TemplateConfigV1;
  if (renderRevision === undefined) delete (next as { renderRevision?: number }).renderRevision;
  else next.renderRevision = renderRevision;
  return next;
};

const render = async (config: TemplateConfigV1) => {
  const { PanelBlocks } = await import('./panel-blocks');
  return renderToStaticMarkup(
    React.createElement(PanelBlocks, {
      config,
      blocks: config.blocks as StudioBlock[],
      selectedBlockId: null,
      dispatch: () => {},
      onSelectBlock: () => {},
    }),
  );
};

test('PanelBlocks rev 2 enables delete and hide of Detail Acara', async () => {
  const html = await render(configOf(2));
  assert.doesNotMatch(html, /disabled=""[^>]*aria-label="Hapus Detail Acara"/);
  assert.doesNotMatch(html, /disabled=""[^>]*aria-label="Sembunyikan Detail Acara"/);
  assert.doesNotMatch(html, /tidak bisa dihapus"[^>]*aria-label="Hapus Detail Acara"/);
  assert.match(html, /disabled=""[^>]*aria-label="Hapus Sampul"/);
});

test('PanelBlocks rev 1 keeps disabled buttons', async () => {
  for (const rev of [1, undefined] as const) {
    const html = await render(configOf(rev));
    assert.match(html, /disabled=""[^>]*aria-label="Hapus Detail Acara"/);
    assert.match(html, /disabled=""[^>]*aria-label="Sembunyikan Detail Acara"/);
    assert.match(html, /title="Detail Acara tidak bisa dihapus"/);
    assert.match(html, /title="Detail Acara tidak bisa disembunyikan"/);
  }
});
