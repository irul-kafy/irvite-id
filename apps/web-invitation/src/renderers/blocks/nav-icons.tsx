import React from 'react';
import type { NavIcon } from '../../preview/preview-types';

/** Stroke paths on a 24x24 grid. The studio's nav-icons.tsx must hold the same ones. */
export const NAV_ICON_PATHS: Record<NavIcon, readonly string[]> = {
  home: ['M3 11l9-7 9 7', 'M5 9.5V20h14V9.5', 'M10 20v-6h4v6'],
  heart: ['M12 20.5C7 17 3 13.5 3 9.3A4.8 4.8 0 0 1 7.8 4.5c1.7 0 3.3.9 4.2 2.4.9-1.5 2.5-2.4 4.2-2.4A4.8 4.8 0 0 1 21 9.3c0 4.2-4 7.7-9 11.2z'],
  calendar: ['M4 6h16v14H4z', 'M4 10.5h16', 'M8 3.5V8', 'M16 3.5V8'],
  pin: ['M12 21c-4.4-4.4-7-8.6-7-12a7 7 0 0 1 14 0c0 3.4-2.6 7.6-7 12z', 'M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  photo: ['M4 5h16v14H4z', 'M4 16l4.5-4.5 4 4L15 13l5 5', 'M15.5 10a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5z'],
  message: ['M4 5h16v11.5h-8L7.5 20v-3.5H4z'],
  gift: [
    'M4 11h16v9H4z',
    'M3 7.5h18V11H3z',
    'M12 7.5V20',
    'M12 7.5C10.5 3.5 6.5 3.5 7 6c.2 1.1 2 1.5 5 1.5z',
    'M12 7.5c1.5-4 5.5-4 5-1.5-.2 1.1-2 1.5-5 1.5z',
  ],
  music: [
    'M9 18V6l10-2v12',
    'M6.5 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    'M16.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  ],
  users: [
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    'M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6',
    'M16 4.3a3.5 3.5 0 0 1 0 6.4',
    'M18 14.4c2.1.8 3.5 2.8 3.5 5.6',
  ],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5.5', 'M12 7.5v.25'],
};

export function NavIconSvg({ icon }: { icon: NavIcon }) {
  return (
    <svg
      className="gt-nav__icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {NAV_ICON_PATHS[icon].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
