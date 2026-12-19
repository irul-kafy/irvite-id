'use client';

import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { GalleryPhoto } from './gallery-model';
import { dragDelta, isDrag } from './gallery-slider';
import { scrollTrackTo, trackPage, usePrefersReducedMotion, type TrackGeometry } from './gallery-dom';
import { lightboxKeyAction } from './gallery-lightbox';

export interface GalleryLightboxProps {
  photos: GalleryPhoto[];
  startIndex: number;
  onClose(): void;
}

const subscribeNever = () => () => undefined;

/** Fullscreen photo viewer, portaled to `document.body`. Renders nothing on the server. */
export function GalleryLightbox(props: GalleryLightboxProps) {
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  if (!mounted) return null;
  return createPortal(<GalleryLightboxDialog {...props} />, document.body);
}

const FOCUSABLE = 'button:not([disabled])';

/** The dialog itself (exported for markup tests); use `GalleryLightbox` in pages. */
export function GalleryLightboxDialog({ photos, startIndex, onClose }: GalleryLightboxProps) {
  const count = photos.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startIndex), Math.max(0, count - 1)));
  const dialogRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const prevArrowRef = useRef<HTMLButtonElement>(null);
  const nextArrowRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ start: number; scroll: number; pointerId: number } | null>(null);
  /** The last mouse press moved more than 5px: its release is not a tap on the backdrop. */
  const draggedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const geometry: TrackGeometry = { vertical: false, gapPx: 0, pageCount: count };

  // Latest values for the document keydown listener, which is attached once.
  /** Photo a button or key scrolls to; repeated keys count from it while the smooth scroll runs. */
  const targetRef = useRef<number | null>(null);
  const goTo = (target: number) => {
    const track = trackRef.current;
    if (!track) return;
    targetRef.current = Math.min(count - 1, Math.max(0, target));
    scrollTrackTo(track, target, geometry, reducedMotion);
  };
  const latest = useRef({ index, onClose, goTo });
  useLayoutEffect(() => {
    latest.current = { index, onClose, goTo };
  });

  // Open at the tapped photo, without animation.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = index * track.clientWidth;
    // Only on open: later moves scroll the track themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lock page scroll and move focus in; restore both on close.
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        // Keep focus inside the dialog.
        const dialog = dialogRef.current;
        const items = Array.from(dialog?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
        if (!dialog || items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (!dialog.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      const action = lightboxKeyAction(e.key, targetRef.current ?? latest.current.index, count);
      if (!action) return;
      e.preventDefault();
      if (action.type === 'close') latest.current.onClose();
      else latest.current.goTo(action.index);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [count]);

  // An end arrow turns aria-disabled (still focusable); if it has focus, hand focus to the other arrow.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (index === 0 && active === prevArrowRef.current) nextArrowRef.current?.focus();
    else if (index === count - 1 && active === nextArrowRef.current) prevArrowRef.current?.focus();
  }, [index, count]);

  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const page = trackPage(track, geometry);
    setIndex(page);
    if (page === targetRef.current) targetRef.current = null;
  };

  /** The user takes over scrolling: forget the pending button/key target. */
  const clearTarget = () => {
    targetRef.current = null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    clearTarget();
    draggedRef.current = false;
    const track = trackRef.current;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !track) return;
    drag.current = { start: e.clientX, scroll: track.scrollLeft, pointerId: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const d = drag.current;
    if (!d || !track) return;
    const delta = dragDelta(d.start, e.clientX);
    if (!draggedRef.current) {
      if (!isDrag(delta)) return;
      draggedRef.current = true;
      track.setPointerCapture(d.pointerId);
      track.classList.add('gt-lightbox__track--dragging');
    }
    track.scrollLeft = d.scroll + delta;
  };

  const onPointerEnd = () => {
    const track = trackRef.current;
    const d = drag.current;
    drag.current = null;
    if (!d || !track || !draggedRef.current) return;
    if (track.hasPointerCapture(d.pointerId)) track.releasePointerCapture(d.pointerId);
    track.classList.remove('gt-lightbox__track--dragging');
    goTo(trackPage(track, geometry));
    // Swallow only the click that follows this release.
    setTimeout(() => {
      draggedRef.current = false;
    }, 0);
  };

  /** A click on the dark area around the photo (not the photo, not a button) closes. */
  const onBackdropClick = (e: React.MouseEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || draggedRef.current) return;
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      className="gt-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Foto layar penuh"
      onClick={(e) => {
        // A portal still bubbles through React ancestors (e.g. the studio block's select handler).
        e.stopPropagation();
        onBackdropClick(e);
      }}
    >
      <div
        ref={trackRef}
        className="gt-lightbox__track"
        onScroll={onScroll}
        onClick={onBackdropClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onTouchStart={clearTarget}
        onWheel={clearTarget}
      >
        {photos.map((photo, i) => (
          <div key={`${i}-${photo.src}`} className="gt-lightbox__slide" onClick={onBackdropClick}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="gt-lightbox__img"
              src={photo.src}
              alt={photo.alt}
              loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'}
              decoding="async"
              draggable={false}
            />
          </div>
        ))}
      </div>
      <p className="gt-lightbox__counter" aria-live="polite">
        {`${index + 1} / ${count}`}
      </p>
      <button ref={closeRef} type="button" className="gt-lightbox__close" aria-label="Tutup" onClick={onClose}>
        <span aria-hidden="true">×</span>
      </button>
      {count > 1 && (
        <>
          <button
            ref={prevArrowRef}
            type="button"
            className="gt-lightbox__arrow gt-lightbox__arrow--prev"
            aria-label="Foto sebelumnya"
            aria-disabled={index === 0 || undefined}
            onClick={() => {
              if (index > 0) goTo(index - 1);
            }}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            ref={nextArrowRef}
            type="button"
            className="gt-lightbox__arrow gt-lightbox__arrow--next"
            aria-label="Foto berikutnya"
            aria-disabled={index === count - 1 || undefined}
            onClick={() => {
              if (index < count - 1) goTo(index + 1);
            }}
          >
            <span aria-hidden="true">›</span>
          </button>
        </>
      )}
    </div>
  );
}
