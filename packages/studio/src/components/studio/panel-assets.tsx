'use client';

import React, { useEffect, useRef } from 'react';
import { BLOCK_LIMITS } from '../../utils/studio-blocks';
import { ASSET_DRAG_TYPE } from '../../utils/studio-drop';
import { IMAGE_UPLOAD_TYPES, type StudioImageAsset } from './use-image-assets';
import { VIDEO_UPLOAD_TYPES } from '../../utils/video-poster';
import type { StudioVideoAsset } from './use-video-assets';
import { MUSIC_ACCEPT, type StudioMusicAsset } from './use-music-asset';

export { ASSET_DRAG_TYPE };

/** <img> for a Blob: the object URL lives only while this image shows that blob. */
export function BlobImage({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (!img) return;
    const url = URL.createObjectURL(blob);
    img.src = url;
    return () => {
      img.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element -- local blob preview, next/image cannot load it
  return <img ref={ref} alt={alt} className={className} draggable={false} />;
}

/** Player for a Blob, so the admin hears the song before saving. Same object URL rule as BlobImage. */
function BlobAudio({ blob, label }: { blob: Blob; label: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    const url = URL.createObjectURL(blob);
    audio.src = url;
    return () => {
      audio.pause();
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return <audio ref={ref} controls preload="metadata" aria-label={label} className="sx-music-player" />;
}

/** "Unggah foto" button: a hidden file input that hands one file to `onFile`. */
export function UploadPhotoButton({
  onFile,
  busy,
  disabled,
  className = 'sx-btn sx-btn--ghost sx-upload',
  label = 'Unggah foto',
  busyLabel = 'Mengunggah…',
  accept = PHOTO_ACCEPT,
}: {
  onFile: (file: File) => void;
  busy?: boolean;
  disabled?: boolean;
  className?: string;
  label?: string;
  busyLabel?: string;
  accept?: string;
}) {
  const off = Boolean(busy || disabled);
  return (
    <label className={`${className}${off ? ' is-disabled' : ''}`} aria-disabled={off}>
      <input
        type="file"
        accept={accept}
        hidden
        disabled={off}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
      </svg>
      {busy ? busyLabel : label}
    </label>
  );
}

const PHOTO_ACCEPT = `${IMAGE_UPLOAD_TYPES.join(',')},.heic,.heif,image/heic,image/heif`;
export const VIDEO_ACCEPT = VIDEO_UPLOAD_TYPES.join(',');

/** "Unggah video": MP4/WebM picker; reads "Mengunggah video…" (with % when available) while a video uploads. */
export function UploadVideoButton({
  onFile,
  busy,
  progressPercent = null,
  disabled,
  className,
}: {
  onFile: (file: File) => void;
  busy?: boolean;
  progressPercent?: number | null;
  disabled?: boolean;
  className?: string;
}) {
  const busyLabel =
    typeof progressPercent === 'number'
      ? `Mengunggah video… ${progressPercent}%`
      : 'Mengunggah video…';
  return (
    <UploadPhotoButton
      onFile={onFile}
      busy={busy}
      disabled={disabled}
      className={className}
      label="Unggah video"
      busyLabel={busyLabel}
      accept={VIDEO_ACCEPT}
    />
  );
}

/** Poster thumbnail of a video with a play badge. */
export function VideoThumb({ poster }: { poster?: Blob }) {
  return (
    <>
      {poster ? <BlobImage blob={poster} alt="" /> : <span className="sx-asset__noposter" aria-hidden="true" />}
      <span className="sx-asset__play" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5v14l11-7z" />
        </svg>
      </span>
    </>
  );
}

interface PanelAssetsProps {
  images: StudioImageAsset[];
  ornaments: StudioImageAsset[];
  uploading: boolean;
  /** True when a click sets the selected block's photo background (block inspector on Latar). */
  pickForBackground: boolean;
  backgroundBlockLabel?: string;
  /** True when a click swaps the selected photo element's photo. */
  pickForReplace?: boolean;
  /** Asset order shown in the selected photo element (undefined = main photo). */
  replacingOrder?: number;
  onUpload: (file: File) => void;
  onUploadOrnament?: (file: File) => void;
  onPick: (asset: StudioImageAsset) => void;
  /** Photo tiles drag onto the phone; true while one is being dragged. */
  onDragStateChange?: (dragging: boolean) => void;
  videos?: StudioVideoAsset[];
  videoUploading?: boolean;
  videoUploadPercent?: number | null;
  onUploadVideo?: (file: File) => void;
  /** All 3 video orders are taken, stored videos still loading included (useVideoAssets().full). */
  videoLimitReached?: boolean;
  onPickVideo?: (video: StudioVideoAsset) => void;
  /** True when a click swaps the selected video element's video. */
  pickVideoForReplace?: boolean;
  /** Video order shown in the selected video element. */
  replacingVideoOrder?: number;
  /** Removes a video (and its poster); omitted = no remove buttons. */
  onRemoveVideo?: (video: StudioVideoAsset) => void;
  /** Fase D3: template music status and autoplay-on-open option (rev 2 only). */
  music?: StudioMusicAsset | null;
  /** Shown above the song, such as how it differs from the original design. */
  musicNote?: React.ReactNode;
  /** The picked song is being checked, or a save is running. */
  musicBusy?: boolean;
  /** Edit mode with a published version: that version plays the same song. */
  musicIsLive?: boolean;
  /** The design of one event: nothing changes for guests before it is published. */
  forEvent?: boolean;
  onUploadMusic?: (file: File) => void;
  onRemoveMusic?: () => void;
  autoplayOnOpen?: boolean;
  onAutoplayChange?: (on: boolean) => void;
  renderRevision?: 1 | 2;
  /** Admin Studio only: optional manual catalog preview images for the 2-phone card. */
  catalogThumbCover?: Blob | null;
  catalogThumbInner?: Blob | null;
  onUploadCatalogThumb?: (order: 0 | 1, file: File) => void;
  onRemoveCatalogThumb?: (order: 0 | 1) => void;
}

export function PanelAssets({
  images,
  ornaments,
  uploading,
  pickForBackground,
  backgroundBlockLabel,
  pickForReplace = false,
  replacingOrder,
  onUpload,
  onUploadOrnament,
  onPick,
  onDragStateChange,
  videos = [],
  videoUploading = false,
  videoUploadPercent = null,
  onUploadVideo,
  videoLimitReached = false,
  onPickVideo,
  pickVideoForReplace = false,
  replacingVideoOrder,
  onRemoveVideo,
  music = null,
  musicNote,
  musicBusy = false,
  musicIsLive = false,
  forEvent = false,
  onUploadMusic,
  onRemoveMusic,
  autoplayOnOpen = false,
  onAutoplayChange,
  renderRevision = 2,
  catalogThumbCover = null,
  catalogThumbInner = null,
  onUploadCatalogThumb,
  onRemoveCatalogThumb,
}: PanelAssetsProps) {
  const hasMusic = music !== null;
  const full = images.length >= BLOCK_LIMITS.maxImageAssets;
  const ornamentsFull = ornaments.length >= BLOCK_LIMITS.maxOrnamentAssets;
  const videosFull = videoLimitReached || videos.length >= BLOCK_LIMITS.maxVideoAssets;
  const videoTile = (video: StudioVideoAsset) => {
    const name = `Video ${video.order + 1}`;
    const action = pickVideoForReplace ? 'Ganti video terpilih' : `Tambah ${name.toLowerCase()} ke HP`;
    return (
      <div key={`video-${video.order}`} className="sx-asset-wrap">
        <button
          type="button"
          className="sx-asset sx-asset--video"
          title={action}
          aria-label={`${name}: ${action}`}
          aria-pressed={pickVideoForReplace ? video.order === replacingVideoOrder : undefined}
          onClick={() => onPickVideo?.(video)}
        >
          <VideoThumb poster={video.poster} />
          <small>Video</small>
        </button>
        {onRemoveVideo && (
          <button
            type="button"
            className="sx-asset-remove"
            title={`Hapus ${name.toLowerCase()}`}
            aria-label={`Hapus ${name.toLowerCase()}`}
            disabled={videoUploading || (pickVideoForReplace && video.order === replacingVideoOrder)}
            onClick={() => onRemoveVideo(video)}
          >
            ×
          </button>
        )}
      </div>
    );
  };
  const tile = (asset: StudioImageAsset) => {
    const isImage = asset.slot === 'image';
    const name = isImage ? `Foto ${asset.order + 1}` : `Hiasan ${asset.order + 1}`;
    const replacing = isImage && pickForReplace && !pickForBackground;
    const action = replacing ? 'Ganti foto terpilih' : isImage && pickForBackground ? `Jadikan latar ${backgroundBlockLabel ?? 'bagian'}` : `Tambah ${name.toLowerCase()} ke HP`;
    return (
      <button
        key={`${asset.slot}-${asset.order}`}
        type="button"
        className={`sx-asset${isImage ? '' : ' sx-checker'}`}
        title={action}
        aria-label={`${name}: ${action}`}
        aria-pressed={replacing ? asset.order === replacingOrder : undefined}
        onClick={() => onPick(asset)}
        draggable={isImage && !pickForBackground}
        onDragStart={(e) => {
          if (!isImage || pickForBackground) return;
          e.dataTransfer.setData(ASSET_DRAG_TYPE, String(asset.order));
          e.dataTransfer.setData('text/plain', name);
          e.dataTransfer.effectAllowed = 'copy';
          onDragStateChange?.(true);
        }}
        onDragEnd={() => onDragStateChange?.(false)}
      >
        <BlobImage blob={asset.blob} alt="" />
        <small>{isImage ? 'Foto' : 'Hiasan'}</small>
      </button>
    );
  };

  return (
    <div className="sx-assets-panel">
      <div className="sx-label">
        Foto <span className="sx-count">{images.length}/{BLOCK_LIMITS.maxImageAssets}</span>
      </div>
      <UploadPhotoButton onFile={onUpload} busy={uploading} disabled={full} />
      <div className="sx-upload-note">{full ? 'Maksimal 24 foto' : 'JPG, PNG, WebP atau HEIC, maksimal 25 MB'}</div>
      {pickForBackground && images.length > 0 && (
        <div className="sx-hint">
          Klik foto untuk menjadikannya <b>latar {backgroundBlockLabel ?? 'bagian'}</b>.
        </div>
      )}
      {pickForReplace && !pickForBackground && images.length > 0 && (
        <div className="sx-hint">
          Klik foto untuk <b>mengganti foto terpilih</b>.
        </div>
      )}
      {images.length > 0 ? (
        <div className="sx-assets">{images.map(tile)}</div>
      ) : (
        <div className="sx-placeholder">Belum ada foto. Unggah foto untuk latar bagian atau bingkai foto.</div>
      )}

      <div className="sx-label">
        Video <span className="sx-count">{videos.length}/{BLOCK_LIMITS.maxVideoAssets}</span>
      </div>
      <UploadVideoButton onFile={(file) => onUploadVideo?.(file)} busy={videoUploading} progressPercent={videoUploadPercent} disabled={videosFull || !onUploadVideo} />
      <div className="sx-upload-note">{videosFull ? `Maksimal 3 video per ${forEvent ? 'undangan' : 'template'}.` : 'MP4 atau WebM, maksimal 30 MB'}</div>
      {pickVideoForReplace && videos.length > 0 && (
        <div className="sx-hint">
          Klik video untuk <b>mengganti video terpilih</b>.
        </div>
      )}
      {videos.length > 0 ? (
        <div className="sx-assets">{videos.map(videoTile)}</div>
      ) : (
        <div className="sx-placeholder">Belum ada video. Unggah video untuk elemen video.</div>
      )}

      <div className="sx-label">
        Hiasan <span className="sx-count">{ornaments.length}/{BLOCK_LIMITS.maxOrnamentAssets}</span>
      </div>
      <UploadPhotoButton
        onFile={(file) => onUploadOrnament?.(file)}
        busy={uploading}
        disabled={ornamentsFull || !onUploadOrnament}
        label="Unggah hiasan"
      />
      <div className="sx-upload-note">
        {ornamentsFull ? 'Maksimal 8 hiasan' : 'PNG transparan, WebP, atau JPG, maksimal 25 MB'}
      </div>
      {ornaments.length > 0 ? (
        <div className="sx-assets">{ornaments.map(tile)}</div>
      ) : (
        <div className="sx-placeholder">Belum ada hiasan di {forEvent ? 'desain' : 'template'} ini.</div>
      )}

      <div className="sx-label">Musik</div>
      {musicNote}
      <div className="sx-music-box">
        <div className={`sx-music-status${hasMusic ? ' is-ready' : ''}`}>
          {!music ? 'Belum ada lagu' : music.unsaved ? 'Lagu baru, belum disimpan' : 'Lagu terpasang'}
        </div>
        {music?.name && <div className="sx-music-name" title={music.name}>{music.name}</div>}
        {music && <BlobAudio blob={music.blob} label={forEvent ? 'Dengarkan lagu undangan' : 'Dengarkan lagu template'} />}
        {onUploadMusic && (
          <div className="sx-music-actions">
            <UploadPhotoButton
              onFile={onUploadMusic}
              busy={musicBusy}
              busyLabel="Tunggu…"
              label={hasMusic ? 'Ganti lagu' : 'Unggah lagu'}
              accept={MUSIC_ACCEPT}
            />
            {hasMusic && onRemoveMusic && (
              <button type="button" className="sx-btn sx-btn--ghost" disabled={musicBusy} onClick={onRemoveMusic}>
                {music?.unsaved ? 'Batalkan' : 'Hapus lagu'}
              </button>
            )}
          </div>
        )}
        <div className="sx-upload-note">MP3, maksimal 10 MB</div>
        {music?.unsaved && (
          <div className="sx-hint">
            {forEvent
              ? 'Pilih “Simpan draf” untuk menyimpannya. Tamu mendengarnya setelah desain ditayangkan.'
              : musicIsLive
              ? 'Pilih “Simpan draft” di menu ⋯ untuk memasangnya. Template yang sudah tayang langsung ikut memakai lagu ini.'
              : 'Pilih “Simpan draft” di menu ⋯ kanan atas untuk memasangnya ke template.'}
          </div>
        )}
        {renderRevision === 2 && (
          <>
            <label className={`sx-music-autoplay${!hasMusic && !autoplayOnOpen ? ' is-disabled' : ''}`}>
              <input
                type="checkbox"
                checked={autoplayOnOpen}
                disabled={!hasMusic && !autoplayOnOpen}
                onChange={(e) => onAutoplayChange?.(e.target.checked)}
              />
              <span>Putar otomatis setelah Buka Undangan</span>
            </label>
            <div className="sx-hint">Beberapa browser bisa menolak; tamu tetap bisa memutar sendiri.</div>
          </>
        )}
      </div>

      {!forEvent && onUploadCatalogThumb && (
        <>
          <div className="sx-label">Tampilan di Katalog (2 HP)</div>
          <div className="sx-catalog-thumbs">
            {(
              [
                { order: 0 as const, title: 'HP 1 · Sampul', blob: catalogThumbCover },
                { order: 1 as const, title: 'HP 2 · Isi', blob: catalogThumbInner },
              ]
            ).map(({ order, title, blob }) => (
              <div key={order} className="sx-catalog-slot">
                <div className="sx-catalog-slot__title">{title}</div>
                <div className="sx-catalog-slot__preview">
                  {blob ? (
                    <BlobImage blob={blob} alt={title} />
                  ) : (
                    <span className="sx-catalog-slot__auto">Otomatis</span>
                  )}
                </div>
                <div className="sx-catalog-slot__actions">
                  <UploadPhotoButton
                    onFile={(file) => onUploadCatalogThumb(order, file)}
                    label={blob ? 'Ganti' : 'Unggah'}
                    className="sx-btn sx-btn--ghost"
                  />
                  {blob && onRemoveCatalogThumb && (
                    <button
                      type="button"
                      className="sx-btn sx-btn--ghost"
                      onClick={() => onRemoveCatalogThumb(order)}
                    >
                      Kembali otomatis
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="sx-hint">Kosong = otomatis dari foto/latar template. Simpan template untuk menerapkan ke katalog.</div>
        </>
      )}
    </div>
  );
}
