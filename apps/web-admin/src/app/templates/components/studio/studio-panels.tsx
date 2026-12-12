'use client';

import React, { useState } from 'react';
import {
  createPresetConfig,
  updateCatalogMeta,
  updateSampleData,
  updateThemeColor,
  updateTypography,
  type PresetId,
  type TemplateConfigV1,
} from '../../utils/template-studio-model';
import { BLOCK_KIND_LABELS, type StudioBlock } from '../../utils/studio-blocks';
import type { StudioAction } from '../../utils/studio-reducer';
import { ColorControls } from '../color-controls';
import { TypographyControls } from '../typography-controls';
import { PresetSelector } from '../preset-selector';

type Dispatch = (action: StudioAction) => void;

/* ── Buffered text field: commits on blur (and Enter for single-line) ── */

interface BufferedFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  onCommit: (value: string) => void;
}

function BufferedField({ id, label, value, placeholder, multiline, maxLength, onCommit }: BufferedFieldProps) {
  const [draft, setDraft] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <div className="studio-field">
      <label className="studio-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className="studio-input"
          rows={2}
          value={draft}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
        />
      ) : (
        <input
          id={id}
          className="studio-input"
          value={draft}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      )}
    </div>
  );
}

/* ── Placeholder for panels built in later tasks ── */

export function PlaceholderPanel({ text }: { text: string }) {
  return <div className="sx-placeholder">{text}</div>;
}

/* ── Gaya: preset, colors, typography ── */

export function GayaPanel({ config, dispatch, disabled }: { config: TemplateConfigV1; dispatch: Dispatch; disabled?: boolean }) {
  const [preset, setPreset] = useState<PresetId | null>(null);
  return (
    <div className="studio-drawer-stack">
      <div className="studio-section-block">
        <div className="studio-section-block__head">
          <span>Preset warna &amp; huruf</span>
        </div>
        <PresetSelector
          selectedPreset={preset}
          disabled={disabled}
          onSelect={(id) => {
            setPreset(id);
            const p = createPresetConfig(id);
            // Only theme and typography: bagian and elemen stay as they are.
            dispatch({ type: 'updateConfig', recipe: (c) => ({ ...c, theme: { ...p.theme }, typography: { ...p.typography } }) });
          }}
        />
      </div>
      <ColorControls
        colors={config.theme}
        disabled={disabled}
        onChange={(key, value) => dispatch({ type: 'updateConfig', recipe: (c) => updateThemeColor(c, key, value) })}
      />
      <TypographyControls
        typography={config.typography}
        disabled={disabled}
        onChange={(key, value) => dispatch({ type: 'updateConfig', recipe: (c) => updateTypography(c, key, value) })}
      />
    </div>
  );
}

/* ── Data: sample data + catalog info ── */

interface DataPanelProps {
  config: TemplateConfigV1;
  dispatch: Dispatch;
  hasThumbnail: boolean;
  onThumbnailUpload: (file: File) => void;
  onUseBgAsThumbnail: () => void;
}

export function DataPanel({ config, dispatch, hasThumbnail, onThumbnailUpload, onUseBgAsThumbnail }: DataPanelProps) {
  const sample = config.sampleData ?? {};
  const catalogMeta = config.catalogMeta ?? { category: 'Editorial', tagline: '', language: 'id' as const };
  const setSample = (patch: Parameters<typeof updateSampleData>[1]) =>
    dispatch({ type: 'updateConfig', recipe: (c) => updateSampleData(c, patch) });
  const setCatalog = (patch: Parameters<typeof updateCatalogMeta>[1]) =>
    dispatch({ type: 'updateConfig', recipe: (c) => updateCatalogMeta(c, patch) });

  return (
    <div className="studio-drawer-stack">
      <div className="studio-section-block">
        <div className="studio-section-block__head">
          <span>Data contoh (pratinjau)</span>
        </div>
        <div className="studio-drawer-stack" style={{ gap: '0.55rem' }}>
          <BufferedField id="sx-p1" label="Mempelai Wanita" placeholder="Contoh: Sifa" value={sample.partnerOneName ?? ''} onCommit={(v) => setSample({ partnerOneName: v })} />
          <BufferedField id="sx-p2" label="Mempelai Pria" placeholder="Contoh: Satya" value={sample.partnerTwoName ?? ''} onCommit={(v) => setSample({ partnerTwoName: v })} />
          <BufferedField id="sx-date" label="Tanggal Acara Contoh" placeholder="Contoh: 25 Desember 2026" value={sample.eventDateLabel ?? ''} onCommit={(v) => setSample({ eventDateLabel: v })} />
          <BufferedField id="sx-intro" label="Kalimat Pembuka" multiline placeholder="Teks pembuka undangan..." value={sample.introText ?? ''} onCommit={(v) => setSample({ introText: v })} />
          <BufferedField id="sx-closing" label="Kalimat Penutup" multiline placeholder="Teks penutup / terima kasih..." value={sample.closingText ?? ''} onCommit={(v) => setSample({ closingText: v })} />
        </div>
      </div>

      <div className="studio-field">
        <label className="studio-label" htmlFor="tpl-category">
          Kategori Katalog
        </label>
        <select id="tpl-category" className="studio-select" value={catalogMeta.category || 'Editorial'} onChange={(e) => setCatalog({ category: e.target.value })}>
          <option value="Adat">Adat &amp; Tradisional</option>
          <option value="Fantasi">Fantasi &amp; Sinematik</option>
          <option value="Floral">Floral &amp; Garden</option>
          <option value="Minimalis">Minimalis Modern</option>
          <option value="Editorial">Editorial Mewah</option>
        </select>
      </div>

      <BufferedField
        id="tpl-tagline"
        label="Deskripsi Singkat (1 Baris)"
        maxLength={140}
        placeholder="Nuansa senja danau dengan ornamen emas"
        value={catalogMeta.tagline || ''}
        onCommit={(v) => setCatalog({ tagline: v })}
      />

      <div className="studio-field">
        <span className="studio-label">Bahasa Label Bawaan</span>
        <div className="irv-chip-row">
          {(['id', 'en'] as const).map((lang) => (
            <button key={lang} type="button" className={`irv-chip ${catalogMeta.language === lang ? 'irv-chip--active' : ''}`} onClick={() => setCatalog({ language: lang })}>
              {lang === 'id' ? 'Indonesia' : 'English'}
            </button>
          ))}
        </div>
      </div>

      <div className="studio-section-block">
        <div className="studio-section-block__head">
          <span>Thumbnail Katalog</span>
        </div>
        <div className="irv-inline-actions">
          <label className="studio-upload-btn" style={{ flex: 1 }}>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onThumbnailUpload(f);
                e.target.value = '';
              }}
            />
            <span>{hasThumbnail ? 'Ganti Thumbnail' : 'Upload Thumbnail'}</span>
          </label>
          <button type="button" className="irv-chip" onClick={onUseBgAsThumbnail} title="Pakai gambar latar sebagai thumbnail">
            Pakai Latar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Shared labels ── */

export function blockLabel(block: StudioBlock): string {
  return block.label?.trim() || BLOCK_KIND_LABELS[block.kind];
}
