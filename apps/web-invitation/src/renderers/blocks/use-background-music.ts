import { useCallback, useEffect, useState } from 'react';
import type { MusicMode, NormalizedTemplateConfig } from '../../utils/config-normalizer';
import type { ToastTone } from './interaction-handlers';
import { shouldReportMusicPlayFailure } from './video-model';

/** `stale`: a newer request replaced this one, or a pause aborted it. `none`: no audio element. */
export type MusicPlayResult = 'playing' | 'failed' | 'stale' | 'none';

export interface MusicController {
  play(): Promise<MusicPlayResult>;
  pause(): void;
  toggle(): Promise<MusicPlayResult | 'paused'>;
  /** The audio exists and is not paused; also true while a play is still pending. */
  isPlaying(): boolean;
  /** The audio went away: not playing, and pending requests become stale. */
  reset(): void;
}

/** Framework-free core, so the race rules are testable without a DOM. */
export function createMusicController(
  getAudio: () => Pick<HTMLAudioElement, 'play' | 'pause' | 'paused'> | null,
  onPlayingChange: (playing: boolean) => void,
): MusicController {
  let playing = false;
  // Bumped on every play or pause request; a play that resolves after a newer request is stale.
  let latest = 0;
  const setPlaying = (next: boolean) => {
    playing = next;
    onPlayingChange(next);
  };

  const play = async (): Promise<MusicPlayResult> => {
    const request = ++latest;
    const audio = getAudio();
    if (!audio) return 'none';
    try {
      // Runs before the first await, so it stays inside the guest's click.
      await audio.play();
    } catch (error: unknown) {
      return shouldReportMusicPlayFailure(request, latest, error) ? 'failed' : 'stale';
    }
    if (request !== latest) return 'stale';
    setPlaying(true);
    return 'playing';
  };
  const pause = () => {
    latest += 1;
    getAudio()?.pause();
    setPlaying(false);
  };

  return {
    play,
    pause,
    toggle: async () => {
      if (!playing) return play();
      pause();
      return 'paused';
    },
    isPlaying: () => {
      const audio = getAudio();
      return Boolean(audio && !audio.paused);
    },
    reset: () => {
      latest += 1;
      setPlaying(false);
    },
  };
}

export interface BackgroundMusic extends Omit<MusicController, 'reset'> {
  playing: boolean;
  /** For the one `<audio>`; every function and this ref keep their identity across renders. */
  audioRef: (node: HTMLAudioElement | null) => void;
}

/** The invitation's background music: one state for the built-in button, `musicToggle` and the `music` action. */
export function useBackgroundMusic(src: string): BackgroundMusic {
  const [playing, setPlaying] = useState(false);
  const [{ controller, setAudio }] = useState(() => {
    let audio: HTMLAudioElement | null = null;
    return {
      controller: createMusicController(() => audio, setPlaying),
      setAudio: (node: HTMLAudioElement | null) => {
        audio = node;
      },
    };
  });
  const audioRef = useCallback(
    (node: HTMLAudioElement | null) => {
      setAudio(node);
      if (!node) controller.reset();
    },
    [controller, setAudio],
  );
  // Another song (studio) starts paused, so the button never shows a state the audio is not in.
  useEffect(() => () => controller.pause(), [controller, src]);

  return {
    playing,
    audioRef,
    play: controller.play,
    pause: controller.pause,
    toggle: controller.toggle,
    isPlaying: controller.isPlaying,
  };
}

/**
 * A guest's music choice from a `musicToggle` or a `music` action. It counts like a press on the built-in
 * button (`onUserChoice`: no resume after a video) and shows the same texts. Asking for the state the
 * music is already in does nothing.
 */
export async function runMusicMode(
  mode: MusicMode,
  music: Pick<MusicController, 'play' | 'pause' | 'toggle' | 'isPlaying'>,
  { onUserChoice, toast }: { onUserChoice(): void; toast(message: string, tone: ToastTone): void },
): Promise<void> {
  onUserChoice();
  let result: MusicPlayResult | 'paused';
  if (mode === 'toggle') {
    result = await music.toggle();
  } else if (mode === 'play') {
    if (music.isPlaying()) return;
    result = await music.play();
  } else {
    if (!music.isPlaying()) return;
    music.pause();
    result = 'paused';
  }
  if (result === 'playing') toast('Memutar musik...', 'success');
  else if (result === 'paused') toast('Musik dijeda', 'success');
  else if (result === 'failed') toast('Tidak dapat memutar musik', 'error');
}

/**
 * Whether the `<audio>` must exist before the built-in button does (that one mounts after opening):
 * autoplay starts it in the opening click, and a `music` action or a `musicToggle` can sit on the cover. Depends on the
 * config only, so opening the invitation never remounts the audio.
 */
export function needsEarlyAudio(config: NormalizedTemplateConfig): boolean {
  if (config.music?.autoplayOnOpen) return true;
  return (config.blocks ?? []).some((b) => 
    b.elements.some((el) => el.kind === 'musicToggle' || el.interaction?.action === 'music'),
  );
}

/**
 * Whether opening the invitation starts the music: the template asked for it, the guest has not paused it
 * on the cover, and it is not already playing.
 */
export function shouldAutoplayMusic({
  autoplayOnOpen,
  userPaused,
  alreadyPlaying,
}: {
  autoplayOnOpen: boolean;
  userPaused: boolean;
  alreadyPlaying: boolean;
}): boolean {
  return autoplayOnOpen && !userPaused && !alreadyPlaying;
}
