'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { invitationStatus } from '../client-area/my-invitations';
import '../client-area/client-area.css';
import { portalHome, portalMenu, type PortalMenuItem } from './portal-menu';
import { usePortal } from './portal-provider';
import { PreviewPane } from './preview-pane';
import './portal.css';

const ICONS: Record<PortalMenuItem['key'], React.ReactNode> = {
  dasbor: <path d="M3 11.5 12 4l9 7.5M5.5 9.7V20h13V9.7M10 20v-5.5h4V20" />,
  tampilan: <path d="M4 5h16v14H4zM4 15.5l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.2h.01" />,
  tamu: <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />,
  bantuan: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.8h.01" />,
};

/** Header, menu and preview around every page of one invitation. */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { event } = usePortal();
  const status = invitationStatus(event);

  return (
    <div className="ca pt">
      <header className="pt-bar">
        <Link href="/undangan-saya" className="pt-back" aria-label="Kembali ke Undangan Saya">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <div className="pt-bar__title">
          <strong>{event.title}</strong>
          <span className={`ca-pill ca-pill--${status.tone}`}>{status.label}</span>
        </div>
        <Link href={`${portalHome(event.id)}#bagikan`} className="ca-btn ca-btn--small">
          Bagikan
        </Link>
      </header>
      <nav className="pt-nav" aria-label="Menu undangan">
        {portalMenu(event).map(({ key, label, href, covers }) => {
          const active = pathname === href || covers.includes(pathname);
          const inside = (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {ICONS[key]}
              </svg>
              {label}
            </>
          );
          return key === 'tamu' ? (
            // A page outside this area, with its own data.
            <a key={key} href={href} className="pt-nav__item">
              {inside}
            </a>
          ) : (
            <Link key={key} href={href} className="pt-nav__item" aria-current={active ? 'page' : undefined}>
              {inside}
            </Link>
          );
        })}
      </nav>
      <main className="pt-main">{children}</main>
      <PreviewPane />
    </div>
  );
}
