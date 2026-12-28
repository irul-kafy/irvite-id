'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { QrCodeSvg, QrGuestPhoneMock } from '../../components/qr-phone-visual';
import { ScenicSection } from '../../components/scenic-section';
import { getGeneralContactUrl } from '../../utils/contact';

type ScanPhase = 'idle' | 'scanning' | 'confirm' | 'done';

const STEPS = [
  ['Tamu menunjukkan QR', 'Kodenya ada di undangan masing-masing tamu.'],
  ['Petugas mencatat jumlahnya', 'Satu undangan bisa untuk satu keluarga, jadi jumlah yang datang bisa disesuaikan.'],
  ['Selesai, tamu diarahkan ke mejanya', 'Kalian bisa langsung memantaunya di portal.'],
] as const;

const FAQ_ITEMS = [
  ['Apakah tamu perlu memasang aplikasi?', 'Tidak. QR sudah ada di undangan yang dibuka lewat link.'],
  [
    'Bisakah buku tamu dipesan tanpa undangan digital?',
    'Semua paket buku tamu sudah termasuk undangan digitalnya, karena QR tamu berasal dari sana.',
  ],
  [
    'Apakah kami bisa melihat kehadiran saat acara berlangsung?',
    'Bisa. Buka bagian Tamu di portal, jumlahnya berubah setiap ada yang dicatat.',
  ],
] as const;

