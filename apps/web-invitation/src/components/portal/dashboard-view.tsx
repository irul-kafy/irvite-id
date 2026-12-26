import React from 'react';
import Link from 'next/link';
import { eventMediaSrc } from '@/utils/media-src';
import { longDate } from '../client-area/my-invitations';
import { orderDetailLine, orderStatusLabel } from '../client-orders';
import { getCatalogTemplates } from '@/catalog';
import { isWaitingOrder } from './activation';
import type { PortalEvent } from './portal-api';
import { contentHref, portalHome } from './portal-menu';
import { SharePanel } from './share-panel';

function coverOf(event: PortalEvent): string | null {
  const photo = event.media.find((file) => file.slot === 'hero' && file.type === 'PHOTO');
  if (photo) return eventMediaSrc(photo.src);
  const design = getCatalogTemplates().find(({ themeCode }) => themeCode === event.template?.themeCode);
  return design?.thumbnailPath || null;
}

const NEED_PLACES = {
  DESIGN: { label: 'Pilih desain', href: (id: string) => `${portalHome(id)}/tampilan` },
  NAMES: { label: 'Isi nama mempelai', href: (id: string) => contentHref(id, 'mempelai') },
  DATE: { label: 'Perbarui tanggal', href: (id: string) => contentHref(id, 'acara') },
} as const;

function ActivationCard({ event }: { event: PortalEvent }) {
  if (event.isActivated || event.status === 'ARCHIVED') return null;
  const order = isWaitingOrder(event.order) ? event.order : null;
  const place = event.activationNeeds && NEED_PLACES[event.activationNeeds.code];
  return (
    <section className="ca-section pt-activate">
      {order ? (
        <>
          <h2>{orderStatusLabel(order.status)}</h2>
          <p>
            {order.referenceCode} · {orderDetailLine(order)}
          </p>
          <Link href={`${portalHome(event.id)}/aktifkan`} className="ca-btn ca-btn--primary">
            Lihat pesanan
          </Link>
        </>
      ) : (
        <>
          <h2>Aktifkan undangan</h2>
          <p>{event.activationNeeds?.message ?? 'Pilih paket supaya undangan bisa dibuka dan dibagikan ke tamu.'}</p>
          {place ? (
            <Link href={place.href(event.id)} className="ca-btn ca-btn--primary">
              {place.label}
            </Link>
          ) : (
            <Link href={`${portalHome(event.id)}/aktifkan`} className="ca-btn ca-btn--primary">
              Pilih paket
            </Link>
          )}
        </>
      )}
    </section>
  );
}

function Checklist({ event }: { event: PortalEvent }) {
  const { checklist, id } = event;
  const rows: [boolean, string, string | null][] = [
    [checklist.mempelai, 'Isi nama lengkap mempelai', contentHref(id, 'mempelai')],
    [checklist.acara, 'Isi rangkaian acara', contentHref(id, 'acara')],
    [checklist.desain, 'Pilih desain', `${portalHome(id)}/tampilan`],
    [checklist.tamu, 'Tambah tamu pertama', event.managePath],
    [checklist.aktivasi, 'Aktifkan undangan', `${portalHome(id)}/aktifkan`],
  ];
  const done = rows.filter(([isDone]) => isDone).length;
  if (done === rows.length) return null;
  return (
    <section className="ca-section">
      <div className="pt-head">
        <h2>Persiapan undangan</h2>
        <span>
          {done} dari {rows.length} selesai
        </span>
      </div>
      <ul className="pt-checklist">
        {rows.map(([isDone, label, href]) => {
          const inside = (
            <>
              <span className={`pt-check${isDone ? ' pt-check--done' : ''}`} aria-hidden="true" />
              <span>
                {label}
                <span className="pt-hidden">{isDone ? ' (selesai)' : ' (belum)'}</span>
              </span>
            </>
          );
          return (
            <li key={label}>
              {!href ? (
                <span className="pt-checklist__row">{inside}</span>
              ) : href === event.managePath ? (
                <a href={href} className="pt-checklist__row">
                  {inside}
                </a>
              ) : (
                <Link href={href} className="pt-checklist__row">
                  {inside}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function GuestSummary({ stats }: { stats: PortalEvent['stats'] }) {
  if (stats.guests + stats.wishes + stats.attended === 0) return null;
  const numbers: [number, string][] = [
    [stats.yes, 'Hadir'],
    [stats.no, 'Tidak hadir'],
    [stats.unanswered, 'Belum menjawab'],
    [stats.wishes, 'Ucapan'],
    [stats.attended, 'Sudah datang'],
  ];
  return (
    <section className="ca-section">
      <div className="pt-head">
        <h2>Jawaban tamu</h2>
        <span>{stats.guests} tamu diundang</span>
      </div>
      <div className="pt-stats">
        {numbers.map(([count, label]) => (
          <p key={label}>
            <strong>{count}</strong>
            <span>{label}</span>
          </p>
        ))}
      </div>
    </section>
  );
}

export function DashboardView({ event, origin }: { event: PortalEvent; origin: string }) {
  const home = portalHome(event.id);
  const cover = coverOf(event);
  return (
    <>
      {event.readOnly ? (
        <p className="pt-notice" role="status">
          Masa aktif undangan sudah habis{event.activeUntil ? ` pada ${longDate(event.activeUntil)}` : ''}. Semua isinya
          masih bisa Anda lihat, tetapi tidak bisa diubah.
        </p>
      ) : null}
      <section className="ca-card pt-welcome">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="pt-welcome__cover" />
        ) : (
          <div className="pt-welcome__cover pt-welcome__cover--empty" aria-hidden="true" />
        )}
        <div className="pt-welcome__text">
          <h1>{event.title}</h1>
          <p>{longDate(event.eventDate)}</p>
          <p className="ca-card__note">{event.template ? `Desain ${event.template.name}` : 'Belum ada desain'}</p>
          {event.isLive && event.activeUntil ? (
            <p className="ca-card__note">Aktif sampai {longDate(event.activeUntil)}</p>
          ) : null}
          <div className="ca-card__actions">
            {event.template ? (
              <a href={`${home}/pratinjau`} target="_blank" rel="noopener" className="ca-btn ca-btn--primary">
                Lihat undangan
              </a>
            ) : null}
            {event.readOnly ? null : (
              <Link href={`${home}/tampilan`} className={`ca-btn${event.template ? '' : ' ca-btn--primary'}`}>
                {event.isActivated ? 'Atur tampilan' : event.template ? 'Ganti desain' : 'Pilih desain'}
              </Link>
            )}
          </div>
        </div>
      </section>
      <ActivationCard event={event} />
      {event.readOnly ? null : <Checklist event={event} />}
      <GuestSummary stats={event.stats} />
      <SharePanel event={event} origin={origin} />
    </>
  );
}
