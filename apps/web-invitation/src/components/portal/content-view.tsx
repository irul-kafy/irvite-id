'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { eventMediaSrc } from '@/utils/media-src';
import { ContentGroupForm } from './content-group-form';
import { DeleteButton, MediaSlot, useMediaAction } from './media-slot';
import { sendToPortal, type ContentGroupKey, type PortalEvent, type PortalGroup } from './portal-api';
import { contentHref, portalHome } from './portal-menu';
import { usePortal } from './portal-context';

export const GROUP_LABELS: Record<ContentGroupKey, string> = {
  mempelai: 'Mempelai',
  acara: 'Acara',
  cerita: 'Cerita',
  galeri: 'Galeri',
  hadiah: 'Hadiah',
  teks: 'Teks',
  musik: 'Musik',
};

const GROUP_ICONS: Record<ContentGroupKey, React.ReactNode> = {
  mempelai: (
    <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.4M18 14.2A6.5 6.5 0 0 1 21.5 20" />
  ),
  acara: <path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" />,
  cerita: <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2ZM12 6v14" />,
  galeri: <path d="M4 5h16v14H4zM4 15l4.5-4 4 4 2.5-2 5 4" />,
  hadiah: (
    <path d="M4 9h16v4H4zM5.5 13h13v7h-13zM12 9v11M12 9c-5 0-5-5-2-5 1.5 0 2 2 2 5ZM12 9c5 0 5-5 2-5-1.5 0-2 2-2 5Z" />
  ),
  teks: <path d="M5 6h14M12 6v13M9 19h6" />,
  musik: (
    <path d="M9 18V5l10-2v13M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z" />
  ),
};

function isGroupFilled(event: PortalEvent, group: PortalGroup): boolean {
  const hasMedia = group.slots.some((slot) =>
    event.media.some((m) => m.slot === slot.key && !event.unusedMedia.includes(m.id)),
  );
  if (hasMedia) return true;
  return group.fields.some((field) => {
    const val = event.content[field.key];
    if (Array.isArray(val)) return val.length > 0;
    return typeof val === 'string' && val.trim().length > 0;
  });
}

function UnusedFiles() {
  const { event } = usePortal();
  const { busy, error, run } = useMediaAction();
  const files = event.media.filter(({ id }) => event.unusedMedia.includes(id));
  if (files.length === 0) return null;
  return (
    <div className="pt-slot">
      <h3>Tidak dipakai desain ini</h3>
      <p>Tetap tersimpan, dan dipakai lagi kalau Anda memilih desain yang punya tempatnya.</p>
      <ul className="pt-files pt-files--photo">
        {files.map((file, index) => (
          <li key={file.id} className="pt-file">
            {file.type === 'PHOTO' || file.type === 'THUMBNAIL' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={eventMediaSrc(file.src)} alt="" loading="lazy" />
            ) : (
              <span className="pt-file__name">{file.type === 'AUDIO' ? 'Musik' : 'Video'}</span>
            )}
            {event.readOnly ? null : (
              <div className="pt-file__actions">
                <DeleteButton
                  label={`berkas ${index + 1} yang tidak dipakai`}
                  disabled={!!busy}
                  onDelete={() =>
                    void run('Menghapus…', () => sendToPortal(`${event.id}/media/${file.id}`, { method: 'DELETE' }))
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="ca-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Isi data: split sub-navigation + scrollable form + sticky footer matching contoh-desain-portal.html. */
export function ContentView({ group: wanted }: { group: string | undefined }) {
  const { event, drafts } = usePortal();
  const [mobileOpen, setMobileOpen] = useState(Boolean(wanted));
  const group = event.groups.find(({ key }) => key === wanted) ?? event.groups[0];

  if (!group) {
    return (
      <section className="prt-panel">
        <h1>Pilih desain dulu</h1>
        <p className="prt-muted">Isian mengikuti desain yang Anda pilih.</p>
        <div style={{ marginTop: '0.75rem' }}>
          <Link href={`${portalHome(event.id)}/tampilan`} className="prt-btn prt-btn--p">
            Pilih desain
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className={`prt-duo${mobileOpen ? ' prt-duo--open' : ''}`}>
      <nav className="prt-snav" aria-label="Bagian isi data">
        <h1>Isi</h1>
        {event.groups.map((item) => {
          const active = item.key === group.key;
          const filled = isGroupFilled(event, item);
          const dirty = Boolean(drafts[item.key]);
          return (
            <Link
              key={item.key}
              href={contentHref(event.id, item.key)}
              scroll={false}
              className={`prt-snav__item${active ? ' prt-snav__item--on' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileOpen(true)}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                {GROUP_ICONS[item.key]}
              </svg>
              <span>{GROUP_LABELS[item.key]}</span>
              {dirty ? (
                <span className="prt-snav__dot" role="img" aria-label="belum disimpan" />
              ) : filled ? (
                <em className="prt-k" title="Sudah diisi">
                  <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </em>
              ) : (
                <em>Belum diisi</em>
              )}
            </Link>
          );
        })}
      </nav>

      <section className="prt-fp" aria-label={GROUP_LABELS[group.key]}>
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
          <h2>{GROUP_LABELS[group.key]}</h2>
        </header>

        <ContentGroupForm
          key={group.key}
          group={group}
          extraContent={
            <>
              {group.slots.map((slot) => (
                <MediaSlot key={slot.key} slot={slot} />
              ))}
              {group.key === 'galeri' ? <UnusedFiles /> : null}
            </>
          }
        />
      </section>
    </div>
  );
}
