'use client';

import React from 'react';
import type { EditorSnapshot } from '../utils/template-studio-model';

interface StudioPersiapanPanelProps {
  snapshot: EditorSnapshot;
  hasBackground: boolean;
  hasMusic: boolean;
  ornamentCount: number;
  onJumpToTab: (tab: 'data' | 'media' | 'tambah' | 'gaya') => void;
  onSave: () => void;
  saving: boolean;
}

export function StudioPersiapanPanel({
  snapshot,
  hasBackground,
  hasMusic,
  ornamentCount,
  onJumpToTab,
  onSave,
  saving,
}: StudioPersiapanPanelProps) {
  const sample = snapshot.config.sampleData ?? {};
  const enabledSections = snapshot.config.sections.filter((s) => s.enabled);

  const checks = [
    {
      id: 'identity',
      title: 'Nama & kategori template',
      done: Boolean(snapshot.name.trim()),
      subtitle: snapshot.name.trim() || 'Belum diberi nama',
      tab: 'data' as const,
    },
    {
      id: 'sample-couple',
      title: 'Contoh nama mempelai',
      done: Boolean(sample.partnerOneName?.trim() && sample.partnerTwoName?.trim()),
      subtitle:
        sample.partnerOneName && sample.partnerTwoName
          ? `${sample.partnerOneName} & ${sample.partnerTwoName}`
          : 'Memakai judul template default',
      tab: 'data' as const,
    },
    {
      id: 'bg',
      title: 'Latar belakang sampul',
      done: hasBackground || Boolean(snapshot.config.theme.backgroundColor),
      subtitle: hasBackground ? 'Media latar terpasang' : `Warna solid ${snapshot.config.theme.backgroundColor}`,
      tab: 'media' as const,
    },
    {
      id: 'ornament',
      title: 'Ornamen & layer bergerak',
      done: ornamentCount > 0 || (snapshot.config.animatedLayers?.length ?? 0) > 0,
      subtitle: `${ornamentCount} ornamen, ${snapshot.config.animatedLayers?.length ?? 0} layer`,
      tab: 'media' as const,
    },
    {
      id: 'music',
      title: 'Musik latar undangan',
      done: hasMusic,
      subtitle: hasMusic ? 'Audio latar siap diputar' : 'Opsional — belum ada musik',
      tab: 'media' as const,
    },
    {
      id: 'sections',
      title: 'Seksi undangan aktif',
      done: enabledSections.length >= 3,
      subtitle: `${enabledSections.length} seksi aktif`,
      tab: 'tambah' as const,
    },
    {
      id: 'style',
      title: 'Warna & tipografi tema',
      done: Boolean(snapshot.config.typography.headingFont && snapshot.config.theme.primaryColor),
      subtitle: `${snapshot.config.typography.headingFont} • ${snapshot.config.theme.primaryColor}`,
      tab: 'gaya' as const,
    },
  ];

  const doneCount = checks.filter((c) => c.done).length;

  return (
    <div className="studio-drawer-stack">
      <div className="irv-progress-card">
        <div className="irv-progress-card__head">
          <span className="irv-progress-card__label">Kesiapan Template</span>
          <span className="irv-progress-card__count">
            {doneCount}/{checks.length}
          </span>
        </div>
        <div className="irv-progress-segments" aria-hidden="true">
          {checks.map((item) => (
            <span
              key={item.id}
              className={`irv-progress-seg ${item.done ? 'irv-progress-seg--done' : ''}`}
            />
          ))}
        </div>
      </div>

      <div className="irv-checklist">
        {checks.map((item) => (
          <div key={item.id} className="irv-checklist-item">
            <span
              className={`irv-checklist-badge ${item.done ? 'irv-checklist-badge--done' : ''}`}
              aria-hidden="true"
            >
              {item.done ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                </svg>
              )}
            </span>
            <div className="irv-checklist-body">
              <strong>{item.title}</strong>
              <span>{item.subtitle}</span>
            </div>
            <button
              type="button"
              className="irv-checklist-edit"
              onClick={() => onJumpToTab(item.tab)}
            >
              Ubah
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="irv-btn-primary irv-btn-full"
        onClick={onSave}
        disabled={saving}
      >
        {saving ? 'Menyimpan...' : 'Simpan Template Sekarang'}
      </button>
    </div>
  );
}
