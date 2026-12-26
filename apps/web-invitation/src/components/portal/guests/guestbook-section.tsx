'use client';

import React from 'react';
import { getGeneralContactUrl } from '@/utils/contact';
import type { PortalEvent } from '../portal-api';
import { resolveGuestbookMode } from './guests-model';

/**
 * Buku tamu for Tahap 1: NO scanner UI.
 * Packages with staff display "Ditangani petugas IRVITE"; others show "Belum aktif" + contact admin.
 */
export function GuestbookSection({
  event,
  onOpenAttendance,
}: {
  event: PortalEvent;
  onOpenAttendance: () => void;
}) {
  const mode = resolveGuestbookMode(event);
  const contactUrl = getGeneralContactUrl(
    `Halo IRVITE, saya ingin menanyakan aktivasi buku tamu untuk undangan ${event.title}.`,
  );

  return (
    <>
      <h1>Buku tamu</h1>
      <p className="prt-lead">QR tamu dipindai di pintu masuk.</p>

      {mode === 'staff' ? (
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
