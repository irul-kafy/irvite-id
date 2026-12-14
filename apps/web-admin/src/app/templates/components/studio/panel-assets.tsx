'use client';

import React, { useEffect, useRef } from 'react';
import { BLOCK_LIMITS } from '../../utils/studio-blocks';
import { ASSET_DRAG_TYPE } from '../../utils/studio-drop';
import { IMAGE_UPLOAD_TYPES, type StudioImageAsset } from './use-image-assets';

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

/** "Unggah foto" button: a hidden file input that hands one file to `onFile`. */
export function UploadPhotoButton({
  onFile,
  busy,
  disabled,
  className = 'sx-btn sx-btn--ghost sx-upload',
  label = 'Unggah foto',
}: {
  onFile: (file: File) => void;
  busy?: boolean;
  disabled?: boolean;
  className?: string;
  label?: string;
}) {
  const off = Boolean(busy || disabled);
  return (
    <label className={`${className}${off ? ' is-disabled' : ''}`} aria-disabled={off}>
      <input
        type="file"
        accept={`${IMAGE_UPLOAD_TYPES.join(',')},.heic,.heif,image/heic,image/heif`}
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
      {busy ? 'Mengunggah…' : label}
    </label>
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
  onPick: (asset: StudioImageAsset) => void;
  /** Photo tiles drag onto the phone; true while one is being dragged. */
  onDragStateChange?: (dragging: boolean) => void;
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
  onPick,
  onDragStateChange,
}: PanelAssetsProps) {
  const full = images.length >= BLOCK_LIMITS.maxImageAssets;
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

      <div className="sx-label">Hiasan</div>
      {ornaments.length > 0 ? (
        <div className="sx-assets">{ornaments.map(tile)}</div>
      ) : (
        <div className="sx-placeholder">Belum ada hiasan di template ini.</div>
      )}
    </div>
  );
}
