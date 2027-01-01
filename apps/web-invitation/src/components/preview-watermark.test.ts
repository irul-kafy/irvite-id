import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PreviewWatermark, shouldShowPreviewWatermark } from './preview-watermark';

const APP_SRC = join(__dirname, '..');

describe('shouldShowPreviewWatermark', () => {
  it('shows watermark on unpaid or cancelled owner preview and hides when activated', () => {
    assert.equal(shouldShowPreviewWatermark({ kind: 'owner-preview', isActivated: false }), true);
    assert.equal(shouldShowPreviewWatermark({ kind: 'owner-preview', isActivated: true }), false);
  });

  it('shows watermark on public demo and hides in admin demo', () => {
    assert.equal(shouldShowPreviewWatermark({ kind: 'demo', adminMode: false }), true);
    assert.equal(shouldShowPreviewWatermark({ kind: 'demo', adminMode: true }), false);
  });

  it('never shows watermark on guest invitations', () => {
    assert.equal(shouldShowPreviewWatermark({ kind: 'guest' }), false);
  });
});

describe('PreviewWatermark rendering', () => {
  it('renders non-blocking IRVITE overlay when show is true', () => {
    const html = renderToStaticMarkup(
      createElement(PreviewWatermark, {
        show: true,
        note: 'Pratinjau simulasi bertanda air IRVITE.',
        dataPortalActive: true,
      }),
    );
    assert.match(html, /data-preview-watermark="true"/);
    assert.match(html, /data-portal-watermark="active"/);
    assert.match(html, /IRVITE/);
    assert.match(html, /pointer-events:\s*none/i);
    assert.match(html, /Pratinjau simulasi bertanda air IRVITE\./);
  });

  it('keeps the note above the menus of the designs and lets it use the full width', () => {
    const html = renderToStaticMarkup(createElement(PreviewWatermark, { show: true, note: 'Catatan' }));
    const style = html.match(/style="([^"]*)">Catatan</)?.[1] ?? '';
    // The tallest menu (Opaline Nocturne) ends 82px above the bottom edge.
    const bottom = Number(style.match(/(?:^|;)bottom:calc\((\d+)px/)?.[1]);
    assert.ok(bottom > 82, style);
    // `left: 50%` would leave only half of the phone for the text, and it wrapped onto four lines.
    assert.doesNotMatch(style, /left:50%/);
  });

  it('renders fixed variant for standalone owner preview', () => {
    const html = renderToStaticMarkup(
      createElement(PreviewWatermark, { show: true, variant: 'fixed' }),
    );
    assert.match(html, /position:\s*fixed/i);
    assert.match(html, /pointer-events:\s*none/i);
    assert.match(html, /IRVITE/);
  });

  it('renders nothing when show is false', () => {
    const html = renderToStaticMarkup(createElement(PreviewWatermark, { show: false }));
    assert.equal(html, '');
  });
});

describe('Tahap 3 watermark & studio bar contracts', () => {
  it('guest invitation pages never import or render PreviewWatermark', () => {
    const publicEventPage = readFileSync(join(APP_SRC, 'app/e/[slug]/page.tsx'), 'utf8');
    const personalInvPage = readFileSync(join(APP_SRC, 'app/i/[uniqueCode]/page.tsx'), 'utf8');
    assert.doesNotMatch(publicEventPage, /PreviewWatermark|preview-watermark/);
    assert.doesNotMatch(personalInvPage, /PreviewWatermark|preview-watermark/);
  });

  it('owner preview page gates LivePreviewFrame watermark using server isActivated', () => {
    const pageSrc = readFileSync(join(APP_SRC, 'app/undangan-saya/[id]/pratinjau/page.tsx'), 'utf8');
    const frameSrc = readFileSync(join(APP_SRC, 'components/portal/live-preview-frame.tsx'), 'utf8');
    assert.match(pageSrc, /shouldShowPreviewWatermark\(\{\s*kind:\s*'owner-preview',\s*isActivated/);
    assert.match(pageSrc, /showWatermark=\{showWatermark\}/);
    assert.match(frameSrc, /PreviewWatermark/);
    assert.match(frameSrc, /show=\{showWatermark && !delegatedToParent\}/);
    assert.match(frameSrc, /\[data-portal-watermark="active"\]/);
  });

  it('template customizer studio shows watermark for non-admin demo, uses Design back link, and explains watermark', () => {
    const src = readFileSync(join(APP_SRC, 'components/template-customizer-studio.tsx'), 'utf8');
    assert.match(src, /PreviewWatermark/);
    assert.match(src, /shouldShowPreviewWatermark\(\{\s*kind:\s*'demo',\s*adminMode\s*\}\)/);
    assert.match(src, /href="\/design"/);
    assert.match(src, />Design</);
    assert.doesNotMatch(src, /href="\/templates"|Katalog/);
    assert.match(src, /note="[^"]*IRVITE[^"]*"/);
  });

  it('portal preview pane mounts PreviewWatermark gated by event.isActivated', () => {
    const src = readFileSync(join(APP_SRC, 'components/portal/preview-pane.tsx'), 'utf8');
    assert.match(src, /PreviewWatermark/);
    assert.match(src, /shouldShowPreviewWatermark\(\{\s*kind:\s*'owner-preview',\s*isActivated:\s*event\.isActivated,?\s*\}\)/);
    assert.match(src, /dataPortalActive/);
  });

  it('template customizer studio CSS handles 800px tablet toolbar width cleanly', () => {
    const css = readFileSync(join(APP_SRC, 'components/template-customizer-studio.css'), 'utf8');
    assert.match(css, /@media\s*\(\s*max-width:\s*1180px\s*\)/);
    assert.match(css, /@media\s*\(\s*max-width:\s*960px\s*\)/);
    const tabletBlockStart = css.indexOf('@media (max-width: 1180px)');
    const mobileBlockStart = css.indexOf('@media (max-width: 768px)');
    assert.ok(tabletBlockStart >= 0 && mobileBlockStart > tabletBlockStart);
    const tabletSection = css.slice(tabletBlockStart, mobileBlockStart);
    assert.match(tabletSection, /\.irv-studio-btn__label-short\s*\{\s*display:\s*inline;/);
    assert.match(tabletSection, /\.irv-studio-btn__label-full\s*\{\s*display:\s*none;/);
  });
});
