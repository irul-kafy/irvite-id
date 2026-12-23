import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_VIDEO_SOUND,
  lazyVideoKey,
  musicActionFor,
  shouldPauseTapVideo,
  shouldReportMusicPlayFailure,
  shouldAttachSource,
  videoBoxStyle,
  videoMimeFor,
  videoSoundReducer,
  type VideoSoundEvent,
  pauseSoundingCoverVideos,
  type VideoSoundState,
} from './video-model';

describe('shouldAttachSource', () => {
  const base = { nearViewport: false, reducedMotion: false, userStarted: false };

  for (const mode of ['autoplay', 'background'] as const) {
    it(`${mode}: attaches only when near and motion is allowed`, () => {
      assert.equal(shouldAttachSource({ ...base, mode }), false);
      assert.equal(shouldAttachSource({ ...base, mode, nearViewport: true }), true);
      assert.equal(shouldAttachSource({ ...base, mode, nearViewport: true, reducedMotion: true }), false);
      assert.equal(shouldAttachSource({ ...base, mode, reducedMotion: true }), false);
      // A user start does not matter for muted modes.
      assert.equal(shouldAttachSource({ ...base, mode, userStarted: true }), false);
    });
  }

  it('tap: attaches only after the user started it, near or not, reduced motion or not', () => {
    assert.equal(shouldAttachSource({ ...base, mode: 'tap' }), false);
    assert.equal(shouldAttachSource({ ...base, mode: 'tap', nearViewport: true }), false);
    assert.equal(shouldAttachSource({ ...base, mode: 'tap', userStarted: true }), true);
    assert.equal(shouldAttachSource({ ...base, mode: 'tap', userStarted: true, reducedMotion: true, nearViewport: true }), true);
  });
});

describe('musicActionFor', () => {
  it('a video starting while music plays pauses the music', () => {
    assert.equal(musicActionFor('videoPlay', { musicWasPlaying: true }), 'pause');
  });

  it('the video ending after that pause resumes the music', () => {
    assert.equal(musicActionFor('videoPauseOrEnd', { musicWasPlaying: true }), 'resume');
  });

  it('music that was not playing stays untouched on play and on end', () => {
    assert.equal(musicActionFor('videoPlay', { musicWasPlaying: false }), 'none');
    assert.equal(musicActionFor('videoPauseOrEnd', { musicWasPlaying: false }), 'none');
  });
});

describe('videoMimeFor', () => {
  it('prefers a known mime type', () => {
    assert.equal(videoMimeFor('blob:http://x/abc', 'video/webm'), 'video/webm');
    assert.equal(videoMimeFor('/api-proxy/templates/assets/a/file', 'video/mp4'), 'video/mp4');
  });

  it('falls back to the file extension', () => {
    assert.equal(videoMimeFor('/templates/clip.MP4'), 'video/mp4');
    assert.equal(videoMimeFor('/templates/clip.webm?v=2'), 'video/webm');
  });

  it('is undefined when neither tells', () => {
    assert.equal(videoMimeFor('blob:http://x/abc'), undefined);
    assert.equal(videoMimeFor('/templates/clip.mov', 'video/quicktime'), undefined);
  });
});

describe('videoBoxStyle', () => {
  it('follows the photo frame box: full width, heightPx (or width), corner radius, clipped', () => {
    assert.deepEqual(videoBoxStyle({ width: 300, heightPx: 170, cornerRadiusPx: 12 }), {
      position: 'relative',
      width: '100%',
      height: '170px',
      borderRadius: '12px',
      overflow: 'clip',
      boxSizing: 'border-box',
    });
    const square = videoBoxStyle({ width: 240 });
    assert.equal(square.height, '240px');
    assert.equal(square.borderRadius, undefined);
  });
});

