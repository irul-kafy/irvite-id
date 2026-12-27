'use client';

import React from 'react';
import type { EditorSnapshot } from '../utils/template-studio-model';

interface StudioRiwayatPanelProps {
  history: EditorSnapshot[];
  historyIndex: number;
  onRestoreIndex: (index: number) => void;
  onResetScopeLayout: (scope: 'cover' | 'page') => void;
}

export function StudioRiwayatPanel({
  history,
  historyIndex,
  onRestoreIndex,
  onResetScopeLayout,
}: StudioRiwayatPanelProps) {
  const reversed = history
    .map((snap, idx) => ({ snap, idx }))
    .reverse();

  return (
    <div className="studio-drawer-stack">
      <div className="irv-history-list">
        {reversed.map(({ snap, idx }) => {
          const isCurrent = idx === historyIndex;
          return (
            <div
              key={idx}
              className={`irv-history-item ${isCurrent ? 'irv-history-item--current' : ''}`}
            >
              <div className="irv-history-dot" aria-hidden="true" />
              <div className="irv-history-meta">
                <strong>{idx === 0 ? 'Kondisi Awal Sesi' : `Revisi #${idx}`}</strong>
                <span>
                  {snap.name} • {snap.config.animatedLayers?.length ?? 0} layer
                </span>
                <div className="irv-history-actions">
                  <button
                    type="button"
                    className="irv-chip"
                    onClick={() => onRestoreIndex(idx)}
                    disabled={isCurrent}
                  >
                    {isCurrent ? 'Aktif Saat Ini' : 'Pulihkan'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="irv-reset-box">
        <strong>Tata letak berantakan?</strong>
        <p>
          Kembalikan posisi dan ukuran layer ornamen ke posisi awal yang rapi. Warna, teks, dan aset tetap aman.
        </p>
        <div className="irv-reset-actions">
          <button
            type="button"
            className="irv-chip"
            onClick={() => onResetScopeLayout('cover')}
          >
            Reset Sampul
          </button>
          <button
            type="button"
            className="irv-chip"
            onClick={() => onResetScopeLayout('page')}
          >
            Reset Isi Undangan
          </button>
        </div>
      </div>
    </div>
  );
}
