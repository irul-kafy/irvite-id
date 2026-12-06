'use client';

import React from 'react';
import type { AnimatedLayerConfig } from '../utils/template-studio-model';

interface StudioFloatingToolbarProps {
  layer: AnimatedLayerConfig;
  onPatch: (patch: Partial<AnimatedLayerConfig>) => void;
  onDelete: () => void;
  onChangeAsset: () => void;
}

export function StudioFloatingToolbar({
  layer,
  onPatch,
  onDelete,
  onChangeAsset,
}: StudioFloatingToolbarProps) {
  return (
    <div className="irv-floating-toolbar" role="toolbar" aria-label="Aksi Cepat Layer">
      <button
        type="button"
        className="irv-toolbar-btn"
        onClick={onChangeAsset}
        title="Ganti aset ornamen"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
      </button>
      <button
        type="button"
        className="irv-toolbar-btn"
        onClick={() => onPatch({ rotation: (((layer.rotation ?? 0) + 15 + 180) % 360) - 180 })}
        title="Putar +15°"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
          <polyline points="21 3 21 8 16 8" />
        </svg>
      </button>
      <button
        type="button"
        className={`irv-toolbar-btn ${layer.flipX ? 'irv-toolbar-btn--active' : ''}`}
        onClick={() => onPatch({ flipX: !layer.flipX })}
        title="Balik Horizontal"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 3v18" />
          <path d="M8 7l-5 5 5 5V7z" />
          <path d="M16 7l5 5-5 5V7z" />
        </svg>
      </button>
      <button
        type="button"
        className="irv-toolbar-btn"
        onClick={() => onPatch({ zIndex: Math.min(10, layer.zIndex + 1) })}
        title="Naikkan Lapisan"
      >
        ↑
      </button>
      <button
        type="button"
        className="irv-toolbar-btn"
        onClick={() => onPatch({ zIndex: Math.max(1, layer.zIndex - 1) })}
        title="Turunkan Lapisan"
      >
        ↓
      </button>
      <button
        type="button"
        className={`irv-toolbar-btn ${layer.locked ? 'irv-toolbar-btn--active' : ''}`}
        onClick={() => onPatch({ locked: !layer.locked })}
        title={layer.locked ? 'Buka kunci posisi' : 'Kunci posisi'}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="11" width="18" height="11" rx="2" />
          <path d={layer.locked ? 'M7 11V7a5 5 0 0 1 10 0v4' : 'M7 11V7a5 5 0 0 1 9.9-1'} />
        </svg>
      </button>
      <button
        type="button"
        className="irv-toolbar-btn irv-toolbar-btn--danger"
        onClick={onDelete}
        title="Hapus layer"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        </svg>
      </button>
    </div>
  );
}
