'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { getCatalogTemplates } from '@/catalog';
import { ChangeDesign } from './change-design';
import { GROUP_LABELS } from './content-view';
import { contentHref, portalHome } from './portal-menu';
import { usePortal } from './portal-context';
import { SlugForm } from './slug-form';
import { WaPicture } from './wa-picture';

export function AppearanceView() {
  const { event } = usePortal();
  const [changing, setChanging] = useState(!event.template);
  const design = getCatalogTemplates().find(({ themeCode }) => themeCode === event.template?.themeCode);
  const canChange = !event.isActivated && !event.readOnly;

  return (
    <>
      <h1 className="pt-title">Tampilan</h1>
      <section className="ca-section">
        <h2>Desain</h2>
        <div className="pt-current">
          {design?.thumbnailPath ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={design.thumbnailPath} alt="" />
          ) : null}
          <div>
            <strong>{event.template?.name ?? 'Belum ada desain'}</strong>
            <p className="ca-card__note">
              {canChange
                ? 'Bisa diganti sampai undangan aktif.'
                : event.readOnly
                  ? 'Masa aktif undangan sudah habis.'
                  : 'Pembayaran sudah diterima, jadi desain dikunci. Hubungi admin kalau perlu diganti.'}
            </p>
            <div className="ca-card__actions">
              {event.template ? (
                <a href={`${portalHome(event.id)}/pratinjau`} target="_blank" rel="noopener" className="ca-btn ca-btn--small">
                  Lihat undangan
                </a>
              ) : null}
              {canChange && !changing ? (
                <button type="button" className="ca-btn ca-btn--small" onClick={() => setChanging(true)}>
                  Ganti desain
                </button>
              ) : null}
            </div>
          </div>
        </div>
        {canChange && changing ? <ChangeDesign onDone={() => setChanging(false)} /> : null}
      </section>
      {event.groups.length > 0 ? (
        <section className="ca-section">
          <h2>Isi data</h2>
          <p>Nama, acara, cerita, foto, dan musik.</p>
          <nav className="pt-chips" aria-label="Bagian isi data">
            {event.groups.map(({ key }) => (
              <Link key={key} href={contentHref(event.id, key)}>
                {GROUP_LABELS[key]}
              </Link>
            ))}
          </nav>
        </section>
      ) : null}
      <WaPicture />
      <SlugForm />
    </>
  );
}
