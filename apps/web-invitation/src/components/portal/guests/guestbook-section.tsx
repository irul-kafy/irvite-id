'use client';

import React, { useState } from 'react';
import { getGeneralContactUrl } from '@/utils/contact';
import type { PortalEvent } from '../portal-api';
import { FamilyScannerView } from './family-scanner-view';
import { resolveGuestbookMode } from './guests-model';

/**
 * Buku tamu:
 * - family: admin opened the family scanner -> button "Buka Scanner QR" opens FamilyScannerView.
 * - staff: packages with staff -> "Ditangani petugas IRVITE".
 * - inactive: locked until opened by admin.
 */
export function GuestbookSection({
  event,
  onOpenAttendance,
  onSignedOut = () => {},
  onChanged,
}: {
  event: PortalEvent;
  onOpenAttendance: () => void;
  onSignedOut?: () => void;
  onChanged?: () => Promise<void> | void;
}) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const mode = resolveGuestbookMode(event);
  const contactUrl = getGeneralContactUrl(
    `Halo IRVITE, saya ingin menanyakan aktivasi buku tamu untuk undangan ${event.title}.`,
  );

  if (mode === 'family' && scannerOpen) {
    return (
      <FamilyScannerView
        event={event}
        onClose={() => setScannerOpen(false)}
        onOpenAttendance={() => {
          setScannerOpen(false);
          onOpenAttendance();
        }}
        onSignedOut={onSignedOut}
        onChanged={onChanged}
      />
    );
  }

  return (
    <>
      <h1>Buku tamu</h1>
      <p className="prt-lead">QR tamu dipindai di pintu masuk.</p>

      {mode === 'family' ? (
        <section className="prt-bk2 prt-bk2--on">
          <div>
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5M20 14v2.5M14 20h2.5M20 20h-.01" />
            </svg>
          </div>
          <h2>Scanner keluarga aktif</h2>
          <p>
            Admin IRVITE sudah membuka scanner QR khusus acara ini. Gunakan HP keluarga untuk
            memindai QR tamu atau mencatat tamu dadakan.
          </p>
          <div className="prt-ha" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="prt-btn prt-btn--p"
              onClick={() => setScannerOpen(true)}
            >
              Buka Scanner QR
            </button>
            <button type="button" className="prt-btn" onClick={onOpenAttendance}>
              Lihat kehadiran
            </button>
          </div>
        </section>
      ) : mode === 'staff' ? (
        <section className="prt-bk2 prt-bk2--on">
          <div>
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
            </svg>
          </div>
          <h2>Ditangani petugas IRVITE</h2>
          <p>
            Paket Anda sudah termasuk petugas penerima tamu, jadi keluarga tidak perlu memindai QR sendiri.
          </p>
          <button type="button" className="prt-btn" onClick={onOpenAttendance}>
            Lihat kehadiran
          </button>
        </section>
      ) : (
        <section className="prt-bk2">
          <div>
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
            </svg>
          </div>
          <h2>Belum aktif</h2>
          <p>
            Untuk paket tanpa petugas, buku tamu QR dibuka oleh admin IRVITE. Hubungi admin kalau Anda membutuhkannya.
          </p>
          {contactUrl ? (
            <a href={contactUrl} target="_blank" rel="noopener noreferrer" className="prt-btn prt-btn--p">
              Hubungi admin
            </a>
          ) : null}
        </section>
      )}
    </>
  );
}
