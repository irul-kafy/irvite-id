'use client';

import React, { useState } from 'react';

const STEPS = [
  {
    id: 'tampilan',
    title: 'Pilih design',
    body: 'Buka demo dengan nama kalian, lalu masuk atau daftar gratis.',
    panelTitle: 'Tampilan & tema',
    panelDesc: 'Coba langsung enam design eksklusif sebelum disimpan.',
    badge: 'Langkah 1',
  },
  {
    id: 'isi',
    title: 'Isi datanya',
    body: 'Nama, acara, cerita, foto, dan musik. Hasilnya langsung terlihat di pratinjau.',
    panelTitle: 'Ubah data & foto',
    panelDesc: 'Setiap ketikan langsung memperbarui layar pratinjau HP di kanan.',
    badge: 'Langkah 2',
  },
  {
    id: 'aktif',
    title: 'Pilih paket dan aktifkan',
    body: 'Kirim pesanan ke admin lewat WhatsApp. Undangan aktif setelah pembayaran dikonfirmasi.',
    panelTitle: 'Siap diaktifkan',
    panelDesc: 'Undangan bisa diuji coba dulu gratis sampai kalian siap menyebarkannya.',
    badge: 'Langkah 3',
  },
  {
    id: 'tamu',
    title: 'Kirim ke tamu',
    body: 'Tambahkan tamu atau impor dari Excel, lalu kirim link masing-masing.',
    panelTitle: 'Daftar tamu & QR',
    panelDesc: 'Pantau RSVP, ucapan doa, nomor meja, dan kirim pesan WA personal.',
    badge: 'Langkah 4',
  },
] as const;

const PORTAL_TABS = ['Dasbor', 'Tampilan', 'Isi', 'Tamu', 'Bantuan'] as const;

export function HowItWorks() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = STEPS[activeIdx];

  return (
    <section className="pub-section pub-shell" id="cara-kerja">
      <div className="pub-section-head">
        <h2>Dari pilih design sampai tamu menerima link</h2>
      </div>

      <div className="pub-steps-grid">
        <ol className="pub-steps-list">
          {STEPS.map((step, idx) => (
            <li key={step.id}>
              <button
                type="button"
                className="pub-step-btn"
                aria-pressed={idx === activeIdx}
                onClick={() => setActiveIdx(idx)}
              >
                <span className="pub-step-num">{idx + 1}</span>
                <span className="pub-step-text">
                  <strong>{step.title}</strong>
                  <span>{step.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="pub-portal-mock" aria-live="polite">
          <div className="pub-portal-mock__bar">
            <span className="pub-portal-mock__brand">IRVITE Portal</span>
            <span className="pub-portal-mock__pill">{current.badge}</span>
          </div>
          <div className="pub-portal-mock__body">
            <div className="pub-portal-mock__panel">
              <h3>{current.panelTitle}</h3>
              <p>{current.panelDesc}</p>
              {activeIdx === 0 && (
                <div className="pub-portal-mock__swatches">
                  <span style={{ background: '#e9dcc2' }}>Sekar Kedaton</span>
                  <span style={{ background: '#cbdcd9' }}>Opaline</span>
                  <span style={{ background: '#cfdccd' }}>Ranah Cinta</span>
                </div>
              )}
              {activeIdx === 1 && (
                <div className="pub-portal-mock__inputs">
                  <span>Mempelai wanita: Nadia</span>
                  <span>Mempelai pria: Rafi</span>
                  <span>Tanggal: Sabtu, 20 Juni</span>
                </div>
              )}
              {activeIdx === 2 && (
                <div className="pub-portal-mock__inputs">
                  <span>Status: Menunggu aktivasi</span>
                  <span>Tanda air: Otomatis hilang saat aktif</span>
                </div>
              )}
              {activeIdx === 3 && (
                <div className="pub-portal-mock__inputs">
                  <span>Keluarga Bapak Hendra — Hadir</span>
                  <span>Dina &amp; Reza — Kirim WA</span>
                </div>
              )}
            </div>
            <div className="pub-portal-mock__phone">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/templates/sekar-kedaton/thumbnail.webp"
                alt="Pratinjau portal undangan IRVITE"
                loading="lazy"
                decoding="async"
              />
            </div>
          </div>
          <div className="pub-portal-mock__tabs" aria-hidden="true">
            {PORTAL_TABS.map((tab, idx) => (
              <span
                key={tab}
                className={
                  (activeIdx === 0 && idx === 1) ||
                  (activeIdx === 1 && idx === 2) ||
                  (activeIdx === 2 && idx === 0) ||
                  (activeIdx === 3 && idx === 3)
                    ? 'is-active'
                    : undefined
                }
              >
                {tab}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
