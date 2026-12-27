'use client';

import React, { useEffect, useRef, useState } from 'react';
import { autosaveLabel, type AutosaveState } from '../../utils/autosave';

export type StudioSaveStatus = 'saved' | 'dirty' | 'saving';

export const SAVE_STATUS_LABELS: Record<StudioSaveStatus, string> = {
  saved: 'Tersimpan · baru saja',
  dirty: 'Ada perubahan',
  saving: 'Menyimpan…',
};

interface StudioTopBarProps {
  mode: 'create' | 'edit';
  templateId?: string;
  /** The design of one event: its title is fixed here and the catalog actions are gone. */
  forEvent?: boolean;
  name: string;
  onRename: (name: string) => void;
  saveStatus: StudioSaveStatus;
  /** Edit mode: draft autosave state; its label replaces the save status while it has one. */
  autosave?: AutosaveState;
  /** Edit mode: which template version is being edited (e.g. "Draft v3 · belum ditayangkan"). */
  versionLabel?: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  focus: 'cover' | 'page';
  onFocusChange: (focus: 'cover' | 'page') => void;
  device: 'mobile' | 'desktop';
  onDeviceChange: (device: 'mobile' | 'desktop') => void;
  layoutLocked?: boolean;
  onToggleLayoutLock?: () => void;
  onReplay: () => void;
  /** Coba mode (Fase D1): the preview runs click actions instead of selecting. */
  tryMode?: boolean;
  onToggleTryMode?: () => void;
  onBack: () => void;
  isSuperAdmin: boolean;
  saving: boolean;
  onPublish: () => void;
  onSaveDraft: () => void;
  onDuplicate: () => void;
  onSwitchToImport?: () => void;
  themeCode: string;
  onThemeCodeChange: (code: string) => void;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  /** Validation messages (Indonesian); saving is disabled while any exist. */
  validationErrors?: readonly string[];
  /** Compact mobile layout (< 900px, Tahap 4c). */
  isMobile?: boolean;
  previewFullscreen?: boolean;
  onTogglePreviewFullscreen?: () => void;
}

/** Status text + CSS modifier: a manual save wins, then the autosave label, then the save status. */
export function topBarStatus(saveStatus: StudioSaveStatus, autosave?: AutosaveState): { label: string; modifier: string } {
  const label = saveStatus === 'saving' || !autosave ? null : autosaveLabel(autosave);
  if (!label || !autosave) return { label: SAVE_STATUS_LABELS[saveStatus], modifier: saveStatus };
  return { label, modifier: autosave.status };
}

export const SAVE_BLOCKED_TITLE = 'Perbaiki dulu sebelum menyimpan';

function ValidationList({ errors, className }: { errors: readonly string[]; className: string }) {
  if (errors.length === 0) return null;
  return (
    <div className={className} role="alert">
      <b>{SAVE_BLOCKED_TITLE}:</b>
      <ul>
        {errors.map((msg, i) => (
          <li key={`${i}-${msg}`}>{msg}</li>
        ))}
      </ul>
    </div>
  );
}

