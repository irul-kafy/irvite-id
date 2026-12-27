'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChangeDesign } from './change-design';
import { usePortal } from './portal-context';
import { SlugForm } from './slug-form';
import { WaPicture } from './wa-picture';

type AppearanceTab = 'desain' | 'link' | 'wa';

const TABS: { key: AppearanceTab; label: string; icon: React.ReactNode }[] = [
  { key: 'desain', label: 'Desain', icon: <path d="M4 5h16v14H4zM4 15l4.5-4 4 4 2.5-2 5 4" /> },
  {
    key: 'link',
    label: 'Nama link',
    icon: <path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />,
  },
  { key: 'wa', label: 'Gambar WA', icon: <path d="M5 5h14v11h-7l-4 4v-4H5z" /> },
];

export function AppearanceView() {
  const { event } = usePortal();
  const [tab, setTab] = useState<AppearanceTab>('desain');
  const [mobileOpen, setMobileOpen] = useState(false);
  const canChange = !event.isActivated && !event.readOnly;
  const activeTab = TABS.find((t) => t.key === tab) ?? TABS[0];

  return (
    <div className={`prt-duo${mobileOpen ? ' prt-duo--open' : ''}`}>
      <nav className="prt-snav" aria-label="Bagian tampilan">
        <h1>Tampilan</h1>
        {TABS.map(({ key, label, icon }) => (
          <button
            key={key}
            type="button"
            className={`prt-snav__item${tab === key ? ' prt-snav__item--on' : ''}`}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => {
              setTab(key);
              setMobileOpen(true);
            }}
          >
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              {icon}
            </svg>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <section className="prt-fp" aria-label={activeTab.label}>
        <header>
          <button
            type="button"
            className="prt-icon prt-bk"
            aria-label="Kembali ke daftar"
            onClick={() => setMobileOpen(false)}
          >
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <h2>{activeTab.label}</h2>
        </header>

        {tab === 'desain' ? (
          <>
            {event.canOpenStudio ? (
              <div className="prt-fb" style={{ paddingBottom: 0 }}>
                <div className="pt-notice" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <span>
                    Undangan ini memakai kanvas Studio bebas. Susun teks, foto, warna, dan geraknya langsung di HP atau laptop.
                  </span>
                  <Link
                    href={`/undangan-saya/${encodeURIComponent(event.id)}/studio`}
                    className="prt-btn prt-btn--p"
                  >
                    Buka Studio
                  </Link>
                </div>
              </div>
            ) : !event.readOnly && event.template ? (
              <div className="prt-fb" style={{ paddingBottom: 0 }}>
                <p className="prt-muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                  Enam design bawaan ini diubah lewat menu <strong>Isi</strong>. Untuk merakit bebas dari kosong, buat undangan baru dengan pilihan <strong>Dari kosong di Studio</strong>.
                </p>
              </div>
            ) : null}
            {canChange ? (
              <ChangeDesign />
            ) : (
              <div className="prt-fb">
                <p className="prt-muted">
                  <strong>{event.template?.name ?? (event.canOpenStudio ? 'Desain Studio sendiri' : 'Belum ada desain')}</strong>
                </p>
                <p className="pt-notice" style={{ marginTop: '0.8rem' }}>
                  {event.readOnly
                    ? 'Masa aktif undangan sudah habis.'
                    : 'Pembayaran sudah diterima, jadi desain dikunci. Hubungi admin kalau perlu diganti.'}
                </p>
              </div>
            )}
          </>
        ) : tab === 'link' ? (
          <div className="prt-fb">
            <SlugForm />
          </div>
        ) : (
          <div className="prt-fb">
            <WaPicture />
          </div>
        )}
      </section>
    </div>
  );
}
