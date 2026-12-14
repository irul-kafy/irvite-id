'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import {
  AUTOPLAY_RESUME_MS,
  dragDelta,
  isDrag,
  isSidewaysDrag,
  nextAutoplayPage,
  swipeTargetPage,
} from './gallery-slider';
import {
  scrollTrackTo,
  trackPage,
  trackScroll,
  useOnScreen,
  usePrefersReducedMotion,
  type TrackGeometry,
} from './gallery-dom';
import { shouldOpenLightbox } from './gallery-lightbox';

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
  // Keyed by layout: switching e.g. slide ↔ slideDown4 starts again at page 1 with a fresh track.
  return isSlideLayout(layout) ? <SlideGallery key={layout} {...props} layout={layout} /> : <GridGallery {...props} />;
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
                if (shouldOpenLightbox({ editing, dragged: false, isPlaceholder })) onOpenPhoto(i);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="gt-gallery__img" src={photo.src} alt={photo.alt} loading="lazy" decoding="async" />
            </button>
          ))}
    </div>
  );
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
  const [scrolledPage, setScrolledPage] = useState(0);
  // Stays valid when the layout or photo count shrinks the page count.
  const page = Math.max(0, Math.min(scrolledPage, pageCount - 1));
  const pausedRef = useRef(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{
    startX: number;
    startY: number;
    scroll: number;
    startPage: number;
    pointerId: number;
    delta: number;
  } | null>(null);
  /** The last mouse press moved more than 5px: its release is not a tap. */
  const draggedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const visible = useOnScreen(rootRef, settings.autoplay && pageCount > 1);
  /** Pointer over the gallery / focus inside it: autoplay stays paused (WCAG 2.2.2). */
  const holdRef = useRef({ hover: false, focus: false });
  const prevArrowRef = useRef<HTMLButtonElement>(null);
  const nextArrowRef = useRef<HTMLButtonElement>(null);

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
      pausedRef.current = holdRef.current.hover || holdRef.current.focus;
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
    setScrolledPage(trackPage(track, geometry));
  };

  // An end arrow turns aria-disabled (still focusable); if it has focus, hand focus to the other arrow.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (page === 0 && active === prevArrowRef.current) nextArrowRef.current?.focus();
    else if (page === pageCount - 1 && active === nextArrowRef.current) prevArrowRef.current?.focus();
  }, [page, pageCount]);

  const onRootPointerEnter = () => {
    holdRef.current.hover = true;
    pause();
  };
  const onRootPointerLeave = () => {
    holdRef.current.hover = false;
    resumeLater();
  };
  const onRootFocus = () => {
    holdRef.current.focus = true;
    pause();
  };
  const onRootBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    holdRef.current.focus = false;
    resumeLater();
  };

  // Any touch, click or key inside the gallery (track, arrows, dots, thumbnails) pauses autoplay.
  const onRootPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    // Touch resumes on touchend: a touch pointercancel means native scrolling with the finger still down.
    if (e.pointerType !== 'touch') resumeLater();
  };
  const onRootKeyDown = () => {
    pause();
    resumeLater();
  };

  // Horizontal tracks: touch scrolls natively, the mouse drags. The vertical track (slideDown4) is not
  // user-scrollable so page scroll passes through; it pages by a sideways swipe (touch-action: pan-y) or drag.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggedRef.current = false;
    const track = trackRef.current;
    const mouse = e.pointerType === 'mouse';
    if (!track || (mouse && e.button !== 0) || (!mouse && !vertical)) return;
    drag.current = {
      startX: e.clientX,
      startY: e.clientY,
      scroll: trackScroll(track, geometry),
      startPage: trackPage(track, geometry),
      pointerId: e.pointerId,
      delta: 0,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const d = drag.current;
    if (!d || !track) return;
    const delta = dragDelta(d.startX, e.clientX);
    d.delta = delta;
    if (!draggedRef.current) {
      if (vertical ? !isSidewaysDrag(delta, e.clientY - d.startY) : !isDrag(delta)) return;
      draggedRef.current = true;
      // Capture only once it is a drag, so a plain click still reaches the cell.
      track.setPointerCapture(d.pointerId);
      track.classList.add('gt-gallery__track--dragging');
    }
    // The vertical track follows a sideways finger, scaled so a full-width swipe is one page.
    if (vertical) track.scrollTop = d.scroll + (delta * track.clientHeight) / Math.max(1, track.clientWidth);
    else track.scrollLeft = d.scroll + delta;
  };

  const onPointerEnd = () => {
    const track = trackRef.current;
    const d = drag.current;
    drag.current = null;
    if (!d || !track || !draggedRef.current) return;
    // The click that follows this release is swallowed by openPhoto; afterwards keyboard taps work again.
    setTimeout(() => {
      draggedRef.current = false;
    }, 0);
    if (track.hasPointerCapture(d.pointerId)) track.releasePointerCapture(d.pointerId);
    track.classList.remove('gt-gallery__track--dragging');
    goTo(vertical ? swipeTargetPage(d.startPage, d.delta, pageCount) : trackPage(track, geometry));
  };

  const openPhoto = (index: number) => {
    if (!shouldOpenLightbox({ editing, dragged: draggedRef.current, isPlaceholder })) return;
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
    <div
      ref={rootRef}
      className={`gt-gallery gt-gallery--${layout}`}
      style={style}
      onPointerDown={pause}
      onPointerEnter={onRootPointerEnter}
      onPointerLeave={onRootPointerLeave}
      onFocus={onRootFocus}
      onBlur={onRootBlur}
      onPointerUp={onRootPointerUp}
      onPointerCancel={onRootPointerUp}
      onTouchStart={pause}
      onTouchEnd={resumeLater}
      onKeyDown={onRootKeyDown}
    >
      <div className="gt-gallery__viewport">
        <div
          ref={trackRef}
          className={`gt-gallery__track gt-gallery__track--${vertical ? 'y' : 'x'}`}
          onScroll={onScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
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
              ref={prevArrowRef}
              type="button"
              className="gt-gallery__arrow gt-gallery__arrow--prev"
              aria-label="Foto sebelumnya"
              aria-disabled={page === 0 || undefined}
              onClick={() => {
                if (page > 0) goTo(page - 1);
              }}
            >
              <span aria-hidden="true">‹</span>
            </button>
            <button
              ref={nextArrowRef}
              type="button"
              className="gt-gallery__arrow gt-gallery__arrow--next"
              aria-label="Foto berikutnya"
              aria-disabled={page === pageCount - 1 || undefined}
              onClick={() => {
                if (page < pageCount - 1) goTo(page + 1);
              }}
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
