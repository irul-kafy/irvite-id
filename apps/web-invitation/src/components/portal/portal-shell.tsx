'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { invitationStatus } from '../client-area/my-invitations';
import '../client-area/client-area.css';
import { portalHome, portalMenu, type PortalMenuItem } from './portal-menu';
import { usePortal } from './portal-context';
import { PreviewPane } from './preview-pane';
import './portal.css';

const ICONS: Record<PortalMenuItem['key'], React.ReactNode> = {
  dasbor: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  tampilan: <path d="M4 5h16v14H4zM4 15l4.5-4 4 4 2.5-2 5 4" />,
  isi: <path d="M5 5h14M5 10h14M5 15h9M5 20h6" />,
  tamu: (
    <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
  ),
  bantuan: (
    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.8h.01" />
  ),
};

function checklistProgress(event: ReturnType<typeof usePortal>['event']) {
  const values = [
    event.checklist.desain,
    event.checklist.mempelai,
    event.checklist.acara,
    event.checklist.tamu,
    event.checklist.aktivasi,
  ];
  return { done: values.filter(Boolean).length, total: values.length };
}

/** Header, rail, panel and live preview matching contoh-desain-portal.html. */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { event, drafts, setPreviewOpen, previewMode, setPreviewMode } = usePortal();
  const status = invitationStatus(event);
  const home = portalHome(event.id);
  const isSplit = pathname === `${home}/tampilan` || pathname === `${home}/data`;
  const isWide = pathname === `${home}/tamu`;
  const showPreviewControls = !isWide && Boolean(event.template);
  const isDirty = Object.keys(drafts).length > 0;
  const { done, total } = checklistProgress(event);
  const ringCircumference = 2 * Math.PI * 21;

  const scrollDashboardSection = (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== home) return;
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const displayTitle = (() => {
    const p1 = String(drafts.mempelai?.partnerOneName ?? '').trim();
    const p2 = String(drafts.mempelai?.partnerTwoName ?? '').trim();
    if (p1 && p2) return `${p1} & ${p2}`;
    return event.title;
  })();

  const confirmLeave = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isDirty && !window.confirm('Ada perubahan yang belum disimpan. Yakin keluar dari undangan ini?')) {
      e.preventDefault();
    }
  };

  return (
    <div className="ca prt-root">
      <div className={`prt${isWide ? ' prt--wide' : ''}`}>
      <header className="prt-tb">
        <Link
          href="/undangan-saya"
          className="prt-icon"
          aria-label="Kembali ke Undangan Saya"
          onClick={confirmLeave}
        >
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <div className="prt-nm">
          <b className="prt-serif">{displayTitle}</b>
          <span
            className={`prt-st${
              status.tone === 'live' ? ' prt-st--ok' : status.tone === 'off' ? ' prt-st--mt' : ''
            }`}
          >
            {status.label}
          </span>
        </div>
        {showPreviewControls ? (
          <div className="prt-tb-preview">
            <div role="group" aria-label="Mode tampilan" className="prt-mode prt-mode--tb">
              <button
                type="button"
                aria-pressed={previewMode === 'hp'}
                aria-label="HP"
                onClick={() => setPreviewMode('hp')}
              >
                <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 3h10v18H7zM11 18h2" />
                </svg>
              </button>
              <button
                type="button"
                aria-pressed={previewMode === 'laptop'}
                aria-label="Laptop"
                onClick={() => setPreviewMode('laptop')}
              >
                <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 5h14v10H5zM2 19h20" />
                </svg>
              </button>
            </div>
            <button
              type="button"
              className="prt-btn prt-btn--tb"
              onClick={() => setPreviewOpen(true)}
            >
              Layar penuh
            </button>
          </div>
        ) : null}
        <Link
          href={`${home}#bagikan`}
          className="prt-btn prt-btn--p prt-btn--tb"
          onClick={scrollDashboardSection('bagikan')}
        >
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12l16-7-6 15-3-6z" />
          </svg>
          Bagikan
        </Link>
      </header>

      <nav className="prt-rail" aria-label="Menu undangan">
        {portalMenu(event).map(({ key, label, href, covers }) => {
          const active = pathname === href || covers.includes(pathname);
          const inside = (
            <>
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                {ICONS[key]}
              </svg>
              <span>{label}</span>
            </>
          );
          return (
            <Link
              key={key}
              href={href}
              className={`prt-rail__item${active ? ' prt-rail__item--on' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              {inside}
            </Link>
          );
        })}

        <div className="prt-rf">
          {!event.readOnly && done < total ? (
            <Link
              href={`${home}#persiapan`}
              className="prt-cin"
              aria-label={`Persiapan undangan, ${done} dari ${total} langkah selesai`}
              onClick={scrollDashboardSection('persiapan')}
            >
              <span>
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <circle cx="24" cy="24" r="21" />
                  <circle
                    className="prt-cin__t"
                    cx="24"
                    cy="24"
                    r="21"
                    strokeDasharray={`${(ringCircumference * done) / total} ${ringCircumference}`}
                  />
                </svg>
                <b>
                  {done}/{total}
                </b>
              </span>
              Persiapan
            </Link>
          ) : null}
          {!event.isActivated && !event.readOnly ? (
            <Link href={`${home}/aktifkan`} className="prt-btn prt-akt">
              Aktifkan
            </Link>
          ) : null}
        </div>
      </nav>

      <div className={`prt-isi${isSplit ? ' prt-isi--dlm' : ''}${isWide ? ' prt-isi--luas' : ''}`}>
        {isSplit ? children : <main className="prt-panel">{children}</main>}
      </div>
      {isWide ? null : <PreviewPane />}

      {isSplit && event.template ? (
        <button
          type="button"
          className="prt-btn prt-btn--p prt-fab"
          onClick={() => setPreviewOpen(true)}
        >
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
          </svg>
          Pratinjau
        </button>
      ) : null}
      </div>
    </div>
  );
}
