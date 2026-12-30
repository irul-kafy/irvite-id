'use client';

import React, { useState } from 'react';
import {
  ORNAMENT_CATEGORIES,
  ornamentMaskStyle,
  ornamentThumbColor,
  ornamentsInCategory,
  type OrnamentLibraryCategory,
} from '../../utils/ornament-library';
import { BlobImage, UploadPhotoButton } from './panel-assets';
import type { StudioImageAsset } from './use-image-assets';

interface OrnamentPickerProps {
  id?: string;
  /** Origin of web-invitation (the preview iframe's origin): the library SVGs are served there. */
  invitationOrigin: string;
  /** Colour a new library ornament renders in (theme secondary); too light → ink for the thumbnails. */
  color: string;
  /** Ornament files uploaded to this template. */
  templateOrnaments: readonly Pick<StudioImageAsset, 'slot' | 'order' | 'blob'>[];
  onPickLibrary: (key: string) => void;
  onPickTemplate: (order: number) => void;
  onUploadOrnament?: (file: File) => void;
  uploading?: boolean;
  ornamentLimitReached?: boolean;
}

/** Built-in ornament grid by category, plus the template's own uploaded ornaments. */
export function OrnamentPicker({
  id,
  invitationOrigin,
  color,
  templateOrnaments,
  onPickLibrary,
  onPickTemplate,
  onUploadOrnament,
  uploading = false,
  ornamentLimitReached = false,
}: OrnamentPickerProps) {
  const [category, setCategory] = useState<OrnamentLibraryCategory>('bunga');
  const items = ornamentsInCategory(category);
  const thumbColor = ornamentThumbColor(color);
  const gridId = `${id ?? 'sx-ornament-picker'}-grid`;
  const categoryLabel = ORNAMENT_CATEGORIES.find((c) => c.key === category)?.label ?? '';

  return (
    <div className="sx-orn-picker" id={id}>
      {/* Plain toggle buttons (one pressed): simpler and honest compared with a tablist without arrow keys. */}
      <div className="sx-orn-tabs" role="group" aria-label="Kategori hiasan">
        {ORNAMENT_CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={c.key === category}
            aria-controls={gridId}
            className={c.key === category ? 'on' : undefined}
            onClick={() => setCategory(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="sx-orn-grid" id={gridId} role="group" aria-label={`Hiasan ${categoryLabel}`}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className="sx-orn-item"
            title={item.label}
            aria-label={`Tambah hiasan ${item.label}`}
            onClick={() => onPickLibrary(item.key)}
          >
            <span
              className="sx-orn-thumb"
              aria-hidden="true"
              // Fill the square tile; `contain` keeps the artwork's ratio.
              style={{ ...ornamentMaskStyle(item, thumbColor, invitationOrigin), aspectRatio: 'auto', height: '100%' }}
            />
          </button>
        ))}
      </div>

      <div className="sx-label">Hiasan template</div>
      {onUploadOrnament && (
        <UploadPhotoButton
          onFile={onUploadOrnament}
          busy={uploading}
          disabled={ornamentLimitReached}
          label="Unggah hiasan"
        />
      )}
      {templateOrnaments.length > 0 ? (
        <div className="sx-orn-grid">
          {templateOrnaments.map((asset) => (
            <button
              key={asset.order}
              type="button"
              className="sx-orn-item sx-checker"
              title={`Hiasan template ${asset.order + 1}`}
              aria-label={`Tambah hiasan template ${asset.order + 1}`}
              onClick={() => onPickTemplate(asset.order)}
            >
              <BlobImage blob={asset.blob} alt="" />
            </button>
          ))}
        </div>
      ) : (
        <div className="sx-placeholder">Belum ada hiasan unggahan. Unggah file hiasan di tab Aset.</div>
      )}
    </div>
  );
}
