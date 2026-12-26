import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultGalleryMedia,
  aspectOptionsFor,
  effectiveAspect,
  galleryMediaPhotos,
  galleryPages,
  galleryPhotosFor,
  heroPhotoOf,
  gallerySettings,
  isSlideLayout,
  perPage,
  placeholderCount,
  SLIDE_LAYOUTS,
} from './gallery-model';
import type { GalleryLayout } from '../../preview/preview-types';

const SLIDES: GalleryLayout[] = ['slide', 'slidePreview', 'slideDown4', 'slideLeft4'];
const GRIDS: GalleryLayout[] = ['grid2', 'grid3'];

describe('galleryPages', () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => i);

  it('0, 1, 2 items', () => {
    assert.deepEqual(galleryPages([], 4), []);
    assert.deepEqual(galleryPages(['a'], 4), [['a']]);
    assert.deepEqual(galleryPages(['a', 'b'], 4), [['a', 'b']]);
  });

  it('5 items make a full page and a page of one', () => {
    assert.deepEqual(galleryPages(items(5), 4), [[0, 1, 2, 3], [4]]);
  });

  it('60 items make 15 full pages', () => {
    const pages = galleryPages(items(60), 4);
    assert.equal(pages.length, 15);
    assert.ok(pages.every((p) => p.length === 4));
    assert.deepEqual(pages.flat(), items(60));
  });

  it('size below 1 is treated as 1', () => {
    assert.deepEqual(galleryPages(['a', 'b'], 0), [['a'], ['b']]);
  });
});

describe('effectiveAspect', () => {
  it('masonry is always original', () => {
    assert.equal(effectiveAspect('masonry', '1:1'), 'original');
    assert.equal(effectiveAspect('masonry', undefined), 'original');
  });

  it('slideLeft4 is always 1:2', () => {
    assert.equal(effectiveAspect('slideLeft4', '4:5'), '1:2');
    assert.equal(effectiveAspect('slideLeft4', undefined), '1:2');
  });

  it('grids and slideDown4 turn original into 1:1', () => {
    for (const layout of [...GRIDS, 'slideDown4' as const]) {
      assert.equal(effectiveAspect(layout, 'original'), '1:1', layout);
      assert.equal(effectiveAspect(layout, '16:9'), '16:9', layout);
    }
  });

  it('slide and slidePreview keep the aspect, original included', () => {
    for (const layout of ['slide', 'slidePreview'] as const) {
      assert.equal(effectiveAspect(layout, 'original'), 'original');
      assert.equal(effectiveAspect(layout, '3:4'), '3:4');
    }
  });

  it('defaults: 4:5 for slides, 1:1 for grids', () => {
    assert.equal(effectiveAspect('slide', undefined), '4:5');
    assert.equal(effectiveAspect('slidePreview', undefined), '4:5');
    assert.equal(effectiveAspect('slideDown4', undefined), '4:5');
    assert.equal(effectiveAspect('grid2', undefined), '1:1');
    assert.equal(effectiveAspect('grid3', undefined), '1:1');
  });
});

describe('aspectOptionsFor', () => {
  it('masonry and slideLeft4 offer nothing', () => {
    assert.deepEqual(aspectOptionsFor('masonry'), []);
    assert.deepEqual(aspectOptionsFor('slideLeft4'), []);
  });

  it('grids and slideDown4 exclude original', () => {
    for (const layout of [...GRIDS, 'slideDown4' as const]) {
      const opts = aspectOptionsFor(layout);
      assert.ok(!opts.includes('original'), layout);
      assert.ok(opts.includes('1:1'), layout);
    }
  });

  it('slide and slidePreview include original', () => {
    assert.ok(aspectOptionsFor('slide').includes('original'));
    assert.ok(aspectOptionsFor('slidePreview').includes('original'));
  });
});

