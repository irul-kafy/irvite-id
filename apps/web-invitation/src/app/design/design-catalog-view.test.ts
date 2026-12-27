import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getCatalogTemplates } from '../../catalog';
import { DesignCatalogView } from './design-catalog-view';
import { resolvePortalPreviewSrc } from '../../components/portal/preview-bridge';

describe('DesignCatalogView with admin-created Studio templates', () => {
  const templates = getCatalogTemplates();

  it('hides the Studio filter chip when no admin Studio templates are published', () => {
    const html = renderToStaticMarkup(
      createElement(DesignCatalogView, { templates, studioTemplates: [] }),
    );
    assert.doesNotMatch(html, />Studio</);
    assert.doesNotMatch(html, /Bisa diedit di Studio/);
  });

  it('shows Studio templates with Pakai and Demo links alongside the 6 built-in designs', () => {
    const studioId = '33333333-3333-4333-8333-333333333333';
    const html = renderToStaticMarkup(
      createElement(DesignCatalogView, {
        templates,
        studioTemplates: [
          {
            id: studioId,
            name: 'Karya Senja',
            themeCode: 'custom-senja',
            previewImageUrl: null,
          },
        ],
      }),
    );
    assert.match(html, />Studio</);
    assert.match(html, /Karya Senja/);
    assert.match(html, /Bisa diedit di Studio/);
    assert.ok(html.includes(`href="/undangan-saya/baru?template=${studioId}"`));
    assert.ok(html.includes(`href="/templates/custom/${studioId}"`));
  });
});

describe('resolvePortalPreviewSrc', () => {
  it('appends templateId query param when trying an admin Studio template', () => {
    assert.equal(
      resolvePortalPreviewSrc('/undangan-saya/ev-1/pratinjau', 2, null),
      '/undangan-saya/ev-1/pratinjau?v=2',
    );
    assert.equal(
      resolvePortalPreviewSrc(
        '/undangan-saya/ev-1/pratinjau',
        2,
        '33333333-3333-4333-8333-333333333333',
      ),
      '/undangan-saya/ev-1/pratinjau?v=2&templateId=33333333-3333-4333-8333-333333333333',
    );
  });
});
