import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PanelAssets } from './panel-assets';
import type { StudioVideoAsset } from './use-video-assets';

const video = (order: number): StudioVideoAsset => ({
  order,
  blob: new Blob(['v'], { type: 'video/mp4' }),
  poster: new Blob(['p'], { type: 'image/webp' }),
});

function render(videos: StudioVideoAsset[], videoUploading = false, videoLimitReached = false) {
  return renderToStaticMarkup(
    React.createElement(PanelAssets, {
      images: [],
      ornaments: [],
      uploading: false,
      pickForBackground: false,
      onUpload: () => {},
      onPick: () => {},
      videos,
      videoUploading,
      onUploadVideo: () => {},
      videoLimitReached,
      onPickVideo: () => {},
    }),
  );
}

/** The <label> that holds the "Unggah video" input. */
function videoButton(html: string): string {
  const match = html.match(/<label[^>]*>(?:(?!<\/label>).)*(?:Unggah video|Mengunggah video…)<\/label>/);
  assert.ok(match, 'video upload button rendered');
  return match[0];
}

test('Aset shows a Video section with count, upload button and hint', () => {
  const html = render([]);
  assert.match(html, /Video <span class="sx-count">0\/3<\/span>/);
  assert.match(html, /MP4 atau WebM, maksimal 30 MB/);
  const button = videoButton(html);
  assert.match(button, /aria-disabled="false"/);
  assert.match(button, /accept="video\/mp4,video\/webm"/);
});

test('"Unggah video" is disabled at 3 videos; thumbnails show a play badge', () => {
  const html = render([video(0), video(1), video(2)]);
  assert.match(html, /Video <span class="sx-count">3\/3<\/span>/);
  const button = videoButton(html);
  assert.match(button, /aria-disabled="true"/);
  assert.match(button, /disabled=""/);
  assert.equal((html.match(/sx-asset__play/g) ?? []).length, 3);
  assert.match(html, /aria-label="Video 1: Tambah video 1 ke HP"/);
});

test('while a video uploads the button reads "Mengunggah video…" and is disabled', () => {
  const button = videoButton(render([], true));
  assert.match(button, /Mengunggah video…/);
  assert.match(button, /aria-disabled="true"/);
});

test('the button also follows the hook limit (stored videos still loading)', () => {
  const html = render([video(0)], false, true);
  assert.match(videoButton(html), /aria-disabled="true"/);
  assert.match(html, /Maksimal 3 video per template\./);
});
