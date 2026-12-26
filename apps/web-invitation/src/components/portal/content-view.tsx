'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { eventMediaSrc } from '@/utils/media-src';
import { ContentGroupForm } from './content-group-form';
import { DeleteButton, MediaSlot, useMediaAction } from './media-slot';
import { sendToPortal, type ContentGroupKey } from './portal-api';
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

/** Isi data: one part at a time, each saved by itself. */
export function ContentView({ group: wanted }: { group: string | undefined }) {
  const { event, drafts } = usePortal();
  const group = event.groups.find(({ key }) => key === wanted) ?? event.groups[0];
  const chips = useRef<HTMLElement>(null);
  // On a phone the chips are wider than the screen.
  useEffect(() => {
    const row = chips.current;
    const current = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && current) row.scrollTo({ left: current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2 });
  }, [group?.key]);
  if (!group) {
    return (
      <section className="ca-panel">
        <h1 className="pt-title">Pilih desain dulu</h1>
        <p>Isian mengikuti desain yang Anda pilih.</p>
        <Link href={`${portalHome(event.id)}/tampilan`} className="ca-btn ca-btn--primary">
          Pilih desain
        </Link>
      </section>
    );
  }
  return (
    <>
      <h1 className="pt-title">Isi data</h1>
      <nav ref={chips} className="pt-chips" aria-label="Bagian isi data">
        {event.groups.map(({ key }) => (
          <Link
            key={key}
            href={contentHref(event.id, key)}
            scroll={false}
            aria-current={key === group.key ? 'page' : undefined}
          >
            {GROUP_LABELS[key]}
            {drafts[key] ? <span className="pt-dot" role="img" aria-label="belum disimpan" /> : null}
          </Link>
        ))}
      </nav>
      <section className="ca-section" aria-label={GROUP_LABELS[group.key]}>
        {group.fields.length > 0 ? <ContentGroupForm key={group.key} group={group} /> : null}
        {group.slots.map((slot) => (
          <MediaSlot key={slot.key} slot={slot} />
        ))}
        {group.key === 'galeri' ? <UnusedFiles /> : null}
      </section>
    </>
  );
}
