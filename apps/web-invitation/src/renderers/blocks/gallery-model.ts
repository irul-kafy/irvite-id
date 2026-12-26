import type { GalleryAspect, GalleryLayout } from '../../preview/preview-types';
import { eventMediaSrc } from '../../utils/media-src';

/** Pure helpers for the gallery widget (`widgetKey: 'gallery'` with a `galleryLayout`). */

export type GalleryPhoto = { src: string; alt: string };

export type EffectiveGalleryAspect = GalleryAspect | '1:2';

/** Gallery fields of an element; every one optional. */
export interface GalleryElementFields {
  galleryLayout?: GalleryLayout;
  galleryAspect?: GalleryAspect;
  galleryGapPx?: number;
  galleryRadiusPx?: number;
  galleryAutoplay?: boolean;
  galleryIntervalSec?: number;
  galleryDots?: boolean;
  galleryArrows?: boolean;
  galleryShowTitle?: boolean;
  galleryTitle?: string;
  sampleImageOrders?: number[];
}

export interface GallerySettings {
  layout: GalleryLayout;
  aspect: GalleryAspect;
  gapPx: number;
  radiusPx: number;
  autoplay: boolean;
  intervalSec: number;
  dots: boolean;
  arrows: boolean;
  showTitle: boolean;
  title: string;
}

const ALL_ASPECTS: readonly GalleryAspect[] = ['original', '1:1', '4:5', '3:4', '16:9'];

export const SLIDE_LAYOUTS = ['slide', 'slidePreview', 'slideDown4', 'slideLeft4'] as const;

/** Paged, swipeable layouts. Grids and masonry are not paged. */
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const isSlideLayout = (layout: GalleryLayout): layout is SlideLayout =>
  (SLIDE_LAYOUTS as readonly GalleryLayout[]).includes(layout);

const defaultAspect = (layout: GalleryLayout): GalleryAspect => (isSlideLayout(layout) ? '4:5' : '1:1');

/** The aspect a layout actually uses (spec §14). */
export function effectiveAspect(layout: GalleryLayout, aspect: GalleryAspect | undefined): EffectiveGalleryAspect {
  if (layout === 'masonry') return 'original';
  if (layout === 'slideLeft4') return '1:2';
  const chosen = aspect ?? defaultAspect(layout);
  if (layout === 'slide' || layout === 'slidePreview') return chosen;
  return chosen === 'original' ? '1:1' : chosen;
}

/** Aspect choices the inspector offers for a layout. */
export function aspectOptionsFor(layout: GalleryLayout): GalleryAspect[] {
  if (layout === 'masonry' || layout === 'slideLeft4') return [];
  if (layout === 'slide' || layout === 'slidePreview') return [...ALL_ASPECTS];
  return ALL_ASPECTS.filter((a) => a !== 'original');
}

/** Photos per slide page. Only slide layouts are paged (see `isSlideLayout`). */
export function perPage(layout: SlideLayout): number {
  return layout === 'slideDown4' || layout === 'slideLeft4' ? 4 : 1;
}

export function galleryPages<T>(items: T[], size: number): T[][] {
  const step = Math.max(1, Math.floor(size));
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += step) pages.push(items.slice(i, i + step));
  return pages;
}

const PLACEHOLDER_COUNT: Record<GalleryLayout, number> = {
  slide: 1,
  slidePreview: 1,
  slideDown4: 4,
  slideLeft4: 4,
  grid2: 4,
  grid3: 6,
  masonry: 6,
};

export function placeholderCount(layout: GalleryLayout): number {
  return PLACEHOLDER_COUNT[layout];
}

export function gallerySettings(el: GalleryElementFields): GallerySettings {
  const layout = el.galleryLayout ?? 'grid2';
  const singleSlide = layout === 'slide' || layout === 'slidePreview';
  // A cleared title means no heading rather than an empty one.
  const title = (el.galleryTitle ?? 'Galeri').trim();
  return {
    layout,
    aspect: el.galleryAspect ?? defaultAspect(layout),
    gapPx: el.galleryGapPx ?? 8,
    radiusPx: el.galleryRadiusPx ?? 8,
    autoplay: el.galleryAutoplay ?? layout === 'slideDown4',
    intervalSec: el.galleryIntervalSec ?? 4,
    // slideDown4's track never takes page scroll, so its dots are on by default (with horizontal swipe).
    dots: el.galleryDots ?? (singleSlide || layout === 'slideDown4'),
    arrows: el.galleryArrows ?? singleSlide,
    showTitle: (el.galleryShowTitle ?? true) && title !== '',
    title,
  };
}

type MediaItem = { type: string; slot?: string; src: string };

/**
 * The event's gallery photos: gallery-slot PHOTO media only (never QRIS, hero, …),
 * from `mediaBySlot.gallery` when the payload has it, like the other renderers.
 */
export function galleryMediaPhotos<T extends MediaItem>(
  media: readonly T[] | undefined,
  mediaBySlot: Readonly<Record<string, readonly T[]>> | undefined,
): T[] {
  const slotted = mediaBySlot?.gallery ?? (media ?? []).filter((m) => m.slot === 'gallery');
  return slotted.filter((m) => m.type === 'PHOTO');
}

/** The main photo; the picture meant for WhatsApp only (`wa-preview`) is never drawn. */
export function heroPhotoOf<T extends MediaItem>(
  media: readonly T[] | undefined,
  mediaBySlot: Readonly<Record<string, readonly T[]>> | undefined,
): T | undefined {
  return (
    mediaBySlot?.hero?.[0] ??
    media?.find((m) => m.slot === 'hero' || (m.type === 'THUMBNAIL' && m.slot !== 'wa-preview'))
  );
}

/**
 * Media for the gallery section without a chosen layout: every photo and video,
 * except the main photo and the QRIS code, which have their own place.
 */
export function defaultGalleryMedia<T extends MediaItem>(media: readonly T[] | undefined): T[] {
  return (media ?? []).filter(
    (m) => (m.type === 'PHOTO' || m.type === 'VIDEO') && m.slot !== 'hero' && m.slot !== 'qris',
  );
}

/**
 * Photos to show. Preview: template sample images by order (unresolvable dropped).
 * Real invitation, and the preview of one event's design (`realData`): the event's gallery
 * photos (`galleryMediaPhotos`).
 */
export function galleryPhotosFor({
  isPreview,
  realData = false,
  mediaPhotos,
  sampleImageOrders,
  resolveImageAsset,
}: {
  isPreview: boolean;
  realData?: boolean;
  mediaPhotos: ReadonlyArray<{ src: string }>;
  sampleImageOrders: readonly number[] | undefined;
  resolveImageAsset(order: number): string | undefined;
}): GalleryPhoto[] {
  const srcs = isPreview && !realData
    ? (sampleImageOrders ?? []).map(resolveImageAsset).filter((src): src is string => Boolean(src))
    : mediaPhotos.map((m) => eventMediaSrc(m.src));
  return srcs.map((src, i) => ({ src, alt: `Foto galeri ${i + 1}` }));
}
