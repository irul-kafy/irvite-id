'use client';

import React from 'react';

export type StudioRailTab = 'persiapan' | 'bagian' | 'tambah' | 'aset' | 'gaya' | 'data' | 'riwayat';

export const DEFAULT_RAIL_TAB: StudioRailTab = 'tambah';

const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  'aria-hidden': true,
} as const;

const TABS: ReadonlyArray<{ id: StudioRailTab; label: string; icon: React.ReactNode; bottom?: boolean }> = [
  {
    id: 'persiapan',
    label: 'Persiapan',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M9 11l3 3 8-8" />
        <path d="M20 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
      </svg>
    ),
  },
  {
    id: 'bagian',
    label: 'Bagian',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="3" width="18" height="6" rx="1.5" />
        <rect x="3" y="11" width="18" height="10" rx="1.5" />
      </svg>
    ),
  },
  {
    id: 'tambah',
    label: 'Tambah',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="3" width="18" height="18" rx="4" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    ),
  },
  {
    id: 'aset',
    label: 'Aset',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <circle cx="9" cy="9" r="2" />
        <path d="M21 15l-5-5L5 21" />
      </svg>
    ),
  },
  {
    id: 'gaya',
    label: 'Gaya',
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="8" cy="10" r="1.2" fill="currentColor" />
        <circle cx="12" cy="7.5" r="1.2" fill="currentColor" />
        <circle cx="16" cy="10" r="1.2" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'data',
    label: 'Data',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M4 6h16M4 12h10M4 18h7" />
      </svg>
    ),
  },
  {
    id: 'riwayat',
    label: 'Riwayat',
    bottom: true,
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    ),
  },
];

export const RAIL_PANEL_HEADINGS: Record<StudioRailTab, { title: string; hint: string }> = {
  persiapan: { title: 'Persiapan', hint: 'Cek kesiapan template sebelum ditayangkan' },
  bagian: { title: 'Bagian', hint: 'Susun bagian undangan dari atas ke bawah' },
  tambah: { title: 'Tambah elemen', hint: 'Seret ke HP, atau klik untuk menaruh di tengah' },
  aset: { title: 'Aset', hint: 'Foto, ornamen, video dan musik template ini' },
  gaya: { title: 'Gaya', hint: 'Warna, huruf dan preset tampilan' },
  data: { title: 'Data', hint: 'Data contoh untuk pratinjau dan info katalog' },
  riwayat: { title: 'Riwayat', hint: 'Kembali ke perubahan sebelumnya' },
};

/** The same panels when the design of one event is open. */
const EVENT_PANEL_HINTS: Partial<Record<StudioRailTab, string>> = {
  persiapan: 'Cek kesiapan desain sebelum ditayangkan',
  aset: 'Foto, ornamen, video dan musik desain ini',
  data: 'Nama, tanggal dan isi undangan acara ini',
};

interface StudioRailProps {
  active: StudioRailTab;
  onChange: (tab: StudioRailTab) => void;
  /** Small badge on Persiapan, e.g. "6/8". */
  persiapanBadge?: string;
}

export function StudioRail({ active, onChange, persiapanBadge }: StudioRailProps) {
  return (
    <nav className="sx-rail" aria-label="Menu studio">
      {TABS.map((tab) => (
        <React.Fragment key={tab.id}>
          {tab.bottom && <div className="sx-rail__grow" />}
          <button
            type="button"
            className={`sx-rail__btn ${active === tab.id ? 'on' : ''}`}
            aria-pressed={active === tab.id}
            onClick={() => onChange(tab.id)}
          >
            {tab.icon}
            {tab.label}
            {tab.id === 'persiapan' && persiapanBadge && <span className="sx-rail__badge">{persiapanBadge}</span>}
          </button>
        </React.Fragment>
      ))}
    </nav>
  );
}

interface StudioPanelProps {
  tab: StudioRailTab;
  forEvent?: boolean;
  /** Replaces the Data panel. Always mounted, so what is typed there survives a look at another panel. */
  dataPanel?: React.ReactNode;
  children?: React.ReactNode;
}

export function StudioPanel({ tab, forEvent = false, dataPanel, children }: StudioPanelProps) {
  const heading = RAIL_PANEL_HEADINGS[tab];
  return (
    <aside className="sx-panel" aria-label={heading.title}>
      <div className="sx-panel__h">
        <h3>{heading.title}</h3>
        <p>{(forEvent && EVENT_PANEL_HINTS[tab]) || heading.hint}</p>
      </div>
      <div className="sx-panel__b">
        {dataPanel && <div hidden={tab !== 'data'}>{dataPanel}</div>}
        {children}
      </div>
    </aside>
  );
}