describe('videoSoundReducer', () => {
  /** Runs events from the initial state; returns the music actions and the final state. */
  function run(events: VideoSoundEvent[]): { music: string[]; state: VideoSoundState } {
    let state = INITIAL_VIDEO_SOUND;
    const music: string[] = [];
    for (const event of events) {
      const out = videoSoundReducer(state, event);
      state = out.state;
      music.push(out.music);
    }
    return { music, state };
  }

  it('two videos: music pauses on the first and resumes only after the last stops', () => {
    const { music, state } = run([
      { type: 'start', id: 'a', musicPlaying: true },
      { type: 'start', id: 'b', musicPlaying: false },
      { type: 'stop', id: 'a' },
      { type: 'stop', id: 'b' },
    ]);
    assert.deepEqual(music, ['pause', 'none', 'none', 'resume']);
    assert.deepEqual(state, INITIAL_VIDEO_SOUND);
  });

  it('play then error resumes the music', () => {
    assert.deepEqual(
      run([{ type: 'start', id: 'a', musicPlaying: true }, { type: 'stop', id: 'a' }]).music,
      ['pause', 'resume'],
    );
  });

  it('play, pause, ended (or error then pause) counts the stop once', () => {
    const { music, state } = run([
      { type: 'start', id: 'a', musicPlaying: true },
      { type: 'stop', id: 'a' },
      { type: 'stop', id: 'a' },
    ]);
    assert.deepEqual(music, ['pause', 'resume', 'none']);
    assert.deepEqual(state.sounding, []);
  });

  it('a repeated start of the same video counts once', () => {
    const { music } = run([
      { type: 'start', id: 'a', musicPlaying: true },
      { type: 'start', id: 'a', musicPlaying: false },
      { type: 'stop', id: 'a' },
    ]);
    assert.deepEqual(music, ['pause', 'none', 'resume']);
  });

  it('music that was off stays off when the video ends', () => {
    assert.deepEqual(
      run([{ type: 'start', id: 'a', musicPlaying: false }, { type: 'stop', id: 'a' }]).music,
      ['none', 'none'],
    );
  });

  it('the user toggling the music during a video wins over the automatic resume', () => {
    const { music } = run([
      { type: 'start', id: 'a', musicPlaying: true },
      { type: 'musicToggledByUser' },
      { type: 'stop', id: 'a' },
    ]);
    assert.deepEqual(music, ['pause', 'none', 'none']);
  });
});

describe('shouldPauseTapVideo', () => {
  const base = { editing: false, canTrackScreen: true, onScreen: false, visibilityReported: false };

  it('does not pause a video tapped before the observer reported its visibility', () => {
    assert.equal(shouldPauseTapVideo(base), false);
  });

  it('pauses once the observer reports the video off screen', () => {
    assert.equal(shouldPauseTapVideo({ ...base, visibilityReported: true }), true);
    assert.equal(shouldPauseTapVideo({ ...base, visibilityReported: true, onScreen: true }), false);
  });

  it('always pauses while editing, never without an observer', () => {
    assert.equal(shouldPauseTapVideo({ ...base, editing: true }), true);
    assert.equal(shouldPauseTapVideo({ ...base, canTrackScreen: false, visibilityReported: true }), false);
  });
});

describe('shouldReportMusicPlayFailure', () => {
  it('reports a real failure of the latest request', () => {
    assert.equal(shouldReportMusicPlayFailure(3, 3, new Error('NotAllowedError')), true);
  });

  it('stays quiet when a newer request (a video pausing the music) superseded the play', () => {
    assert.equal(shouldReportMusicPlayFailure(3, 4, new Error('x')), false);
  });

  it('stays quiet when the play was aborted by a pause', () => {
    const abort = Object.assign(new Error('interrupted'), { name: 'AbortError' });
    assert.equal(shouldReportMusicPlayFailure(3, 3, abort), false);
  });
});

describe('lazyVideoKey', () => {
  it('changes with the play mode, so switching mode starts a fresh player', () => {
    assert.notEqual(lazyVideoKey('/v.mp4', 'autoplay'), lazyVideoKey('/v.mp4', 'tap'));
  });

  it('changes with the source and stays stable otherwise', () => {
    assert.notEqual(lazyVideoKey('/a.mp4', 'tap'), lazyVideoKey('/b.mp4', 'tap'));
    assert.equal(lazyVideoKey('/a.mp4', 'tap'), lazyVideoKey('/a.mp4', 'tap'));
  });
});

describe('pauseSoundingCoverVideos', () => {
  const fake = (paused: boolean, muted: boolean) => {
    const v = { paused, muted, calls: 0, pause() { v.calls += 1; v.paused = true; } };
    return v;
  };
  it('pauses only the cover videos that play with sound', () => {
    const sounding = fake(false, false);
    const background = fake(false, true);
    const stopped = fake(true, false);
    const asked: string[] = [];
    const root = { querySelectorAll: (selector: string) => { asked.push(selector); return [sounding, background, stopped]; } };
    assert.equal(pauseSoundingCoverVideos(root), 1);
    assert.deepEqual([sounding.calls, background.calls, stopped.calls], [1, 0, 0]);
    assert.deepEqual(asked, ['.gt-blocks-cover video']);
  });
  it('nothing on the cover: nothing to do', () => {
    assert.equal(pauseSoundingCoverVideos({ querySelectorAll: () => [] }), 0);
  });
});