describe('perPage and placeholderCount', () => {
  it('perPage', () => {
    assert.equal(perPage('slideDown4'), 4);
    assert.equal(perPage('slideLeft4'), 4);
    assert.equal(perPage('slide'), 1);
    assert.equal(perPage('slidePreview'), 1);
  });

  it('placeholderCount', () => {
    assert.deepEqual(
      (['slide', 'slidePreview', 'slideDown4', 'slideLeft4', 'grid2', 'grid3', 'masonry'] as const).map(placeholderCount),
      [1, 1, 4, 4, 4, 6, 6],
    );
  });

  it('every slide layout pages; only slide layouts are paged', () => {
    for (const layout of SLIDE_LAYOUTS) assert.ok(perPage(layout) >= 1);
    assert.deepEqual([...SLIDE_LAYOUTS], SLIDES);
    for (const layout of [...GRIDS, 'masonry' as const]) assert.equal(isSlideLayout(layout), false, layout);
    for (const layout of SLIDES) assert.equal(isSlideLayout(layout), true, layout);
  });
});

describe('galleryPhotosFor', () => {
  const resolveImageAsset = (order: number) => (order === 2 ? '/templates/img2.jpg' : undefined);

  it('preview uses samples and drops unresolvable orders', () => {
    const photos = galleryPhotosFor({
      isPreview: true,
      mediaPhotos: [{ src: '/media/a.jpg' }],
      sampleImageOrders: [2, 9],
      resolveImageAsset,
    });
    assert.deepEqual(photos, [{ src: '/templates/img2.jpg', alt: 'Foto galeri 1' }]);
  });

  it('preview without samples gives no photos', () => {
    assert.deepEqual(
      galleryPhotosFor({ isPreview: true, mediaPhotos: [], sampleImageOrders: undefined, resolveImageAsset }),
      [],
    );
  });

  it('non-preview ignores samples and maps media through /api-proxy', () => {
    const photos = galleryPhotosFor({
      isPreview: false,
      mediaPhotos: [{ src: '/media/a.jpg' }, { src: '/media/b.jpg' }],
      sampleImageOrders: [2],
      resolveImageAsset,
    });
    assert.deepEqual(photos, [
      { src: '/api-proxy/media/a.jpg', alt: 'Foto galeri 1' },
      { src: '/api-proxy/media/b.jpg', alt: 'Foto galeri 2' },
    ]);
  });

  it('non-preview with no media gives []', () => {
    assert.deepEqual(
      galleryPhotosFor({ isPreview: false, mediaPhotos: [], sampleImageOrders: [2], resolveImageAsset }),
      [],
    );
  });
});

describe('galleryMediaPhotos', () => {
  const m = (slot: string | undefined, type: 'PHOTO' | 'VIDEO' | 'THUMBNAIL', src: string) => ({ type, slot, order: 0, src });

  it('uses only gallery-slot PHOTO media: QRIS, hero and slotless photos are excluded', () => {
    const media = [
      m('qris', 'PHOTO', '/media/qris.png'),
      m('hero', 'PHOTO', '/media/hero.jpg'),
      m('gallery', 'PHOTO', '/media/g1.jpg'),
      m(undefined, 'PHOTO', '/media/loose.jpg'),
      m('gallery', 'VIDEO', '/media/g.mp4'),
      m('gallery', 'PHOTO', '/media/g2.jpg'),
    ];
    assert.deepEqual(
      galleryMediaPhotos(media, undefined).map((p) => p.src),
      ['/media/g1.jpg', '/media/g2.jpg'],
    );
  });

  it('prefers mediaBySlot.gallery when present', () => {
    const bySlot = {
      gallery: [m('gallery', 'PHOTO', '/media/s1.jpg'), m('gallery', 'VIDEO', '/media/s.mp4')],
      qris: [m('qris', 'PHOTO', '/media/qris.png')],
    };
    const media = [m('gallery', 'PHOTO', '/media/other.jpg')];
    assert.deepEqual(galleryMediaPhotos(media, bySlot).map((p) => p.src), ['/media/s1.jpg']);
    assert.deepEqual(galleryMediaPhotos(media, { qris: bySlot.qris }).map((p) => p.src), ['/media/other.jpg']);
    assert.deepEqual(galleryMediaPhotos(undefined, undefined), []);
  });
});

