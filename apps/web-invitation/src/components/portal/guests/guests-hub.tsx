'use client';

import React from 'react';
import type { PortalEvent } from '../portal-api';
import {
  groupGuestsByTable,
  resolveAttendancePhase,
  resolveGuestbookMode,
  summarizeGroupMembers,
  type GuestSection,
  type PortalGuestItem,
  type PortalWishItem,
} from './guests-model';

const Chevron = () => (
  <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 5l7 7-7 7" />
  </svg>
);

const LockIcon = () => (
  <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
  </svg>
);

/**
 * 7-card hub matching contoh-desain-portal.html (4-tamu.png).
 * Tahap 5.2 enabled Meja & menu; Tahap 5.3 adds Hadiah (catatan pribadi).
 */
export function GuestsHub({
  event,
  guests,
  wishes,
  mealOptions = [],
  giftNotesCount = 0,
  onOpen,
}: {
  event: PortalEvent;
  guests: PortalGuestItem[];
  wishes: PortalWishItem[];
  mealOptions?: string[];
  giftNotesCount?: number;
  onOpen: (section: GuestSection) => void;
}) {
  const yesCount = guests.reduce((sum, g) => {
    if (g.kind === 'GROUP') {
      return sum + summarizeGroupMembers(g.groupMembers ?? []).yesCount;
    }
    return sum + (g.invitation?.status === 'RSVP_YES' ? 1 : 0);
  }, 0);
  const attendedCount = guests.filter((g) => g.hasAttended).length;
  const tablesCount = groupGuestsByTable(guests).length;
  const visibleWishes = wishes.filter((w) => !w.hiddenAt);
  const phase = resolveAttendancePhase(event.eventDate);
  const bookMode = resolveGuestbookMode(event);

  const attendanceCard =
    phase === 'today'
      ? { desc: 'Lihat tamu yang datang sekarang', badge: `${attendedCount} hadir`, live: true }
      : phase === 'after'
        ? { desc: 'Rekap tamu yang datang', badge: `${attendedCount} datang`, live: false }
        : { desc: 'Lihat siapa saja yang akan hadir', badge: `${yesCount} hadir`, live: false };

  return (
    <>
      <div className="prt-hub-head">
        <div>
          <h1>Kelola tamu</h1>
          <p className="prt-lead">
            {guests.length} undangan, {yesCount} akan hadir
          </p>
        </div>
        {event.managePath ? (
          <a href={event.managePath} className="prt-btn prt-hub-tools">
            Alat lainnya
          </a>
        ) : null}
      </div>

      <div className="prt-hub">
        <button
          type="button"
          className="prt-h prt-h--daftar"
          onClick={() => onOpen('daftar')}
        >
          <span className="prt-ht">
            <small>Daftar tamu</small>
            <b>Tambah tamu dan kirim undangan bernama</b>
            <em>
              {guests.length} tamu
              <Chevron />
            </em>
          </span>
          <div className="prt-v prt-v1" aria-hidden="true">
            <i>
              <b />
            </i>
            <i>
              <b />
            </i>
            <i>
              <b />
            </i>
            <span>
              <svg className="prt-i" viewBox="0 0 24 24">
                <path d="M4 12l16-7-6 15-3-6z" />
              </svg>
            </span>
          </div>
        </button>

        <button
          type="button"
          className="prt-h"
          onClick={() => onOpen('hadir')}
        >
          <span className="prt-ht">
            <small>Kehadiran</small>
            <b>{attendanceCard.desc}</b>
            <em>
              {attendanceCard.badge}
              <Chevron />
            </em>
          </span>
          {phase === 'before' ? (
            <div className="prt-v prt-v2" aria-hidden="true">
              <b>Hadir di acara?</b>
              <i className="prt-y">Hadir</i>
              <i>Tidak hadir</i>
            </div>
          ) : (
            <div className="prt-v prt-v7" aria-hidden="true">
              <small className={attendanceCard.live ? 'prt-lv' : ''}>
                {attendanceCard.live ? 'Langsung' : 'Rekap'}
              </small>
              <b className="prt-serif">{attendedCount}</b>
              <span>undangan datang</span>
            </div>
          )}
        </button>

        <button
          type="button"
          className={`prt-h prt-h--buku${bookMode === 'inactive' ? ' prt-h--kc' : ''}`}
          onClick={() => onOpen('buku')}
        >
          <span className="prt-ht">
            <small>Buku tamu</small>
            <b>Tamu tunjukkan QR, langsung tercatat</b>
            <em>
              {bookMode === 'staff' ? (
                'Ditangani petugas'
              ) : bookMode === 'family' ? (
                'Scanner keluarga aktif'
              ) : (
                <>
                  <LockIcon />
                  Belum aktif
                </>
              )}
              <Chevron />
            </em>
          </span>
          <div className="prt-v prt-v3" aria-hidden="true">
            <svg viewBox="0 0 21 21">
              <path
                d="M0 0h7v7H0zM2 2v3h3V2zM14 0h7v7h-7zM16 2v3h3V2zM0 14h7v7H0zM2 16v3h3v-3zM9 1h2v3H9zM9 6h3v2H9zM1 9h4v2H1zM7 9h2v3H7zM11 10h3v2h-3zM16 9h4v2h-4zM9 14h2v2H9zM13 14h2v3h-2zM17 13h2v2h-2zM9 18h3v3H9zM15 18h2v3h-2zM19 17h2v4h-2z"
                fillRule="evenodd"
              />
            </svg>
          </div>
        </button>

        <button
          type="button"
          className="prt-h prt-h--meja"
          onClick={() => onOpen('meja')}
        >
          <span className="prt-ht">
            <small>Meja &amp; menu · opsional</small>
            <b>Atur meja dan pilihan menu tamu</b>
            <em>
              {mealOptions.length > 0
                ? `${tablesCount} meja · ${mealOptions.length} menu`
                : `${tablesCount} meja`}
              <Chevron />
            </em>
          </span>
          <div className="prt-v prt-v8" aria-hidden="true">
            <svg viewBox="0 0 120 104">
              <circle cx="60" cy="52" r="27" />
              <g>
                <circle cx="60" cy="11" r="8" />
                <circle cx="96" cy="31" r="8" />
                <circle cx="96" cy="73" r="8" />
                <circle cx="60" cy="93" r="8" />
              </g>
              <g className="prt-k-seat">
                <circle cx="24" cy="73" r="8" />
                <circle cx="24" cy="31" r="8" />
              </g>
            </svg>
            <b>{tablesCount > 0 ? `${tablesCount} meja` : 'Meja'}</b>
          </div>
        </button>

        <button
          type="button"
          className="prt-h"
          onClick={() => onOpen('ucapan')}
        >
          <span className="prt-ht">
            <small>Ucapan</small>
            <b>Baca doa dan ucapan dari tamu</b>
            <em>
              {visibleWishes.length} ucapan
              <Chevron />
            </em>
          </span>
          <div className="prt-v prt-v4 prt-serif" aria-hidden="true">
            {visibleWishes[0]?.message
              ? `“${visibleWishes[0].message.slice(0, 56)}${visibleWishes[0].message.length > 56 ? '…' : ''}”`
              : '“Semoga selalu rukun dan saling menjaga.”'}
          </div>
        </button>

        <button
          type="button"
          className="prt-h prt-h--hadiah"
          onClick={() => onOpen('hadiah')}
        >
          <span className="prt-ht">
            <small>Hadiah</small>
            <b>Catat kiriman hadiah dari tamu</b>
            <em>
              {giftNotesCount} catatan
              <Chevron />
            </em>
          </span>
          <div className="prt-v prt-v5" aria-hidden="true">
            <small>Catatan pribadi</small>
            <b>Transfer, tunai, atau kado</b>
            <i>{giftNotesCount > 0 ? `${giftNotesCount} dicatat` : 'Dicatat'}</i>
          </div>
        </button>

        <button
          type="button"
          className="prt-h prt-h--link"
          onClick={() => onOpen('link')}
        >
          <span className="prt-ht">
            <small>Link grup WA</small>
            <b>Satu link dengan sapaan nama grup</b>
            <em>
              Buat link
              <Chevron />
            </em>
          </span>
          <div className="prt-v prt-v6" aria-hidden="true">
            <b>Keluarga Besar</b>
            <small>irvite.id/e/{event.slug}</small>
          </div>
        </button>
      </div>
    </>
  );
}
