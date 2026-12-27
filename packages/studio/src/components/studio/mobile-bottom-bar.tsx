'use client';

import React from 'react';
import type { MobileSheetKind } from '../../utils/mobile-studio';
import type { StudioRailTab } from './studio-rail';

export type MobileNavItem = 'tambah' | 'bagian' | 'aset' | 'gaya' | 'data' | 'more';

const ICON_PROPS = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  'aria-hidden': true,
} as const;

const ITEMS: ReadonlyArray<{ id: MobileNavItem; label: string; icon: React.ReactNode }> = [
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
    id: 'more',
    label: 'Lainnya',
    icon: (
      <svg {...ICON_PROPS} fill="currentColor" stroke="none">
        <circle cx="5" cy="12" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="12" r="2" />
      </svg>
    ),
  },
];

interface MobileBottomBarProps {
  activeSheet: MobileSheetKind;
  activeRailTab: StudioRailTab;
  onSelect: (item: MobileNavItem) => void;
}

/** Fixed bottom navigation bar for Studio on viewports < 900px (Tahap 4c). */
export function MobileBottomBar({ activeSheet, activeRailTab, onSelect }: MobileBottomBarProps) {
  return (
    <nav className="sx-mnav" aria-label="Menu studio HP">
      {ITEMS.map((item) => {
        const isActive =
          item.id === 'more'
            ? activeSheet === 'more' || activeSheet === 'layers' || (activeSheet === 'rail' && (activeRailTab === 'persiapan' || activeRailTab === 'riwayat'))
            : activeSheet === 'rail' && activeRailTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`sx-mnav__btn${isActive ? ' on' : ''}`}
            aria-pressed={isActive}
            aria-label={item.id === 'more' ? 'Menu lainnya' : item.label}
            onClick={() => onSelect(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