describe('gallerySettings', () => {
  it('fills the defaults', () => {
    assert.deepEqual(gallerySettings({}), {
      layout: 'grid2',
      aspect: '1:1',
      gapPx: 8,
      radiusPx: 8,
      autoplay: false,
      intervalSec: 4,
      dots: false,
      arrows: false,
      showTitle: true,
      title: 'Galeri',
    });
  });

  it('autoplay defaults on only for slideDown4; dots/arrows for slide and slidePreview', () => {
    assert.equal(gallerySettings({ galleryLayout: 'slideDown4' }).autoplay, true);
    assert.equal(gallerySettings({ galleryLayout: 'slide' }).autoplay, false);
    for (const layout of ['slide', 'slidePreview'] as const) {
      const s = gallerySettings({ galleryLayout: layout });
      assert.equal(s.dots, true);
      assert.equal(s.arrows, true);
    }
    const d4 = gallerySettings({ galleryLayout: 'slideDown4' });
    // slideDown4 is paged by dots and horizontal swipe; its track never captures page scroll.
    assert.equal(d4.dots, true);
    assert.equal(d4.arrows, false);
    assert.equal(gallerySettings({ galleryLayout: 'slideLeft4' }).dots, false);
  });

  it('an empty or blank title means no heading', () => {
    assert.equal(gallerySettings({ galleryTitle: '' }).showTitle, false);
    assert.equal(gallerySettings({ galleryTitle: '   ' }).showTitle, false);
    const s = gallerySettings({ galleryTitle: '  Momen  ' });
    assert.equal(s.showTitle, true);
    assert.equal(s.title, 'Momen');
    assert.equal(gallerySettings({}).title, 'Galeri');
  });

  it('keeps explicit values', () => {
    const s = gallerySettings({
      galleryLayout: 'grid3',
      galleryAspect: '16:9',
      galleryGapPx: 0,
      galleryRadiusPx: 0,
      galleryAutoplay: false,
      galleryIntervalSec: 7,
      galleryShowTitle: false,
      galleryTitle: 'Momen Kami',
    });
    assert.equal(s.layout, 'grid3');
    assert.equal(s.aspect, '16:9');
    assert.equal(s.gapPx, 0);
    assert.equal(s.radiusPx, 0);
    assert.equal(s.intervalSec, 7);
    assert.equal(s.showTitle, false);
    assert.equal(s.title, 'Momen Kami');
  });
});

describe('defaultGalleryMedia', () => {
  it('shows photos and videos, but never the main photo or the QRIS code', () => {
    const item = (slot: string, type: 'PHOTO' | 'VIDEO' | 'AUDIO') => ({ slot, type, src: `/${slot}` });
    const media = [
      item('hero', 'PHOTO'),
      item('qris', 'PHOTO'),
      item('gallery', 'PHOTO'),
      item('gallery', 'VIDEO'),
      item('bg-music', 'AUDIO'),
    ];
    assert.deepEqual(
      defaultGalleryMedia(media).map((m) => [m.slot, m.type]),
      [
        ['gallery', 'PHOTO'],
        ['gallery', 'VIDEO'],
      ],
    );
    assert.deepEqual(defaultGalleryMedia(undefined), []);
  });
});

describe('galleryPhotosFor with the event\'s own photos in the studio', () => {
  const base = { isPreview: true, realData: true, sampleImageOrders: [2], resolveImageAsset: () => '/templates/sample.jpg' };

  it('shows the event photos, not the samples, and leaves blob URLs alone', () => {
    assert.deepEqual(galleryPhotosFor({ ...base, mediaPhotos: [{ src: 'blob:http://x/1' }] }), [
      { src: 'blob:http://x/1', alt: 'Foto galeri 1' },
    ]);
  });

  it('shows no sample when the event has no photos', () => {
    assert.deepEqual(galleryPhotosFor({ ...base, mediaPhotos: [] }), []);
  });
});

describe('heroPhotoOf', () => {
  const m = (slot: string, type: string) => ({ slot, type, src: `/${slot}` });

  it('never shows the WhatsApp picture on the invitation itself', () => {
    assert.equal(heroPhotoOf([m('wa-preview', 'THUMBNAIL')], undefined), undefined);
    assert.equal(heroPhotoOf([m('wa-preview', 'THUMBNAIL'), m('hero', 'PHOTO')], undefined)?.src, '/hero');
  });

  it('still takes the main photo, or a thumbnail without one', () => {
    assert.equal(heroPhotoOf([m('cover', 'THUMBNAIL')], undefined)?.src, '/cover');
    assert.equal(heroPhotoOf([], { hero: [m('hero', 'PHOTO')] })?.src, '/hero');
  });
});
