'use client';

import React from 'react';
import type { AnimatedLayerConfig } from '../utils/template-studio-model';

interface AnimatedLayersPanelProps {
  layers: AnimatedLayerConfig[];
  selectedLayerId: string | null;
  availableOrnaments: Array<{ order: number; label: string; previewUrl?: string }>;
  onSelectLayer: (id: string | null) => void;
  onUploadOrnament: (file: File) => void;
  onAddLayer: (ornamentOrder: number) => void;
  onToggleHidden: (id: string) => void;
  onRemoveLayer: (id: string) => void;
}

export function AnimatedLayersPanel({
  layers,
  selectedLayerId,
  availableOrnaments,
  onSelectLayer,
  onUploadOrnament,
  onAddLayer,
  onToggleHidden,
  onRemoveLayer,
}: AnimatedLayersPanelProps) {
  return (
    <div className="studio-drawer-stack">
      <div className="studio-section-block">
        <div className="studio-section-block__head">
          <span>Upload Aset Transparan</span>
          <span className="studio-pill-count">{availableOrnaments.length}/8</span>
        </div>
        <p className="studio-field__hint">
          Unggah PNG atau WebP transparan (kupu-kupu, ornamen bunga, pulau melayang) lalu tambahkan ke kanvas.
        </p>
        <label className="studio-upload-btn">
          <input
            type="file"
            accept="image/png,image/webp"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadOrnament(file);
              e.target.value = '';
            }}
          />
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span>Pilih File PNG / WebP</span>
        </label>

        {availableOrnaments.length > 0 && (
          <div className="studio-ornament-grid">
            {availableOrnaments.map((orn) => (
              <button
                key={orn.order}
                type="button"
                className="studio-ornament-tile"
                onClick={() => onAddLayer(orn.order)}
                disabled={layers.length >= 8}
                title={`Tambahkan ${orn.label} ke kanvas`}
              >
                {orn.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={orn.previewUrl} alt={orn.label} className="studio-ornament-tile__img" />
                ) : (
                  <span className="studio-ornament-tile__placeholder">#{orn.order + 1}</span>
                )}
                <span className="studio-ornament-tile__label">+ Pakai</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="studio-section-block">
        <div className="studio-section-block__head">
          <span>Layer Aktif di Kanvas</span>
          <span className="studio-pill-count">{layers.length}/8</span>
        </div>

        {layers.length === 0 ? (
          <div className="studio-empty-box">
            Belum ada layer bergerak. Unggah aset PNG/WebP di atas untuk menambahkan elemen animasi.
          </div>
        ) : (
          <div className="studio-layer-list">
            {layers.map((layer) => {
              const isSelected = layer.id === selectedLayerId;
              return (
                <div
                  key={layer.id}
                  className={`studio-layer-item ${isSelected ? 'studio-layer-item--active' : ''}`}
                >
                  <button
                    type="button"
                    className="studio-layer-item__main"
                    onClick={() => onSelectLayer(isSelected ? null : layer.id)}
                  >
                    <span className="studio-layer-item__name">
                      {layer.label || `Layer ${layer.assetOrder + 1}`}
                    </span>
                    <span className="studio-layer-item__meta">
                      {layer.scope === 'cover' ? 'Sampul' : layer.scope === 'hero' ? 'Hero' : 'Mengambang'} · {layer.animation}
                    </span>
                  </button>
                  <div className="studio-layer-item__actions">
                    <button
                      type="button"
                      className="studio-icon-btn"
                      onClick={() => onToggleHidden(layer.id)}
                      title={layer.hidden ? 'Tampilkan layer' : 'Sembunyikan layer'}
                      aria-label={layer.hidden ? 'Tampilkan layer' : 'Sembunyikan layer'}
                    >
                      {layer.hidden ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                      )}
                    </button>
                    <button
                      type="button"
                      className="studio-icon-btn studio-icon-btn--danger"
                      onClick={() => onRemoveLayer(layer.id)}
                      title="Hapus layer"
                      aria-label="Hapus layer"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
