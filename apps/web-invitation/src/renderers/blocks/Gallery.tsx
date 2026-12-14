'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  effectiveAspect,
  galleryPages,
  isSlideLayout,
  perPage,
  placeholderCount,
  type EffectiveGalleryAspect,
  type GalleryPhoto,
  type GallerySettings,
  type SlideLayout,
} from './gallery-model';
import { AUTOPLAY_RESUME_MS, dragDelta, isDrag, nextAutoplayPage, pageFromScroll } from './gallery-slider';

export interface GalleryProps {
  /** From `gallerySettings(element)`, computed once by the caller. */
  settings: GallerySettings;
  photos: GalleryPhoto[];
  /** No photos in the studio preview: show `placeholderCount` empty cells. */
  isPlaceholder: boolean;
  /** Studio editing: taps select the element, so cells never open a photo. */
  editing: boolean;
  onOpenPhoto(index: number): void;
}

/** `original` keeps its natural height in masonry; slides show the whole photo in a 4:5 frame (spec §14). */
const aspectCss = (aspect: EffectiveGalleryAspect, slide: boolean): string => {
  if (aspect === 'original') return slide ? '4 / 5' : 'auto';
  return aspect.replace(':', ' / ');
};

/** Height over width of a numeric aspect, e.g. 4:5 → 1.25. */
const aspectRatio = (aspect: EffectiveGalleryAspect): number => {
  if (aspect === 'original') return 1.25;
  const [w, h] = aspect.split(':').map(Number);
  return h / w;
};

function PlaceholderArt() {
  return (
    <svg viewBox="0 0 80 60" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
      <rect width="80" height="60" fill="currentColor" opacity="0.06" />
      <circle cx="30" cy="24" r="8" fill="currentColor" opacity="0.15" />
      <path d="M4 52 L24 30 L40 46 L56 34 L76 52 Z" fill="currentColor" opacity="0.12" />
    </svg>
  );
}

const placeholderCell = (key: number) => (
  <div key={key} className="gt-gallery__cell gt-gallery__cell--placeholder" aria-hidden="true">
    <PlaceholderArt />
  </div>
);

export function Gallery(props: GalleryProps) {
  const { layout } = props.settings;
  return isSlideLayout(layout) ? <SlideGallery {...props} layout={layout} /> : <GridGallery {...props} />;
}

