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

/**
 * Whether a started `tap` video must pause. Off screen only counts once the visibility observer
 * has reported: a tap before its first report must not pause the video it just started.
 */
export function shouldPauseTapVideo({
  editing,
  canTrackScreen,
  onScreen,
  visibilityReported,
}: {
  editing: boolean;
  canTrackScreen: boolean;
  onScreen: boolean;
  visibilityReported: boolean;
}): boolean {
  if (editing) return true;
  return canTrackScreen && visibilityReported && !onScreen;
}

/**
 * Whether a failed music play() deserves the "could not play" toast: not when a newer request
 * (a pause, e.g. by a `tap` video) superseded it, and not when a pause aborted it.
 */
export function shouldReportMusicPlayFailure(request: number, latestRequest: number, error: unknown): boolean {
  if (request !== latestRequest) return false;
  return (error as { name?: string } | null)?.name !== 'AbortError';
}

/**
 * React key for a video player. A muted and a sounding video are different players: switching
 * the mode (in the studio) mounts a fresh one, which hands back any sound and starts from the
 * poster, instead of flipping muted/loop/controls on a video that is still playing.
 */
export function lazyVideoKey(src: string, mode: LazyVideoMode): string {
  return `${mode}:${src}`;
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

/** Which `tap` videos currently play with sound, and whether one of them paused the music. */
export interface VideoSoundState {
  sounding: readonly string[];
  musicPausedForVideo: boolean;
}

export type VideoSoundEvent =
  | { type: 'start'; id: string; musicPlaying: boolean }
  | { type: 'stop'; id: string }
  | { type: 'musicToggledByUser' };

export const INITIAL_VIDEO_SOUND: VideoSoundState = { sounding: [], musicPausedForVideo: false };

/**
 * Background music around `tap` videos with sound. A start or stop of a video that is already
 * in that state changes nothing (an error followed by a pause counts once). The music resumes
 * when the last sounding video stops, only if a video paused it and the user has not touched
 * the music since.
 */
export function videoSoundReducer(
  state: VideoSoundState,
  event: VideoSoundEvent,
): { state: VideoSoundState; music: 'pause' | 'resume' | 'none' } {
  switch (event.type) {
    case 'start': {
      if (state.sounding.includes(event.id)) return { state, music: 'none' };
      const music = musicActionFor('videoPlay', { musicWasPlaying: event.musicPlaying });
      return {
        state: {
          sounding: [...state.sounding, event.id],
          musicPausedForVideo: state.musicPausedForVideo || music === 'pause',
        },
        music,
      };
    }
    case 'stop': {
      if (!state.sounding.includes(event.id)) return { state, music: 'none' };
      const sounding = state.sounding.filter((id) => id !== event.id);
      if (sounding.length > 0) return { state: { ...state, sounding }, music: 'none' };
      const music = musicActionFor('videoPauseOrEnd', { musicWasPlaying: state.musicPausedForVideo });
      return { state: { sounding, musicPausedForVideo: false }, music };
    }
    case 'musicToggledByUser':
      return { state: { ...state, musicPausedForVideo: false }, music: 'none' };
    default:
      return { state, music: 'none' };
  }
}

/** Selector of the videos on the closed cover; the cover stays mounted for its exit animation. */
export const COVER_VIDEO_SELECTOR = '.gt-blocks-cover video';

/**
 * Pauses every `tap` video that plays with sound on the cover (muted background videos are left alone), so
 * the music that starts when the invitation opens never overlaps it. The video's own pause event hands the
 * sound back through `videoSoundReducer`. Returns how many it paused.
 */
export function pauseSoundingCoverVideos(
  root: { querySelectorAll(selector: string): ArrayLike<Pick<HTMLVideoElement, 'paused' | 'muted' | 'pause'>> },
): number {
  let paused = 0;
  for (const video of Array.from(root.querySelectorAll(COVER_VIDEO_SELECTOR))) {
    if (video.paused || video.muted) continue;
    video.pause();
    paused += 1;
  }
  return paused;
}
