/* eslint-disable @typescript-eslint/no-explicit-any */
require.extensions['.css'] = (module: any) => {
  module.exports = {};
};

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeConfig } from '../../utils/config-normalizer';

test('Fase C2 Review Focus 5: hidden elements are omitted by BlocksRenderer while locked elements render no resize/rotate handles', async () => {
  const { BlocksRenderer } = await import('./BlocksRenderer');
  const { InteractiveBlockElementBox } = await import('./InteractiveBlockElementBox');

  const normalized = normalizeConfig({
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
    sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
    blocks: [
      { id: 'blk_cov', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
      {
        id: 'blk_main',
        kind: 'custom',
        label: 'Utama',
        height: { mode: 'fixed', px: 500 },
        elements: [
          {
            id: 'el_hidden',
            kind: 'text',
            label: 'Rahasia',
            text: 'Teks tersembunyi',
            scope: 'page',
            positionMode: 'free',
            hidden: true,
            x: 20,
            y: 40,
            width: 200,
            zIndex: 3,
            opacity: 1,
          },
          {
            id: 'el_locked',
            kind: 'text',
            label: 'Terkunci',
            text: 'Teks terkunci',
            scope: 'page',
            positionMode: 'free',
            locked: true,
            x: 20,
            y: 120,
            width: 200,
            zIndex: 2,
            opacity: 1,
          },
          {
            id: 'el_unlocked',
            kind: 'text',
            label: 'Terbuka',
            text: 'Teks biasa',
            scope: 'page',
            positionMode: 'free',
            x: 20,
            y: 200,
            width: 200,
            zIndex: 1,
            opacity: 1,
          },
        ],
      },
    ],
  });

  const renderHtml = (isPreview: boolean, selectedId: string | null) =>
    renderToStaticMarkup(
      React.createElement(BlocksRenderer, {
        blocks: normalized.blocks ?? [],
        isOpened: true,
        renderRevision: 2,
        onOpenCover: () => {},
        renderElement: (el) => React.createElement('span', null, el.text ?? el.label),
        renderWidget: () => null,
        resolveImageAsset: () => undefined,
        themeBackground: '#fff8f0',
        isPreview,
        selectedLayerId: selectedId,
        selectedLayerIds: selectedId ? [selectedId] : [],
        selectedBlockId: 'blk_main',
        scrollToBlockId: null,
        renderFreeElement: isPreview ? (boxProps) => React.createElement(InteractiveBlockElementBox, boxProps) : undefined,
      }),
    );

  // Public view: hidden element is never rendered
  const publicHtml = renderHtml(false, null);
  assert.doesNotMatch(publicHtml, /el_hidden/);
  assert.doesNotMatch(publicHtml, /Teks tersembunyi/);
  assert.match(publicHtml, /Teks terkunci/);

  // Preview view with locked element selected: marked data-locked="true", zero resize/rotate handles
  const lockedSelectedHtml = renderHtml(true, 'el_locked');
  assert.doesNotMatch(lockedSelectedHtml, /el_hidden/);
  assert.match(lockedSelectedHtml, /data-element-id="el_locked"[^>]*data-locked="true"/);
  assert.doesNotMatch(lockedSelectedHtml, /gt-blk-handle/);

  // Preview view with unlocked element selected: handles ARE rendered
  const unlockedSelectedHtml = renderHtml(true, 'el_unlocked');
  assert.match(unlockedSelectedHtml, /gt-blk-handle/);
});
