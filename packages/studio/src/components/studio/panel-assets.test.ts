import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PanelAssets } from './panel-assets';
import type { StudioVideoAsset } from './use-video-assets';
import type { StudioMusicAsset } from './use-music-asset';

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

test('Aset shows Musik row with status and autoplay checkbox on rev 2 only (Fase D3)', () => {
  const song: StudioMusicAsset = { blob: new Blob(['x'], { type: 'audio/mpeg' }), unsaved: false };
  const renderMusic = (extra: { music?: StudioMusicAsset | null; autoplayOnOpen?: boolean; renderRevision?: 1 | 2 }) =>
    renderToStaticMarkup(
      React.createElement(PanelAssets, {
        images: [],
        ornaments: [],
        uploading: false,
        pickForBackground: false,
        onUpload: () => {},
        onPick: () => {},
        ...extra,
      }),
    );

  const noSong = renderMusic({ music: null, autoplayOnOpen: false, renderRevision: 2 });
  assert.match(noSong, /Belum ada lagu/);
  assert.match(noSong, /Putar otomatis setelah Buka Undangan/);
  assert.match(noSong, /Beberapa browser bisa menolak; tamu tetap bisa memutar sendiri\./);
  assert.match(noSong, /<input[^>]*type="checkbox"[^>]*disabled=""/);

  const noSongAlreadyOn = renderMusic({ music: null, autoplayOnOpen: true, renderRevision: 2 });
  assert.match(noSongAlreadyOn, /Belum ada lagu/);
  assert.doesNotMatch(noSongAlreadyOn, /<input[^>]*type="checkbox"[^>]*disabled=""/);

  const withSong = renderMusic({ music: song, autoplayOnOpen: false, renderRevision: 2 });
  assert.match(withSong, /Lagu terpasang/);
  assert.doesNotMatch(withSong, /<input[^>]*type="checkbox"[^>]*disabled=""/);

  const rev1 = renderMusic({ music: song, autoplayOnOpen: false, renderRevision: 1 });
  assert.match(rev1, /Lagu terpasang/);
  assert.doesNotMatch(rev1, /Putar otomatis setelah Buka Undangan/);
});

test('Aset shows Tampilan di Katalog (2 HP) for admin Studio only, hidden for client events', () => {
  const thumbBlob = new Blob(['t'], { type: 'image/webp' });
  const renderCatalog = (extra: {
    forEvent?: boolean;
    catalogThumbCover?: Blob | null;
    catalogThumbInner?: Blob | null;
  }) =>
    renderToStaticMarkup(
      React.createElement(PanelAssets, {
        images: [],
        ornaments: [],
        uploading: false,
        pickForBackground: false,
        onUpload: () => {},
        onPick: () => {},
        onUploadCatalogThumb: () => {},
        onRemoveCatalogThumb: () => {},
        ...extra,
      }),
    );

  const adminAuto = renderCatalog({ forEvent: false, catalogThumbCover: null, catalogThumbInner: null });
  assert.match(adminAuto, /Tampilan di Katalog \(2 HP\)/);
  assert.match(adminAuto, /HP 1 · Sampul/);
  assert.match(adminAuto, /HP 2 · Isi/);
  assert.match(adminAuto, /Otomatis/);
  assert.doesNotMatch(adminAuto, /Kembali otomatis/);

  const adminManual = renderCatalog({ forEvent: false, catalogThumbCover: thumbBlob, catalogThumbInner: null });
  assert.match(adminManual, /Kembali otomatis/);

  const clientStudio = renderCatalog({ forEvent: true, catalogThumbCover: thumbBlob, catalogThumbInner: thumbBlob });
  assert.doesNotMatch(clientStudio, /Tampilan di Katalog/);
});

test('Aset shows Hiasan upload button with 0/8 count and disables it when 8 ornaments are uploaded', () => {
  const empty = renderToStaticMarkup(
    React.createElement(PanelAssets, {
      images: [],
      ornaments: [],
      uploading: false,
      pickForBackground: false,
      onUpload: () => {},
      onUploadOrnament: () => {},
      onPick: () => {},
    }),
  );
  assert.match(empty, /Hiasan <span class="sx-count">0\/8<\/span>/);
  const emptyBtn = empty.match(/<label[^>]*>(?:(?!<\/label>).)*Unggah hiasan<\/label>/)?.[0];
  assert.ok(emptyBtn, 'Unggah hiasan button rendered');
  assert.match(emptyBtn, /aria-disabled="false"/);
  assert.match(empty, /PNG transparan, WebP, atau JPG, maksimal 25 MB/);

  const fullOrnaments = Array.from({ length: 8 }, (_, order) => ({
    slot: 'ornament' as const,
    order,
    blob: new Blob(['o'], { type: 'image/png' }),
  }));
  const full = renderToStaticMarkup(
    React.createElement(PanelAssets, {
      images: [],
      ornaments: fullOrnaments,
      uploading: false,
      pickForBackground: false,
      onUpload: () => {},
      onUploadOrnament: () => {},
      onPick: () => {},
    }),
  );
  assert.match(full, /Hiasan <span class="sx-count">8\/8<\/span>/);
  const fullBtn = full.match(/<label[^>]*>(?:(?!<\/label>).)*Unggah hiasan<\/label>/)?.[0];
  assert.ok(fullBtn);
  assert.match(fullBtn, /aria-disabled="true"/);
  assert.match(full, /Maksimal 8 hiasan/);
});
