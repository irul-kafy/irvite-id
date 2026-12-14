import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { musicActionFor, shouldAttachSource, videoBoxStyle, videoMimeFor } from './video-model';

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
