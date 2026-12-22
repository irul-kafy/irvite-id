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
import { createBlankStudioConfig } from '../../utils/studio-initial';
import type { StudioBlock } from '../../utils/studio-blocks';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';

const block: StudioBlock = { id: 'ev', kind: 'eventDetails', label: 'Detail Acara', height: { mode: 'auto' }, elements: [] };

const toggleProps = async (renderRevision: 1 | 2) => {
  const { BlockInspector } = await import('./block-inspector');
  const { Toggle } = await import('./inspector-controls');
  const config = { ...createBlankStudioConfig(), renderRevision } as TemplateConfigV1;
  const tree = BlockInspector({
    block,
    config,
    tab: 'isi',
    onTabChange: () => {},
    dispatch: () => {},
    images: [],
    uploading: false,
    onUploadImage: async () => null,
    onOpenAssets: () => {},
  });
  let found: Record<string, unknown> | null = null;
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (React.isValidElement(n)) {
      const e = n as React.ReactElement<Record<string, unknown>>;
      if (e.type === Toggle && e.props.label === 'Sembunyikan bagian') found = e.props;
      walk(e.props.children);
    }
  };
  walk(tree);
  assert.ok(found, 'toggle present');
  return found as unknown as Record<string, unknown>;
};

test('BlockInspector rev 2 hide toggle enabled for Detail Acara', async () => {
  const p = await toggleProps(2);
  assert.ok(!p.disabled);
  assert.equal(p.title, undefined);
});

test('BlockInspector rev 1 hide toggle disabled for Detail Acara', async () => {
  const p = await toggleProps(1);
  assert.equal(p.disabled, true);
  assert.equal(p.title, 'Detail Acara tidak bisa disembunyikan');
});
