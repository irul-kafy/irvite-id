/* eslint-disable @typescript-eslint/no-explicit-any */
require.extensions['.css'] = (module: any) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
};

// next/font only works inside the Next build
const fontPath = require.resolve('next/font/google');
require.cache[fontPath] = {
  id: fontPath,
  filename: fontPath,
  loaded: true,
  exports: new Proxy({}, { get: () => () => ({ className: 'font', variable: 'font', style: { fontFamily: 'font' } }) }),
} as any;

import { it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { buildPackageDemoFixture } from '../preview/package-demo-fixture';

const COVER = /role="dialog" aria-label="Undangan Digital"/;
const template = { id: 't1', name: 'Uji', themeCode: 'UJI', config: null, assets: [] } as any;

it('the demo of a studio design starts on its cover, like the invitation a guest gets', async () => {
  const { TemplateCustomizerStudio } = await import('./template-customizer-studio');
  const html = renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} } as any },
      React.createElement(TemplateCustomizerStudio, {
        themeCode: 'UJI',
        templateSlug: 'custom-t1',
        templateDisplayName: 'Uji',
        templateCategory: 'Uji',
        initialFixture: buildPackageDemoFixture(template),
      } as any),
    ),
  );
  assert.ok(COVER.test(html), 'no cover in the demo');
});

it('the preview in the client portal still opens on the page being edited', async () => {
  const { RenderTheme } = await import('../renderers/registry');
  const html = renderToStaticMarkup(
    React.createElement(RenderTheme, {
      themeCode: 'UJI',
      data: buildPackageDemoFixture(template),
      isPreview: true,
      mode: 'PUBLIC',
    } as any),
  );
  assert.ok(!COVER.test(html), 'the portal preview is stuck behind the cover');
});
