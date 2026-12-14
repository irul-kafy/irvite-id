'use client';

import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { pageFromScroll } from './gallery-slider';

/** Browser hooks and scroll-track geometry shared by the gallery and its fullscreen viewer. */

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

function subscribeReducedMotion(onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => undefined;
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Server render: false; autoplay only starts in effects, after the real value is known. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => hasMatchMedia() && window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

/** True while `ref` is on screen. Without IntersectionObserver it stays false (no autoplay). */
export function useOnScreen(ref: RefObject<HTMLElement | null>, enabled: boolean): boolean {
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

export interface TrackGeometry {
  vertical: boolean;
  gapPx: number;
  pageCount: number;
}

/** One page plus the gap between pages, along the track's axis. */
export const trackPageSize = (track: HTMLElement, g: TrackGeometry): number =>
  (g.vertical ? track.clientHeight : track.clientWidth) + g.gapPx;

export const trackScroll = (track: HTMLElement, g: TrackGeometry): number =>
  g.vertical ? track.scrollTop : track.scrollLeft;

export const trackPage = (track: HTMLElement, g: TrackGeometry): number =>
  pageFromScroll(trackScroll(track, g), trackPageSize(track, g), g.pageCount);

export function scrollTrackTo(track: HTMLElement, target: number, g: TrackGeometry, reducedMotion: boolean): void {
  const page = Math.min(g.pageCount - 1, Math.max(0, target));
  track.scrollTo({
    [g.vertical ? 'top' : 'left']: page * trackPageSize(track, g),
    behavior: reducedMotion ? 'auto' : 'smooth',
  });
}
