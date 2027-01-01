'use client';

import React from 'react';
import type { EditorSnapshot } from '../utils/template-studio-model';
import { eventDetailsWarnings, interactionWarnings, openButtonCheck, ornamentCheck, popupWarnings } from '../utils/persiapan-checks';
import { musicWarnings, navWarnings } from '../utils/nav-music';
import { sceneWarnings } from '../utils/scene';

interface StudioPersiapanPanelProps {
  snapshot: EditorSnapshot;
  hasBackground: boolean;
  hasMusic: boolean;
  ornamentCount: number;
  onJumpToTab: (tab: 'data' | 'media' | 'tambah' | 'gaya') => void;
  onSave: () => void;
  saving: boolean;
  /** The design of one event: without the checks only the catalog needs. */
  forEvent?: boolean;
}

export function StudioPersiapanPanel({
  snapshot,
  hasBackground,
  hasMusic,
  ornamentCount,
  onJumpToTab,
  onSave,
  saving,
  forEvent = false,
}: StudioPersiapanPanelProps) {
  const sample = snapshot.config.sampleData ?? {};
  const enabledSections = snapshot.config.sections.filter((s) => s.enabled);

  const catalogChecks = [
    {
      id: 'identity',
      title: 'Nama & Kategori Template',
      done: Boolean(snapshot.name.trim()),
      subtitle: snapshot.name.trim() || 'Belum diberi nama',
      tab: 'data' as const,
    },
    {
      id: 'sample-couple',
      title: 'Contoh Mempelai',
      done: Boolean(sample.partnerOneName?.trim() && sample.partnerTwoName?.trim()),
      subtitle:
        sample.partnerOneName && sample.partnerTwoName
          ? `${sample.partnerOneName} & ${sample.partnerTwoName}`
          : 'Memakai judul bawaan template',
      tab: 'data' as const,
    },
  ];
  const foundationChecks = [
    ...(forEvent ? [] : catalogChecks),
    {
      id: 'sections',
      title: 'Susunan Seksi Undangan',
      done: enabledSections.length >= 3,
      subtitle: `${enabledSections.length} seksi aktif`,
      tab: 'tambah' as const,
    },
  ];

  const openButton = openButtonCheck(snapshot.config);
  const ornaments = ornamentCheck(snapshot.config, ornamentCount);

  const visualChecks = [
    {
      id: 'style',
      title: 'Palet Warna & Tipografi',
      done: Boolean(snapshot.config.typography.headingFont && snapshot.config.theme.primaryColor),
      subtitle: `${snapshot.config.typography.headingFont} • ${snapshot.config.theme.primaryColor}`,
      tab: 'gaya' as const,
    },
    {
      id: 'bg',
      title: 'Latar Belakang Sampul',
      done: hasBackground || Boolean(snapshot.config.theme.backgroundColor),
      subtitle: hasBackground ? 'Media latar terpasang' : `Warna ${snapshot.config.theme.backgroundColor}`,
      tab: 'media' as const,
    },
    {
      id: 'ornament',
      title: 'Ornamen & Dekorasi',
      done: ornaments.done,
      subtitle: ornaments.subtitle,
      tab: 'media' as const,
    },
    {
      id: 'open-button',
      title: 'Tombol Buka Undangan',
      done: openButton.done,
      subtitle: openButton.subtitle,
      tab: 'tambah' as const,
    },
    {
      id: 'music',
      title: 'Musik Latar (Opsional)',
      done: hasMusic,
      subtitle: hasMusic ? 'Audio latar siap diputar' : 'Belum ada file MP3',
      tab: 'media' as const,
    },
  ];

  // Each group says where to fix it.
  const withHelp = (texts: string[], help: string) => texts.map((text) => ({ text, help }));
  const warnings = [
    ...withHelp(eventDetailsWarnings(snapshot.config), 'Tambah atau tampilkan widget Detail Acara di salah satu bagian.'),
    ...withHelp(interactionWarnings(snapshot.config), 'Periksa aksi klik pada elemen di kanvas.'),
    ...withHelp(popupWarnings(snapshot.config), 'Periksa aksi klik pada elemen di kanvas.'),
    ...withHelp(musicWarnings(snapshot.config, hasMusic), 'Unggah lagu di panel Aset, atau hapus tombol dan aksi musiknya.'),
    ...withHelp(navWarnings(snapshot.config), 'Klik menu di kanvas, lalu perbaiki itemnya di tab Isi.'),
    ...withHelp(sceneWarnings(snapshot.config), 'Pilih bagian panggungnya, lalu atur elemennya di tab Gerak.'),
  ];

  const allChecks = [...foundationChecks, ...visualChecks];
  const doneCount = allChecks.filter((c) => c.done).length;
  const pct = Math.round((doneCount / allChecks.length) * 100);
  const ringRadius = 20;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - pct / 100);

  const renderGroup = (
    heading: string,
    items: Array<{
      id: string;
      title: string;
      done: boolean;
      subtitle: string;
      tab: 'data' | 'media' | 'tambah' | 'gaya';
    }>,
  ) => (
    <div className="irv-prep-group">
      <div className="irv-prep-group__label">{heading}</div>
      <div className="irv-prep-list">
        {items.map((item) => (
          <div
            key={item.id}
            className={`irv-prep-row ${item.done ? 'irv-prep-row--done' : ''}`}
          >
            <div className="irv-prep-row__status" aria-hidden="true">
              {item.done ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <span className="irv-prep-row__dot" />
              )}
            </div>
            <div className="irv-prep-row__content">
              <strong>{item.title}</strong>
              <span>{item.subtitle}</span>
            </div>
            <button
              type="button"
              className="irv-prep-row__btn"
              onClick={() => onJumpToTab(item.tab)}
            >
              Atur
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="studio-drawer-stack irv-prep-stack">
      <div className="irv-prep-hero">
        <div className="irv-prep-hero__ring" aria-hidden="true">
          <svg width="52" height="52" viewBox="0 0 52 52">
            <circle
              cx="26"
              cy="26"
              r={ringRadius}
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="4.5"
            />
            <circle
              cx="26"
              cy="26"
              r={ringRadius}
              fill="none"
              stroke="#C5A365"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 26 26)"
            />
          </svg>
          <span className="irv-prep-hero__pct">{pct}%</span>
        </div>
        <div className="irv-prep-hero__copy">
          <span className="irv-prep-hero__eyebrow">Ringkasan Studio</span>
          <strong>{doneCount} dari {allChecks.length} elemen siap</strong>
          <p>
            {forEvent
              ? 'Lengkapi detail utama sebelum menayangkan desain.'
              : 'Lengkapi detail utama sebelum menerbitkan template ke katalog.'}
          </p>
        </div>
      </div>

      {renderGroup('Fondasi Utama', foundationChecks)}
      {renderGroup('Visual & Nuansa', visualChecks)}

      {warnings.length > 0 && (
        <div className="irv-prep-group">
          <div className="irv-prep-group__label">Perlu Dicek (tidak menghalangi penerbitan)</div>
          <div className="irv-prep-list" role="status">
            {warnings.map(({ text, help }) => (
              <div key={text} className="irv-prep-row">
                <div className="irv-prep-row__status" aria-hidden="true">
                  <span className="irv-prep-row__dot" />
                </div>
                <div className="irv-prep-row__content">
                  <strong>{text}</strong>
                  <span>{help}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        className="irv-btn-primary irv-btn-full irv-prep-save-btn"
        onClick={onSave}
        disabled={saving}
      >
        {forEvent
          ? saving
            ? 'Menyimpan…'
            : 'Simpan draf'
          : saving
            ? 'Menyimpan Template...'
            : 'Simpan Perubahan Template'}
      </button>
    </div>
  );
}