export function BukuTamuView() {
  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [guestCount, setGuestCount] = useState(5);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const askWaUrl = getGeneralContactUrl(
    'Halo IRVITE, saya ingin bertanya tentang layanan buku tamu digital.',
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const currentStepIdx =
    phase === 'idle' || phase === 'scanning' ? 0 : phase === 'confirm' ? 1 : 2;

  const handleAction = () => {
    if (phase === 'idle') {
      setPhase('scanning');
      timerRef.current = setTimeout(() => setPhase('confirm'), 950);
    } else if (phase === 'confirm') {
      setPhase('done');
    } else if (phase === 'done') {
      setGuestCount(5);
      setPhase('idle');
    }
  };

  return (
    <>
      <section className="pub-shell">
        <div className="pub-bt-hero">
          <div>
            <h1>Tamu datang, tunjukkan QR, langsung tercatat</h1>
            <ol className="pub-bt-steps">
              {STEPS.map(([title, desc], idx) => (
                <li key={title} aria-current={currentStepIdx === idx ? 'step' : undefined}>
                  <strong>{title}</strong>
                  <span>{desc}</span>
                </li>
              ))}
            </ol>
            <div className="pub-cta-row" style={{ justifyContent: 'flex-start' }}>
              <button
                type="button"
                className="pub-btn pub-btn--primary"
                onClick={handleAction}
                disabled={phase === 'scanning'}
              >
                {phase === 'done'
                  ? 'Ulangi'
                  : phase === 'confirm'
                    ? 'Catat kedatangan'
                    : phase === 'scanning'
                      ? 'Membaca kode…'
                      : 'Coba pindai'}
              </button>
              <Link href="/harga?tab=buku-tamu" className="pub-btn">
                Lihat harga buku tamu
              </Link>
            </div>
          </div>

          <div className="pub-qr-pair">
            <figure className="pub-bt-fig">
              <QrGuestPhoneMock />
              <figcaption>HP tamu</figcaption>
            </figure>

            <figure className="pub-bt-fig">
              <div
                className={`pub-qr-phone ${phase === 'idle' || phase === 'scanning' ? 'pub-qr-phone--ok' : ''}`}
                aria-live="polite"
              >
                <span className="pub-qr-phone__top">
                  {phase === 'done' ? 'Kehadiran' : 'Pindai QR tamu'}
                </span>

                {(phase === 'idle' || phase === 'scanning') && (
                  <>
                    <div className={`pub-scan-box ${phase === 'scanning' ? 'is-scanning' : ''}`}>
                      <QrCodeSvg />
                      <span className="pub-scan-line" aria-hidden="true" />
                    </div>
                    <small>
                      {phase === 'scanning'
                        ? 'Membaca kode…'
                        : 'Arahkan kamera ke QR tamu'}
                    </small>
                  </>
                )}

                {phase === 'confirm' && (
                  <>
                    <strong>Keluarga Bapak Hendra</strong>
                    <span>Maksimal 5 orang, meja A-1</span>
                    <div className="pub-counter-row">
                      <button
                        type="button"
                        aria-label="Kurangi jumlah"
                        disabled={guestCount <= 1}
                        onClick={() => setGuestCount((c) => Math.max(1, c - 1))}
                      >
                        −
                      </button>
                      <output>{guestCount}</output>
                      <button
                        type="button"
                        aria-label="Tambah jumlah"
                        disabled={guestCount >= 5}
                        onClick={() => setGuestCount((c) => Math.min(5, c + 1))}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="pub-btn pub-btn--primary pub-btn--sm"
                      onClick={() => setPhase('done')}
                      style={{ width: '100%' }}
                    >
                      Catat {guestCount} orang
                    </button>
                  </>
                )}

                {phase === 'done' && (
                  <>
                    <div className="pub-qr-ok-circle" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="32"
                        height="32"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                      >
                        <path
                          d="M5 12.5l4.5 4.5L19 7.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <strong>Keluarga Bapak Hendra</strong>
                    <span>{guestCount} orang tercatat pukul 11.04</span>
                    <small>Silakan menuju meja A-1</small>
                  </>
                )}
              </div>
              <figcaption>HP penerima tamu</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <div className="pub-shell">
        <section className="pub-bt-dark">
          <div className="pub-bt-dark__head">
            <h2>Dari persiapan sampai acara selesai</h2>
            <p>
              Daftar tamunya sama dengan yang dipakai untuk mengirim undangan, jadi tidak perlu
              mengisi dua kali.
            </p>
          </div>
          <ol className="pub-bt-dark__fase">
            <li>
              <h3>Sebelum acara</h3>
              <p>
                Isi daftar tamu, atur nomor meja kalau perlu. Setiap tamu otomatis mendapat kode
                QR sendiri.
              </p>
            </li>
            <li>
              <h3>Di pintu masuk</h3>
              <p>
                Petugas IRVITE memindai kode dengan HP. Jumlah orang yang datang dicatat saat itu
                juga.
              </p>
            </li>
            <li>
              <h3>Sesudah acara</h3>
              <p>Lihat siapa yang datang dan tidak datang. Daftarnya bisa disimpan dalam Excel.</p>
            </li>
          </ol>
        </section>

        <section className="pub-bt-dark" style={{ marginTop: '1.5rem' }}>
          <div className="pub-bt-dark__head">
            <h2>Petugas IRVITE atau dijaga keluarga sendiri</h2>
            <p>
              Kedua pilihan memakai daftar tamu dan kode QR yang sama, jadi tidak perlu menyiapkan
              dua sistem terpisah.
            </p>
          </div>
          <ol className="pub-bt-dark__fase">
            <li>
              <h3>Dijaga petugas IRVITE</h3>
              <p>
                Cocok untuk acara besar. Petugas kami yang memindai QR, mencatat jumlah orang, dan
                membantu tamu dadakan di pintu masuk.
              </p>
            </li>
            <li>
              <h3>Dijaga keluarga sendiri</h3>
              <p>
                Cocok untuk acara intim atau keluarga besar yang ingin menjaga pintu sendiri.
                Scanner QR bisa dipakai langsung dari portal klien setelah dibuka oleh admin IRVITE.
              </p>
            </li>
            <li>
              <h3>Aman dan terkendali</h3>
              <p>
                Akses scanner hanya berlaku untuk satu acara dan langsung ditutup oleh admin IRVITE
                begitu acara selesai.
              </p>
            </li>
          </ol>
        </section>
      </div>

      <ScenicSection variant="joglo">
        <div className="pub-scenic__split">
          <h2>Kalau ada yang tidak sesuai rencana</h2>
          <dl className="pub-dl">
            <div>
              <dt>QR tertinggal</dt>
              <dd>Petugas mencari nama tamunya, lalu mencatat kehadiran seperti biasa.</dd>
            </div>
            <div>
              <dt>Tamu tidak ada di daftar</dt>
              <dd>Tambahkan sebagai tamu dadakan di tempat tanpa menghambat antrean.</dd>
            </div>
            <div>
              <dt>Keluarga datang bergantian</dt>
              <dd>Catat yang sudah datang dulu. Sisanya dicatat saat tiba.</dd>
            </div>
            <div>
              <dt>Salah mencatat</dt>
              <dd>Batalkan catatan terakhir, lalu ulangi pencatatan yang benar.</dd>
            </div>
          </dl>
        </div>

        <div className="pub-faq-card">
          <h2>Pertanyaan soal buku tamu</h2>
          <div className="pub-faq">
            {FAQ_ITEMS.map(([q, a]) => (
              <details key={q}>
                <summary>
                  <span>{q}</span>
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </ScenicSection>

      <div className="pub-shell">
        <section className="pub-closing">
          <h2>Siapkan penerima tamu dari sekarang</h2>
          <p>Pilih paketnya, lalu lanjutkan undangan kalian.</p>
          <div className="pub-cta-row">
            <Link href="/harga?tab=buku-tamu" className="pub-btn pub-btn--gold">
              Lihat harga buku tamu
            </Link>
            {askWaUrl && (
              <a
                href={askWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-btn pub-btn--outline-light"
              >
                Tanya admin di WhatsApp
              </a>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
