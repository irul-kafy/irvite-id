import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { lightboxKeyAction, shouldOpenLightbox } from './gallery-lightbox';
import { GalleryLightbox, GalleryLightboxDialog } from './GalleryLightbox';

describe('shouldOpenLightbox', () => {
  const tap = { editing: false, dragged: false, isPlaceholder: false };

  it('opens on a plain tap on the public page', () => {
    assert.equal(shouldOpenLightbox(tap), true);
  });

  it('never opens while the studio is editing', () => {
    assert.equal(shouldOpenLightbox({ ...tap, editing: true }), false);
  });

  it('does not open after a mouse drag', () => {
    assert.equal(shouldOpenLightbox({ ...tap, dragged: true }), false);
  });

  it('does not open for placeholder cells', () => {
    assert.equal(shouldOpenLightbox({ ...tap, isPlaceholder: true }), false);
  });
});

describe('lightboxKeyAction', () => {
  it('Escape closes', () => {
    assert.deepEqual(lightboxKeyAction('Escape', 0, 3), { type: 'close' });
  });

  it('ArrowRight / ArrowLeft move one photo', () => {
    assert.deepEqual(lightboxKeyAction('ArrowRight', 0, 3), { type: 'go', index: 1 });
    assert.deepEqual(lightboxKeyAction('ArrowLeft', 2, 3), { type: 'go', index: 1 });
  });

  it('clamps at the ends', () => {
    assert.deepEqual(lightboxKeyAction('ArrowRight', 2, 3), { type: 'go', index: 2 });
    assert.deepEqual(lightboxKeyAction('ArrowLeft', 0, 3), { type: 'go', index: 0 });
  });

  it('ignores other keys', () => {
    assert.equal(lightboxKeyAction('a', 0, 3), null);
    assert.equal(lightboxKeyAction('Enter', 1, 3), null);
  });
});

describe('GalleryLightbox markup', () => {
  const photos = [
    { src: '/a.jpg', alt: 'Foto galeri 1' },
    { src: '/b.jpg', alt: 'Foto galeri 2' },
    { src: '/c.jpg', alt: 'Foto galeri 3' },
  ];
  const noop = () => undefined;

  it('renders a modal dialog with close, arrows, counter and contained photos', () => {
    const html = renderToStaticMarkup(
      React.createElement(GalleryLightboxDialog, { photos, startIndex: 1, onClose: noop }),
    );
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.match(html, /aria-label="Foto layar penuh"/);
    assert.match(html, /aria-label="Tutup"/);
    assert.match(html, /aria-label="Foto sebelumnya"/);
    assert.match(html, /aria-label="Foto berikutnya"/);
    assert.match(html, />2 \/ 3</);
    assert.equal((html.match(/class="gt-lightbox__img"/g) ?? []).length, 3);
    assert.match(html, /src="\/c.jpg"/);
  });

  it('eager-loads the current photo and its neighbours, lazy-loads the rest', () => {
    const five = [...photos, { src: '/d.jpg', alt: 'Foto galeri 4' }, { src: '/e.jpg', alt: 'Foto galeri 5' }];
    const html = renderToStaticMarkup(
      React.createElement(GalleryLightboxDialog, { photos: five, startIndex: 2, onClose: noop }),
    );
    const loading = [...html.matchAll(/<img[^>]*loading="(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(loading, ['lazy', 'eager', 'eager', 'eager', 'lazy']);
  });

  it('end arrows stay focusable (aria-disabled, not disabled)', () => {
    const html = renderToStaticMarkup(
      React.createElement(GalleryLightboxDialog, { photos, startIndex: 0, onClose: noop }),
    );
    assert.doesNotMatch(html, /\sdisabled=""/);
    assert.match(html, /aria-label="Foto sebelumnya" aria-disabled="true"/);
    assert.doesNotMatch(html, /aria-label="Foto berikutnya" aria-disabled/);
  });

  it('hides the arrows for a single photo', () => {
    const html = renderToStaticMarkup(
      React.createElement(GalleryLightboxDialog, { photos: photos.slice(0, 1), startIndex: 0, onClose: noop }),
    );
    assert.doesNotMatch(html, /Foto sebelumnya|Foto berikutnya/);
    assert.match(html, />1 \/ 1</);
  });

  it('renders nothing on the server (portal only after mount)', () => {
    const html = renderToStaticMarkup(React.createElement(GalleryLightbox, { photos, startIndex: 0, onClose: noop }));
    assert.equal(html, '');
  });
});
