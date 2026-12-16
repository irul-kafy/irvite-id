'use client';

import React, { useEffect, useRef, useState } from 'react';
import { shouldAttachSource, shouldPauseTapVideo, videoMimeFor, type LazyVideoMode } from './video-model';

export interface LazyVideoProps {
  src: string;
  /** Asset mime type; an unplayable MP4/WebM is never loaded (the poster stays). */
  mimeType?: string;
  poster?: string;
  mode: LazyVideoMode;
  fit?: 'cover' | 'contain';
  /** Studio editing: a `tap` video never plays; a click selects the element instead. */
  editing?: boolean;
  /** A `tap` video started playing with sound. */
  onSoundStart?(): void;
  /** That video paused, ended or went away. */
  onSoundStop?(): void;
  className?: string;
}

/** Near = within about one viewport above or below the screen. */
const NEAR_ROOT_MARGIN = '100% 0px';

/**
 * Poster first, video bytes only when needed. The `<video>` never has a src in server markup:
 * muted modes get it when near the viewport (and motion is allowed), `tap` on the user's tap.
 * Videos pause when they leave the screen.
 */
export function LazyVideo({
  src,
  mimeType,
  poster,
  mode,
  fit = 'cover',
  editing = false,
  onSoundStart,
  onSoundStop,
  className,
}: LazyVideoProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [visibilityReported, setVisibilityReported] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [userStarted, setUserStarted] = useState(false);
  const soundOnRef = useRef(false);
  const soundStartRef = useRef(onSoundStart);
  const soundStopRef = useRef(onSoundStop);
  useEffect(() => {
    soundStartRef.current = onSoundStart;
    soundStopRef.current = onSoundStop;
  }, [onSoundStart, onSoundStop]);

  const isTap = mode === 'tap';
  const attach = shouldAttachSource({ nearViewport, reducedMotion, mode, userStarted });

  // Reduced motion and the two observers (near: load; on screen: play / pause).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const motionQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const syncMotion = () => setReducedMotion(Boolean(motionQuery?.matches));
    syncMotion();
    motionQuery?.addEventListener?.('change', syncMotion);

    // Without IntersectionObserver (outside every browser target) muted modes keep the poster;
    // a tap video still plays (the off-screen pause below needs the observer).
    if (typeof IntersectionObserver === 'undefined') {
      return () => motionQuery?.removeEventListener?.('change', syncMotion);
    }
    // In the cross-origin studio iframe rootMargin is ignored for the implicit root, so there the
    // source attaches on actual visibility; acceptable, it only affects the studio.
    const near = new IntersectionObserver(
      (entries) => entries.forEach((entry) => setNearViewport(entry.isIntersecting)),
      { rootMargin: NEAR_ROOT_MARGIN },
    );
    const visible = new IntersectionObserver((entries) =>
      entries.forEach((entry) => {
        setVisibilityReported(true);
        setOnScreen(entry.isIntersecting);
      }),
    );
    near.observe(root);
    visible.observe(root);
    return () => {
      near.disconnect();
      visible.disconnect();
      motionQuery?.removeEventListener?.('change', syncMotion);
    };
  }, []);

  // Muted modes: attach the source when allowed, play on screen, pause off screen.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isTap) return;
    if (!attach) {
      // Far away: keep the loaded source and just pause. Reduced motion: back to the poster.
      if (video.getAttribute('src')) {
        video.pause();
        if (reducedMotion) {
          video.removeAttribute('src');
          video.load();
        }
      }
      return;
    }
    const mime = videoMimeFor(src, mimeType);
    if (mime && typeof video.canPlayType === 'function' && video.canPlayType(mime) === '') return;
    if (video.getAttribute('src') !== src) {
      video.muted = true;
      video.src = src;
    }
    if (onScreen) video.play().catch(() => undefined);
    else video.pause();
  }, [attach, onScreen, reducedMotion, isTap, src, mimeType]);

  // Tap mode: a started video pauses off screen and while editing.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isTap || !userStarted) return;
    const canTrackScreen = typeof IntersectionObserver !== 'undefined';
    if (shouldPauseTapVideo({ editing, canTrackScreen, onScreen, visibilityReported })) video.pause();
  }, [isTap, userStarted, onScreen, visibilityReported, editing]);

  // A sounding video that unmounts must hand the sound back.
  useEffect(
    () => () => {
      if (soundOnRef.current) {
        soundOnRef.current = false;
        soundStopRef.current?.();
      }
    },
    [],
  );

  const soundStarted = () => {
    if (!isTap || soundOnRef.current) return;
    soundOnRef.current = true;
    soundStartRef.current?.();
  };
  /** Idempotent: an error followed by a pause hands the sound back once. */
  const soundStopped = () => {
    if (!soundOnRef.current) return;
    soundOnRef.current = false;
    soundStopRef.current?.();
  };

  /** A tap video that failed: back to the poster and the play button. */
  const resetTap = () => {
    soundStopped();
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.controls = false;
    }
    setUserStarted(false);
  };

  const startTap = () => {
    if (editing || userStarted) return;
    const video = videoRef.current;
    if (!video) return;
    const mime = videoMimeFor(src, mimeType);
    // Unplayable here: keep the poster and the button, do nothing.
    if (mime && typeof video.canPlayType === 'function' && video.canPlayType(mime) === '') return;
    setUserStarted(true);
    // Inside the tap's own gesture so sound is allowed (iOS Safari included).
    video.muted = false;
    video.controls = true;
    video.src = src;
    video.play().catch((error: unknown) => {
      soundStopped();
      // A pause() interrupting play() is not a failure; anything else is.
      if ((error as { name?: string } | null)?.name !== 'AbortError') resetTap();
    });
  };

  const handleError = () => {
    const video = videoRef.current;
    // Removing the source (reset, reduced motion) is not a playback failure.
    if (!video?.getAttribute('src')) return;
    soundStopped();
    if (isTap) resetTap();
  };

  const classes = ['gt-video', `gt-video--${mode}`];
  if (className) classes.push(className);

  return (
    <div ref={rootRef} className={classes.join(' ')} data-video-mode={mode} data-video-attached={attach ? 'true' : undefined}>
      {poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="gt-video__poster" src={poster} alt="" loading="lazy" draggable={false} style={{ objectFit: fit }} />
      )}
      <video
        ref={videoRef}
        className="gt-video__media"
        preload="none"
        playsInline
        muted={!isTap}
        loop={!isTap}
        controls={isTap && userStarted}
        aria-hidden={isTap ? undefined : true}
        tabIndex={isTap ? undefined : -1}
        style={{ objectFit: fit }}
        onPlay={soundStarted}
        onPause={soundStopped}
        onEnded={soundStopped}
        onError={handleError}
      />
      {isTap && !userStarted && (
        <button
          type="button"
          className="gt-video__play"
          aria-label="Putar video"
          tabIndex={editing ? -1 : undefined}
          onClick={startTap}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" />
          </svg>
        </button>
      )}
    </div>
  );
}
