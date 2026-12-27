import React from 'react';
import type { NavIcon } from '../../utils/template-studio-model';

/**
 * Source-of-truth 24x24 stroke icon paths for Fase D3 `navMenu` items.
 * Task 4 copies these exact paths to `apps/web-invitation/src/renderers/blocks/nav-icons.tsx`.
 */
export const NAV_ICON_PATHS: Record<NavIcon, readonly string[]> = {
  home: [
    'M3 10.5L12 3l9 7.5',
    'M5 9.5V20a1 1 0 001 1h12a1 1 0 001-1V9.5',
    'M9 21v-6h6v6',
  ],
  heart: [
    'M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z',
  ],
  calendar: [
    'M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z',
    'M16 3v4M8 3v4M3 10h18',
  ],
  pin: [
    'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z',
    'M12 13a3 3 0 100-6 3 3 0 000 6z',
  ],
  photo: [
    'M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z',
    'M8.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
    'M21 15l-5-5L5 21',
  ],
  message: [
    'M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z',
  ],
  gift: [
    'M20 12v8a2 2 0 01-2 2H6a2 2 0 01-2-2v-8',
    'M2 7h20v5H2z',
    'M12 22V7',
    'M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7z',
    'M12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z',
  ],
  music: [
    'M9 18V5l12-2v13',
    'M6 21a3 3 0 100-6 3 3 0 000 6z',
    'M18 19a3 3 0 100-6 3 3 0 000 6z',
  ],
  users: [
    'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2',
    'M9 11a4 4 0 100-8 4 4 0 000 8z',
    'M22 21v-2a4 4 0 00-3-3.87',
    'M16 3.13a4 4 0 010 7.75',
  ],
  info: [
    'M12 22a10 10 0 100-20 10 10 0 000 20z',
    'M12 16v-4',
    'M12 8h.01',
  ],
};

export const NAV_ICON_LABELS: Record<NavIcon, string> = {
  home: 'Beranda',
  heart: 'Hati',
  calendar: 'Kalender',
  pin: 'Lokasi',
  photo: 'Foto',
  message: 'Pesan',
  gift: 'Hadiah',
  music: 'Musik',
  users: 'Tamu',
  info: 'Info',
};

export function NavIconSvg({ icon, size = 18 }: { icon: NavIcon; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {NAV_ICON_PATHS[icon].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
