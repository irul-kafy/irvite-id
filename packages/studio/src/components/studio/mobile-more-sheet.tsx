'use client';

import React from 'react';

interface MobileMoreSheetProps {
  mode: 'create' | 'edit';
  forEvent: boolean;
  layerCount: number;
  focus: 'cover' | 'page';
  device: 'mobile' | 'desktop';
  layoutLocked: boolean;
  tryMode: boolean;
  canTryMode: boolean;
  multiSelectMode: boolean;
  saving: boolean;
  validationErrors: readonly string[];
  themeCode: string;
  onThemeCodeChange: (code: string) => void;
  onOpenPersiapan: () => void;
  onOpenLayers: () => void;
  onOpenHistory: () => void;
  onFocusChange: (focus: 'cover' | 'page') => void;
  onDeviceChange: (device: 'mobile' | 'desktop') => void;
  onReplay: () => void;
  onToggleTryMode?: () => void;
  onToggleLayoutLock: () => void;
  onToggleMultiSelect: () => void;
  onSaveDraft: () => void;
  onDuplicate: () => void;
  onSwitchToImport?: () => void;
}

/** Overflow panel (`⋯`) giving mobile touch access to every remaining Studio action (Tahap 4c). */
export function MobileMoreSheet({
  mode,
  forEvent,
  layerCount,
  focus,
  device,
  layoutLocked,
  tryMode,
  canTryMode,
  multiSelectMode,
  saving,
  validationErrors,
  themeCode,
  onThemeCodeChange,
  onOpenPersiapan,
  onOpenLayers,
  onOpenHistory,
  onFocusChange,
  onDeviceChange,
  onReplay,
  onToggleTryMode,
  onToggleLayoutLock,
  onToggleMultiSelect,
  onSaveDraft,
  onDuplicate,
  onSwitchToImport,
}: MobileMoreSheetProps) {
  const blocked = validationErrors.length > 0;

  return (
    <div className="sx-mmore">
      <div className="sx-mmore__section">
        <div className="sx-mmore__title">Panel</div>
        <div className="sx-mmore__grid">
          <button type="button" className="sx-mmore__item" onClick={onOpenPersiapan}>
            Persiapan
          </button>
          <button type="button" className="sx-mmore__item" onClick={onOpenLayers}>
            Lapisan ({layerCount})
          </button>
          <button type="button" className="sx-mmore__item" onClick={onOpenHistory}>
            Riwayat
          </button>
        </div>
      </div>

      <div className="sx-mmore__section">
        <div className="sx-mmore__title">Tampilan kanvas</div>
        <div className="sx-mmore__grid">
          <button
            type="button"
            className={`sx-mmore__item${focus === 'cover' ? ' on' : ''}`}
            aria-pressed={focus === 'cover'}
            onClick={() => onFocusChange('cover')}
          >
            Sampul
          </button>
          <button
            type="button"
            className={`sx-mmore__item${focus === 'page' ? ' on' : ''}`}
            aria-pressed={focus === 'page'}
            onClick={() => onFocusChange('page')}
          >
            Isi undangan
          </button>
          <button
            type="button"
            className={`sx-mmore__item${device === 'mobile' ? ' on' : ''}`}
            aria-pressed={device === 'mobile'}
            onClick={() => onDeviceChange('mobile')}
          >
            Layar HP
          </button>
          <button
            type="button"
            className={`sx-mmore__item${device === 'desktop' ? ' on' : ''}`}
            aria-pressed={device === 'desktop'}
            onClick={() => onDeviceChange('desktop')}
          >
            Layar Desktop
          </button>
          <button type="button" className="sx-mmore__item" onClick={onReplay}>
            Putar animasi
          </button>
          <button
            type="button"
            className={`sx-mmore__item${layoutLocked ? ' on' : ''}`}
            aria-pressed={layoutLocked}
            onClick={onToggleLayoutLock}
          >
            {layoutLocked ? 'Buka kunci' : 'Kunci tampilan'}
          </button>
          <button
            type="button"
            className={`sx-mmore__item${multiSelectMode ? ' on' : ''}`}
            aria-pressed={multiSelectMode}
            onClick={onToggleMultiSelect}
          >
            {multiSelectMode ? 'Selesai pilih' : 'Pilih banyak'}
          </button>
          {canTryMode && onToggleTryMode && (
            <button
              type="button"
              className={`sx-mmore__item${tryMode ? ' on' : ''}`}
              aria-pressed={tryMode}
              onClick={onToggleTryMode}
            >
              {tryMode ? 'Selesai coba' : 'Coba aksi'}
            </button>
          )}
        </div>
      </div>

      <div className="sx-mmore__section">
        <div className="sx-mmore__title">Simpan &amp; lainnya</div>
        {blocked && (
          <ul className="sx-mmore__errors" role="alert">
            {validationErrors.map((msg, i) => (
              <li key={`${i}-${msg}`}>{msg}</li>
            ))}
          </ul>
        )}
        <div className="sx-mmore__stack">
          <button
            type="button"
            className="sx-btn sx-btn--ghost sx-mmore__full"
            disabled={saving || blocked}
            onClick={onSaveDraft}
          >
            {saving ? 'Menyimpan…' : 'Simpan draf'}
          </button>
          {!forEvent && mode === 'edit' && (
            <button
              type="button"
              className="sx-btn sx-btn--ghost sx-mmore__full"
              disabled={saving}
              onClick={onDuplicate}
            >
              Duplikat template
            </button>
          )}
          {!forEvent && onSwitchToImport && (
            <button
              type="button"
              className="sx-btn sx-btn--ghost sx-mmore__full"
              onClick={onSwitchToImport}
            >
              Impor paket ZIP
            </button>
          )}
          {!forEvent && mode === 'create' && (
            <label className="sx-mmore__field">
              <span>Kode template</span>
              <input
                id="template-code-input"
                className="studio-input"
                value={themeCode}
                onChange={(e) => onThemeCodeChange(e.target.value.toUpperCase())}
                placeholder="Kosongkan untuk dibuat otomatis"
                maxLength={60}
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