function GridGallery({ settings, photos, isPlaceholder, editing, onOpenPhoto }: GalleryProps) {
  const aspect = effectiveAspect(settings.layout, settings.aspect);
  const style = {
    ['--gt-gallery-gap' as string]: `${settings.gapPx}px`,
    ['--gt-gallery-radius' as string]: `${settings.radiusPx}px`,
    ['--gt-gallery-aspect' as string]: aspectCss(aspect, false),
  } as React.CSSProperties;

  return (
    <div className={`gt-gallery__grid gt-gallery__grid--${settings.layout}`} style={style}>
      {isPlaceholder
        ? Array.from({ length: placeholderCount(settings.layout) }, (_, i) => placeholderCell(i))
        : photos.map((photo, i) => (
            <button
              key={`${i}-${photo.src}`}
              type="button"
              className="gt-gallery__cell"
              onClick={() => {
                if (!editing) onOpenPhoto(i);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="gt-gallery__img" src={photo.src} alt={photo.alt} loading="lazy" decoding="async" />
            </button>
          ))}
    </div>
  );
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

function subscribeReducedMotion(onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => undefined;
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Server render: false; autoplay only starts in effects, after the real value is known. */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => hasMatchMedia() && window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

interface TrackGeometry {
  vertical: boolean;
  gapPx: number;
  pageCount: number;
}

/** One page plus the gap between pages, along the track's axis. */
const trackPageSize = (track: HTMLElement, g: TrackGeometry): number =>
  (g.vertical ? track.clientHeight : track.clientWidth) + g.gapPx;

const trackScroll = (track: HTMLElement, g: TrackGeometry): number => (g.vertical ? track.scrollTop : track.scrollLeft);

const trackPage = (track: HTMLElement, g: TrackGeometry): number =>
  pageFromScroll(trackScroll(track, g), trackPageSize(track, g), g.pageCount);

function scrollTrackTo(track: HTMLElement, target: number, g: TrackGeometry, reducedMotion: boolean): void {
  const page = Math.min(g.pageCount - 1, Math.max(0, target));
  track.scrollTo({
    [g.vertical ? 'top' : 'left']: page * trackPageSize(track, g),
    behavior: reducedMotion ? 'auto' : 'smooth',
  });
}

/** True while `ref` is on screen. Without IntersectionObserver it stays false (no autoplay). */
function useOnScreen(ref: React.RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, enabled]);
  return visible;
}

function SlideGallery({
  settings,
  photos,
  isPlaceholder,
  editing,
  onOpenPhoto,
  layout,
}: GalleryProps & { layout: SlideLayout }) {
  const size = perPage(layout);
  const photoPages = galleryPages(
    photos.map((photo, index) => ({ photo, index })),
    size,
  );
  const pageCount = isPlaceholder ? 1 : photoPages.length;
  const vertical = layout === 'slideDown4';
  const aspect = effectiveAspect(layout, settings.aspect);
  const contain = aspect === 'original';

  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const pausedRef = useRef(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ start: number; scroll: number; pointerId: number } | null>(null);
  /** The last mouse press moved more than 5px: its release is not a tap. */
  const draggedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const visible = useOnScreen(rootRef, settings.autoplay && pageCount > 1);


  const { gapPx, autoplay, intervalSec } = settings;
  const geometry: TrackGeometry = { vertical, gapPx, pageCount };

  const goTo = (target: number) => {
    if (trackRef.current) scrollTrackTo(trackRef.current, target, geometry, reducedMotion);
  };

  const pause = () => {
    pausedRef.current = true;
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = null;
  };
  const resumeLater = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      pausedRef.current = false;
      resumeTimer.current = null;
    }, AUTOPLAY_RESUME_MS);
  };
  useEffect(
    () => () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!autoplay || !visible || reducedMotion || pageCount <= 1) return;
    const g: TrackGeometry = { vertical, gapPx, pageCount };
    const id = setInterval(() => {
      const track = trackRef.current;
      if (!track) return;
      const next = nextAutoplayPage({
        page: trackPage(track, g),
        pageCount,
        paused: pausedRef.current,
        visible,
        reducedMotion,
      });
      if (next !== null) scrollTrackTo(track, next, g, reducedMotion);
    }, intervalSec * 1000);
    return () => clearInterval(id);
  }, [autoplay, intervalSec, visible, reducedMotion, pageCount, vertical, gapPx]);

  // Keep the active thumbnail in view without scrolling the page.
  useEffect(() => {
    const strip = stripRef.current;
    const thumb = strip?.children[page] as HTMLElement | undefined;
    if (!strip || !thumb) return;
    strip.scrollTo({
      left: thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [page, reducedMotion]);

  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    setPage(trackPage(track, geometry));
  };

  const coord = (e: React.PointerEvent) => (vertical ? e.clientY : e.clientX);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pause();
    draggedRef.current = false;
    const track = trackRef.current;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !track) return;
    drag.current = { start: coord(e), scroll: trackScroll(track, geometry), pointerId: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const d = drag.current;
    if (!d || !track) return;
    const delta = dragDelta(d.start, coord(e));
    if (!draggedRef.current) {
      if (!isDrag(delta)) return;
      draggedRef.current = true;
      // Capture only once it is a drag, so a plain click still reaches the cell.
      track.setPointerCapture(d.pointerId);
      track.classList.add('gt-gallery__track--dragging');
    }
    if (vertical) track.scrollTop = d.scroll + delta;
    else track.scrollLeft = d.scroll + delta;
  };

  const onPointerEnd = () => {
    const track = trackRef.current;
    const d = drag.current;
    drag.current = null;
    resumeLater();
    if (!d || !track || !draggedRef.current) return;
    if (track.hasPointerCapture(d.pointerId)) track.releasePointerCapture(d.pointerId);
    track.classList.remove('gt-gallery__track--dragging');
    goTo(trackPage(track, geometry));
  };

  const openPhoto = (index: number) => {
    if (editing || draggedRef.current) return;
    onOpenPhoto(index);
  };

  function photoCell(photo: GalleryPhoto, index: number) {
    return (
      <button
        key={`${index}-${photo.src}`}
        type="button"
        className={contain ? 'gt-gallery__cell gt-gallery__cell--contain' : 'gt-gallery__cell'}
        onClick={() => openPhoto(index)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="gt-gallery__img"
          src={photo.src}
          alt={photo.alt}
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </button>
    );
  }

  const style = {
    ['--gt-gallery-gap' as string]: `${settings.gapPx}px`,
    ['--gt-gallery-radius' as string]: `${settings.radiusPx}px`,
    ['--gt-gallery-aspect' as string]: aspectCss(aspect, true),
    ...(vertical ? { ['--gt-gallery-ratio' as string]: String(aspectRatio(aspect)) } : {}),
  } as React.CSSProperties;

  const pages: React.ReactNode[][] = isPlaceholder
    ? [Array.from({ length: placeholderCount(layout) }, (_, i) => placeholderCell(i))]
    : photoPages.map((cells) => cells.map(({ photo, index }) => photoCell(photo, index)));
  const paged = pageCount > 1;
  const firstPhoto = (p: number) => p * size + 1;

  return (
    <div ref={rootRef} className={`gt-gallery gt-gallery--${layout}`} style={style}>
      <div className="gt-gallery__viewport">
        <div
          ref={trackRef}
          className={`gt-gallery__track gt-gallery__track--${vertical ? 'y' : 'x'}`}
          onScroll={onScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onTouchStart={pause}
          onTouchEnd={resumeLater}
        >
          {pages.map((cells, p) => (
            <div key={p} className="gt-gallery__page">
              {cells}
            </div>
          ))}
        </div>
        {paged && settings.arrows && (
          <>
            <button
              type="button"
              className="gt-gallery__arrow gt-gallery__arrow--prev"
              aria-label="Foto sebelumnya"
              disabled={page === 0}
              onClick={() => goTo(page - 1)}
            >
              <span aria-hidden="true">‹</span>
            </button>
            <button
              type="button"
              className="gt-gallery__arrow gt-gallery__arrow--next"
              aria-label="Foto berikutnya"
              disabled={page === pageCount - 1}
              onClick={() => goTo(page + 1)}
            >
              <span aria-hidden="true">›</span>
            </button>
          </>
        )}
      </div>
      {paged && settings.dots && (
        <div className="gt-gallery__dots">
          {pages.map((_, p) => (
            <button
              key={p}
              type="button"
              className={p === page ? 'gt-gallery__dot gt-gallery__dot--active' : 'gt-gallery__dot'}
              aria-label={`Ke foto ${firstPhoto(p)}`}
              aria-current={p === page ? 'true' : undefined}
              onClick={() => goTo(p)}
            />
          ))}
        </div>
      )}
      {layout === 'slidePreview' && paged && (
        <div ref={stripRef} className="gt-gallery__thumbs">
          {photos.map((photo, i) => (
            <button
              key={`${i}-${photo.src}`}
              type="button"
              className={i === page ? 'gt-gallery__thumb gt-gallery__thumb--active' : 'gt-gallery__thumb'}
              aria-label={`Ke foto ${i + 1}`}
              aria-current={i === page ? 'true' : undefined}
              onClick={() => goTo(i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src} alt="" loading="lazy" decoding="async" draggable={false} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
