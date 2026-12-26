'use client';

import React, { useState } from 'react';
import { buildPublicGroupWhatsAppShareUrl } from '@/utils/whatsapp-share';
import type { PortalEvent } from './portal-api';

export function SharePanel({ event, origin }: { event: PortalEvent; origin: string }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const link = `${origin}/e/${event.slug}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <section className="ca-section" id="bagikan">
      <h2>Bagikan</h2>
      {event.isLive ? (
        <>
          <p>Link umum bisa dibuka siapa saja. Untuk link dengan nama tamu, buka menu Tamu.</p>
          <p className="pt-link">{link}</p>
          <div className="ca-card__actions">
            <button type="button" className="ca-btn ca-btn--primary" onClick={() => void copy()}>
              Salin link
            </button>
            <a
              className="ca-btn"
              href={buildPublicGroupWhatsAppShareUrl(null, event.title, link)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Bagikan lewat WhatsApp
            </a>
            {event.managePath ? (
              <a className="ca-btn" href={event.managePath}>
                Link per tamu
              </a>
            ) : null}
          </div>
          {copied ? (
            <p role="status" className={copied === 'yes' ? 'ca-success' : 'ca-error'}>
              {copied === 'yes' ? 'Link disalin.' : 'Belum tersalin. Tekan lama link di atas, lalu salin.'}
            </p>
          ) : null}
        </>
      ) : (
        <p>
          {event.readOnly
            ? 'Masa aktif sudah habis, jadi link tidak bisa dibuka tamu lagi.'
            : event.status === 'ARCHIVED'
              ? 'Undangan ini diarsipkan, jadi link tidak bisa dibuka tamu.'
              : event.isActivated
                ? 'Pembayaran sudah diterima. Link bisa dibagikan setelah admin menerbitkan undangan.'
                : 'Link bisa dibagikan setelah undangan aktif. Sebelum itu, hanya Anda yang bisa melihatnya.'}
        </p>
      )}
    </section>
  );
}
