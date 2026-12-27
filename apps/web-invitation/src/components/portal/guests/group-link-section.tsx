'use client';

import React, { useState } from 'react';
import {
  buildPublicCustomInvitationUrl,
  buildPublicGroupWhatsAppShareUrl,
  generatePublicBroadcastMessage,
  type PublicBroadcastTone,
} from '@/utils/whatsapp-share';
import type { PortalEvent } from '../portal-api';

const TONES: { key: PublicBroadcastTone; label: string }[] = [
  { key: 'formal', label: 'Formal' },
  { key: 'casual', label: 'Santai' },
  { key: 'islamic', label: 'Islami' },
];

export function GroupLinkSection({ event }: { event: PortalEvent }) {
  const [groupName, setGroupName] = useState('');
  const [tone, setTone] = useState<PublicBroadcastTone>('formal');
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const baseUrl = `${origin}/e/${event.slug}`;
  const targetUrl = buildPublicCustomInvitationUrl(baseUrl, groupName);
  const message = generatePublicBroadcastMessage(groupName || null, event.title, baseUrl, tone);
  const shareUrl = buildPublicGroupWhatsAppShareUrl(groupName || null, event.title, baseUrl, tone, message);

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <>
      <h1>Link grup WA</h1>
      <p className="prt-lead">Satu link untuk dibagikan di grup, dengan sapaan nama grupnya.</p>

      <div className="prt-gl">
        <div className="prt-gl__form">
          {!event.isLive ? (
            <p className="pt-notice" role="status">
              {event.readOnly
                ? 'Masa aktif undangan sudah habis, jadi link grup tidak bisa dibuka tamu lagi.'
                : 'Link grup baru bisa dibuka tamu setelah undangan aktif. Anda tetap bisa mencoba contoh pesannya di bawah.'}
            </p>
          ) : null}

          <label className="ca-field">
            <span>Nama grup</span>
            <input
              value={groupName}
              maxLength={60}
              placeholder="Contoh: Keluarga Besar SMA 3"
              onChange={(e) => {
                setGroupName(e.target.value);
                setCopied(null);
              }}
            />
          </label>

          <div className="prt-gl__tone">
            <span className="prt-gl__label">Gaya bahasa pesan</span>
            <div className="prt-seg" role="group" aria-label="Gaya bahasa pesan">
              {TONES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={tone === t.key}
                  onClick={() => {
                    setTone(t.key);
                    setCopied(null);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="prt-gl__preview">
          <div className="prt-ps">
            <small>Pesan yang dikirim</small>
            <p className="prt-ps__body">{message}</p>
            <span className="prt-ps__url">{targetUrl}</span>
          </div>

          <div className="prt-ha">
            {event.isLive ? (
              <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="prt-btn prt-btn--p">
                Bagikan ke WA
              </a>
            ) : null}
            <button type="button" className="prt-btn" onClick={() => void copyMessage()}>
              Salin pesan
            </button>
          </div>
          {copied ? (
            <p role="status" className={copied === 'yes' ? 'ca-success' : 'ca-error'}>
              {copied === 'yes' ? 'Pesan disalin.' : 'Belum tersalin. Pilih teks pesan di atas lalu salin.'}
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}
