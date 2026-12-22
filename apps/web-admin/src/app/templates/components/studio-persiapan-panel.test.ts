import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioPersiapanPanel } from './studio-persiapan-panel';
import { createBlock } from '../utils/studio-blocks';
import { createEditorSnapshot, createPresetConfig, getPresetIds } from '../utils/template-studio-model';

const render = (renderRevision?: 1 | 2) => {
  const cfg = createPresetConfig(getPresetIds()[0]);
  const config = {
    ...cfg,
    layoutMode: 'blocks' as const,
    blocks: [{ ...createBlock('cover'), elements: [] }],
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