const Svg = ({ children, size = 17, fill = 'none' }: { children: React.ReactNode; size?: number; fill?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={fill}
    stroke={fill === 'none' ? 'currentColor' : undefined}
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

/** Name input that commits on blur/Enter only (the reducer has no merge for rename). */
function NameField({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  const [prevName, setPrevName] = useState(name);
  if (name !== prevName) {
    // External change (undo/redo/load): show it.
    setPrevName(name);
    setDraft(name);
  }

  const commit = () => {
    const next = draft.trim();
    if (!next) {
      setDraft(name);
      return;
    }
    if (next !== name) onRename(next);
  };

  return (
    <input
      className="sx-doc__name"
      value={draft}
      maxLength={120}
      aria-label="Nama template"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(name);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function StudioTopBar(props: StudioTopBarProps) {
  const {
    mode,
    templateId,
    forEvent = false,
    name,
    onRename,
    saveStatus,
    autosave,
    versionLabel,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    focus,
    onFocusChange,
    device,
    onDeviceChange,
    layoutLocked = false,
    onToggleLayoutLock,
    onReplay,
    tryMode = false,
    onToggleTryMode,
    onBack,
    isSuperAdmin,
    saving,
    onPublish,
    onSaveDraft,
    onDuplicate,
    onSwitchToImport,
    themeCode,
    onThemeCodeChange,
    menuOpen,
    onMenuOpenChange,
    validationErrors = [],
    isMobile = false,
    previewFullscreen = false,
    onTogglePreviewFullscreen,
  } = props;

  const status = topBarStatus(saveStatus, autosave);
  const blocked = validationErrors.length > 0;
  const saveDisabled = saving || blocked;
  const blockedTitle = blocked ? `${SAVE_BLOCKED_TITLE}: ${validationErrors.join('; ')}` : undefined;

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onMenuOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onMenuOpenChange(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, onMenuOpenChange]);

  const canPreview = mode === 'edit' && Boolean(templateId);
  const previewHref = canPreview ? `/templates/${encodeURIComponent(templateId as string)}/preview` : undefined;

  if (isMobile) {
    return (
      <header className="sx-top sx-top--mobile">
        <button
          type="button"
          className="sx-top__back sx-mbtn"
          onClick={previewFullscreen && onTogglePreviewFullscreen ? onTogglePreviewFullscreen : onBack}
          title={previewFullscreen ? 'Selesai lihat' : 'Kembali'}
          aria-label={previewFullscreen ? 'Selesai lihat' : forEvent ? 'Kembali ke acara' : 'Kembali ke katalog'}
        >
          <Svg size={20}>
            <path d="M15 18l-6-6 6-6" />
          </Svg>
        </button>

        {previewFullscreen ? (
          <div className="sx-mtop__title">
            <span>Pratinjau</span>
          </div>
        ) : (
          <div className="sx-mtop__undo">
            <button type="button" className="sx-icon-btn sx-mbtn" onClick={onUndo} disabled={!canUndo} aria-label="Urungkan">
              <Svg size={18}>
                <path d="M9 14L4 9l5-5" />
                <path d="M4 9h11a5 5 0 010 10h-3" />
              </Svg>
            </button>
            <button type="button" className="sx-icon-btn sx-mbtn" onClick={onRedo} disabled={!canRedo} aria-label="Ulangi">
              <Svg size={18}>
                <path d="M15 14l5-5-5-5" />
                <path d="M20 9H9a5 5 0 000 10h3" />
              </Svg>
            </button>
          </div>
        )}

        <span
          className={`sx-mstatus sx-doc__status--${status.modifier}`}
          role="status"
          aria-label={status.label}
          title={status.label}
        >
          <i />
        </span>

        <div className="sx-mtop__right">
          {onTogglePreviewFullscreen && (
            <button
              type="button"
              className="sx-btn sx-btn--ghost sx-mbtn-pill"
              onClick={onTogglePreviewFullscreen}
            >
              {previewFullscreen ? 'Edit' : 'Lihat'}
            </button>
          )}
          {!previewFullscreen && (
            forEvent || isSuperAdmin ? (
              <button
                type="button"
                className="sx-btn sx-btn--primary sx-mbtn-pill"
                onClick={onPublish}
                disabled={saveDisabled}
                title={blockedTitle}
              >
                {saving ? '…' : 'Tayang'}
              </button>
            ) : (
              <button
                type="button"
                className="sx-btn sx-btn--primary sx-mbtn-pill"
                onClick={onSaveDraft}
                disabled={saveDisabled}
                title={blockedTitle}
              >
                {saving ? '…' : 'Simpan'}
              </button>
            )
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="sx-top">
      <button type="button" className="sx-top__back" onClick={onBack} title="Kembali" aria-label={forEvent ? 'Kembali ke acara' : 'Kembali ke katalog'}>
        <Svg size={18}>
          <path d="M15 18l-6-6 6-6" />
        </Svg>
      </button>
      <div className="sx-brand" aria-hidden="true">
        i
      </div>
      <div className="sx-doc">
        {forEvent ? (
          <span className="sx-doc__name sx-doc__name--fixed" title={name}>
            {name}
          </span>
        ) : (
          <NameField name={name} onRename={onRename} />
        )}
        <span className={`sx-doc__status sx-doc__status--${status.modifier}`} role="status" title={status.label}>
          <i />
          <span className="sx-doc__status-text">{status.label}</span>
          {versionLabel && <span className="sx-doc__version">· {versionLabel}</span>}
        </span>
      </div>

      <div className="sx-top__center">
        <button type="button" className="sx-icon-btn" onClick={onUndo} disabled={!canUndo} title="Urungkan (Ctrl+Z)" aria-label="Urungkan">
          <Svg>
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h11a5 5 0 010 10h-3" />
          </Svg>
        </button>
        <button type="button" className="sx-icon-btn" onClick={onRedo} disabled={!canRedo} title="Ulangi (Ctrl+Shift+Z)" aria-label="Ulangi">
          <Svg>
            <path d="M15 14l5-5-5-5" />
            <path d="M20 9H9a5 5 0 000 10h3" />
          </Svg>
        </button>
        <div className="sx-sep" />
        <div className="sx-grp" role="group" aria-label="Bagian yang ditampilkan">
          <button type="button" className={focus === 'cover' ? 'on' : ''} aria-pressed={focus === 'cover'} onClick={() => onFocusChange('cover')}>
            Sampul
          </button>
          <button type="button" className={focus === 'page' ? 'on' : ''} aria-pressed={focus === 'page'} onClick={() => onFocusChange('page')}>
            Isi undangan
          </button>
        </div>
        <div className="sx-grp" role="group" aria-label="Perangkat pratinjau">
          <button type="button" className={device === 'mobile' ? 'on' : ''} aria-pressed={device === 'mobile'} title="HP" aria-label="HP" onClick={() => onDeviceChange('mobile')}>
            <Svg size={15}>
              <rect x="7" y="2" width="10" height="20" rx="2" />
            </Svg>
          </button>
          <button type="button" className={device === 'desktop' ? 'on' : ''} aria-pressed={device === 'desktop'} title="Desktop" aria-label="Desktop" onClick={() => onDeviceChange('desktop')}>
            <Svg size={16}>
              <rect x="2" y="4" width="20" height="13" rx="2" />
              <path d="M8 21h8" />
            </Svg>
          </button>
        </div>
        <button type="button" className="sx-icon-btn" onClick={onReplay} title="Putar ulang animasi" aria-label="Putar ulang animasi">
          <Svg size={16} fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </Svg>
        </button>
        {onToggleTryMode && (
          <button
            type="button"
            className={`sx-lock-btn sx-try-btn${tryMode ? ' on' : ''}`}
            aria-pressed={tryMode}
            title={
              tryMode
                ? 'Mode coba aktif. Klik untuk kembali memilih elemen'
                : 'Coba aksi klik di pratinjau (tidak ada yang tersimpan)'
            }
            onClick={onToggleTryMode}
          >
            <Svg size={14}>
              <path d="M9 11V5a2 2 0 014 0v6" />
              <path d="M13 10a2 2 0 014 0v3a7 7 0 01-7 7h-.5a6 6 0 01-5.2-3L3 14.5a1.6 1.6 0 012.6-1.8L9 15" />
            </Svg>
            <span>{tryMode ? 'Selesai coba' : 'Coba'}</span>
          </button>
        )}
        {onToggleLayoutLock && (
          <button
            type="button"
            className={`sx-lock-btn${layoutLocked ? ' on' : ''}`}
            aria-pressed={layoutLocked}
            title={
              layoutLocked
                ? 'Tampilan terkunci — klik untuk mengizinkan geser & ubah ukuran'
                : 'Kunci tampilan — cegah geser & ubah ukuran elemen (isi & gaya tetap bisa diubah)'
            }
            onClick={onToggleLayoutLock}
          >
            <Svg size={14}>
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d={layoutLocked ? 'M8 11V7a4 4 0 018 0v4' : 'M8 11V7a4 4 0 017.5-2'} />
            </Svg>
            <span>{layoutLocked ? 'Tampilan terkunci' : 'Kunci tampilan'}</span>
          </button>
        )}
      </div>

      <div className="sx-top__right">
        {forEvent ? (
          <button type="button" className="sx-btn sx-btn--ghost" onClick={onSaveDraft} disabled={saveDisabled} title={blockedTitle}>
            Simpan draf
          </button>
        ) : previewHref ? (
          <a className="sx-btn sx-btn--ghost" href={previewHref} target="_blank" rel="noopener noreferrer">
            <Svg size={15}>
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </Svg>
            Pratinjau
          </a>
        ) : (
          <span title="Simpan dulu" className="sx-btn-wrap">
            <button type="button" className="sx-btn sx-btn--ghost" disabled aria-label="Pratinjau (simpan dulu)">
              <Svg size={15}>
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </Svg>
              Pratinjau
            </button>
          </span>
        )}
        <div className="sx-publish">
          {forEvent || isSuperAdmin ? (
            <button type="button" className="sx-btn sx-btn--primary" onClick={onPublish} disabled={saveDisabled} title={blockedTitle}>
              {forEvent ? 'Tayangkan desain' : 'Tayangkan'}
            </button>
          ) : (
            <button type="button" className="sx-btn sx-btn--primary" onClick={onSaveDraft} disabled={saveDisabled} title={blockedTitle}>
              Simpan draft
            </button>
          )}
          {(forEvent || !menuOpen) && <ValidationList errors={validationErrors} className="sx-publish__errors" />}
        </div>
        {!forEvent && (
          <div className="sx-menu" ref={menuRef}>
            <button
              type="button"
              className="sx-icon-btn"
              title="Lainnya"
              aria-label="Menu lainnya"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => onMenuOpenChange(!menuOpen)}
            >
              <Svg fill="currentColor">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </Svg>
            </button>
            {menuOpen && (
              <div className="sx-menu__pop" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  disabled={saveDisabled}
                  title={blockedTitle}
                  onClick={() => {
                    onMenuOpenChange(false);
                    onSaveDraft();
                  }}
                >
                  {saving ? 'Menyimpan…' : 'Simpan draft'}
                </button>
                <ValidationList errors={validationErrors} className="sx-menu__errors" />
                {mode === 'edit' && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={saving}
                    onClick={() => {
                      onMenuOpenChange(false);
                      onDuplicate();
                    }}
                  >
                    Duplikat
                  </button>
                )}
                {onSwitchToImport && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onMenuOpenChange(false);
                      onSwitchToImport();
                    }}
                  >
                    Impor paket ZIP
                  </button>
                )}
                {mode === 'create' && (
                  <div className="sx-menu__field">
                    <label htmlFor="template-code-input">Kode template</label>
                    <input
                      id="template-code-input"
                      value={themeCode}
                      onChange={(e) => onThemeCodeChange(e.target.value.toUpperCase())}
                      placeholder="Kosongkan untuk dibuat otomatis dari nama"
                      maxLength={60}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
