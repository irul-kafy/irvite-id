import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PanelAssets } from './panel-assets';
import { MUSIC_SIZE_MESSAGE, MUSIC_TYPE_MESSAGE, checkMusicFile, type StudioMusicAsset } from './use-music-asset';

const ID3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0]);

test('checkMusicFile accepts an MP3 by its bytes and fixes the type the browser reported', async () => {
  for (const type of ['audio/mpeg', 'audio/mp3', '']) {
    const result = await checkMusicFile(new File([ID3], 'lagu.mp3', { type }));
    assert.ok('blob' in result);
    assert.equal(result.blob.type, 'audio/mpeg');
    assert.equal(result.blob.size, ID3.length);
  }
});

test('checkMusicFile refuses other formats, empty files and songs over 10 MB', async () => {
  const wav = new File(['RIFF....WAVEfmt '], 'lagu.mp3', { type: 'audio/mpeg' });
  assert.deepEqual(await checkMusicFile(wav), { error: MUSIC_TYPE_MESSAGE });
  assert.deepEqual(await checkMusicFile(new File([], 'x.mp3', { type: 'audio/mpeg' })), { error: MUSIC_TYPE_MESSAGE });
  const max = 10 * 1024 * 1024;
  assert.ok('blob' in (await checkMusicFile(new Blob([ID3, new Uint8Array(max - ID3.length)]))));
  assert.deepEqual(await checkMusicFile(new Blob([ID3, new Uint8Array(max)])), { error: MUSIC_SIZE_MESSAGE });
});

function render(music: StudioMusicAsset | null, extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    React.createElement(PanelAssets, {
      images: [],
      ornaments: [],
      uploading: false,
      pickForBackground: false,
      onUpload: () => {},
      onPick: () => {},
      music,
      onUploadMusic: () => {},
      onRemoveMusic: () => {},
      ...extra,
    }),
  );
}
const blob = new Blob([ID3], { type: 'audio/mpeg' });

test('Aset without a song offers an upload and nothing to remove', () => {
  const html = render(null);
  assert.match(html, /Belum ada lagu/);
  assert.match(html, /Unggah lagu/);
  assert.match(html, /accept="\.mp3,audio\/mpeg"/);
  assert.doesNotMatch(html, /Hapus lagu|<audio/);
});

test('a stored song can be heard, replaced and removed', () => {
  const html = render({ blob, unsaved: false });
  assert.match(html, /Lagu terpasang/);
  assert.match(html, /<audio/);
  assert.match(html, /Ganti lagu/);
  assert.match(html, /Hapus lagu/);
  assert.doesNotMatch(html, /Simpan draft/);
});

test('an unsaved song says so, can be cancelled, and warns when the template is live', () => {
  const song = { blob, name: 'Akad.mp3', unsaved: true };
  const html = render(song);
  assert.match(html, /Lagu baru, belum disimpan/);
  // Name the control the admin will find: there is no button called just "Simpan" in the top bar.
  assert.match(html, /Simpan draft/);
  assert.match(html, /menu ⋯/);
  assert.match(html, /Akad\.mp3/);
  assert.match(html, /Batalkan/);
  assert.doesNotMatch(html, /sudah tayang/);
  assert.match(render(song, { musicIsLive: true }), /sudah tayang langsung ikut memakai lagu ini/);
});

test('song controls are off while a save runs', () => {
  const html = render({ blob, unsaved: true }, { musicBusy: true });
  assert.match(html, /Tunggu…/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Batalkan/);
});
