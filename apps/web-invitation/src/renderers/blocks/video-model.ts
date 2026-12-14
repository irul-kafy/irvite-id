import type { CSSProperties } from 'react';

/** `background` is a block background: always muted, looped, no controls. */
export type LazyVideoMode = 'autoplay' | 'tap' | 'background';

/**
 * Whether the `<video>` may get its source now. Muted modes load only near the viewport and
 * never under reduced motion (poster only); a `tap` video loads only after the user started it.
 */
export function shouldAttachSource({
  nearViewport,
  reducedMotion,
  mode,
  userStarted,
}: {
  nearViewport: boolean;
  reducedMotion: boolean;
  mode: LazyVideoMode;
  userStarted: boolean;
}): boolean {
  if (mode === 'tap') return userStarted;
  return nearViewport && !reducedMotion;
}

/**
 * Background music around a `tap` video with sound. `musicWasPlaying`: on `videoPlay`, whether
 * the music plays right now; on `videoPauseOrEnd`, whether that play paused it.
 */
export function musicActionFor(
  event: 'videoPlay' | 'videoPauseOrEnd',
  state: { musicWasPlaying: boolean },
): 'pause' | 'resume' | 'none' {
  if (!state.musicWasPlaying) return 'none';
  return event === 'videoPlay' ? 'pause' : 'resume';
}

/** MP4 / WebM mime type from the asset's mime type, else from the file extension. */
export function videoMimeFor(src: string, mimeType?: string): string | undefined {
  const base = mimeType?.split(';')[0].trim().toLowerCase();
  if (base === 'video/mp4' || base === 'video/webm') return base;
  const path = src.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith('.mp4')) return 'video/mp4';
  if (path.endsWith('.webm')) return 'video/webm';
  return undefined;
}

/** Box of a video element, sized like the photo frame: full width, heightPx (else width). */
export function videoBoxStyle(el: { width: number; heightPx?: number; cornerRadiusPx?: number }): CSSProperties {
  const box: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: `${el.heightPx ?? el.width}px`,
    overflow: 'clip',
    boxSizing: 'border-box',
  };
  if (el.cornerRadiusPx) box.borderRadius = `${el.cornerRadiusPx}px`;
  return box;
}
