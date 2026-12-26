'use client';

import React, { useState } from 'react';

const STEPS = [
  {
    id: 'tampilan',
    title: 'Pilih design',
    body: 'Buka demo dengan nama kalian, lalu masuk atau daftar gratis.',
    img: '/images/portal-steps/tampilan.webp',
    alt: 'Portal IRVITE: pilih design',
  },
  {
    id: 'isi',
    title: 'Isi datanya',
    body: 'Nama, acara, cerita, foto, dan musik. Hasilnya langsung terlihat di pratinjau.',
    img: '/images/portal-steps/isi.webp',
    alt: 'Portal IRVITE: isi datanya',
  },
  {
    id: 'aktif',
    title: 'Pilih paket dan aktifkan',
    body: 'Kirim pesanan ke admin lewat WhatsApp. Undangan aktif setelah pembayaran dikonfirmasi.',
    img: '/images/portal-steps/aktif.webp',
    alt: 'Portal IRVITE: pilih paket dan aktifkan',
  },
  {
    id: 'tamu',
    title: 'Kirim ke tamu',
    body: 'Tambahkan tamu atau impor dari Excel, lalu kirim link masing-masing.',
    img: '/images/portal-steps/tamu.webp',
    alt: 'Portal IRVITE: kirim ke tamu',
  },
] as const;

export function HowItWorks() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = STEPS[activeIdx];

  return (
    <section className="pub-section pub-shell" id="cara-kerja">
      <div className="pub-section-head">
        <h2>Dari pilih design sampai tamu menerima link</h2>
      </div>

      <div className="pub-cara">
        <ol className="pub-cara-list">
          {STEPS.map((step, idx) => (
            <li key={step.id}>
              <button
                type="button"
                className="pub-cara-btn"
                aria-pressed={idx === activeIdx}
                onClick={() => setActiveIdx(idx)}
              >
                <span className="pub-cara-num">{idx + 1}</span>
                <span className="pub-cara-text">
                  <strong>{step.title}</strong>
                  <span>{step.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="pub-cara-screen">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={current.id}
            src={current.img}
            alt={current.alt}
            loading="lazy"
            decoding="async"
          />
        </div>
      </div>
    </section>
  );
}
