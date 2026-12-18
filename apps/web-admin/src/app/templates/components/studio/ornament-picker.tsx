'use client';

import React, { useState } from 'react';
import {
  ORNAMENT_CATEGORIES,
  ornamentMaskStyle,
  ornamentsInCategory,
  type OrnamentLibraryCategory,
} from '../../utils/ornament-library';
import { BlobImage } from './panel-assets';
import type { StudioImageAsset } from './use-image-assets';

interface OrnamentPickerProps {
  id?: string;
  /** Origin of web-invitation (the preview iframe's origin): the library SVGs are served there. */
  invitationOrigin: string;
  /** Thumbnail colour: the colour a new library ornament gets (theme secondary). */
  color: string;
  /** Ornament files uploaded to this template. */
  templateOrnaments: readonly Pick<StudioImageAsset, 'slot' | 'order' | 'blob'>[];
  onPickLibrary: (key: string) => void;
  onPickTemplate: (order: number) => void;
}

/** Built-in ornament grid by category, plus the template's own uploaded ornaments. */
export function OrnamentPicker({
  id,
  invitationOrigin,
  color,
  templateOrnaments,
  onPickLibrary,
  onPickTemplate,
}: OrnamentPickerProps) {
  const [category, setCategory] = useState<OrnamentLibraryCategory>('bunga');
  const items = ornamentsInCategory(category);
  const panelId = `${id ?? 'sx-ornament-picker'}-grid`;

  return (
    <div className="sx-orn-picker" id={id}>
      <div className="sx-orn-tabs" role="tablist" aria-label="Kategori hiasan">
        {ORNAMENT_CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={c.key === category}
            aria-controls={panelId}
            className={c.key === category ? 'on' : undefined}
            onClick={() => setCategory(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="sx-orn-grid" id={panelId} role="tabpanel">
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
              style={{ ...ornamentMaskStyle(item, color, invitationOrigin), aspectRatio: 'auto', height: '100%' }}
            />
          </button>
        ))}
      </div>

      <div className="sx-label">Hiasan template</div>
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
