'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { getCatalogTemplates } from '@/catalog';
import { eventMediaSrc } from '@/utils/media-src';
import { longDate } from '../client-area/my-invitations';
import { orderDetailLine, orderStatusLabel } from '../client-orders';
import { isWaitingOrder, NEED_PLACES } from './activation';
import type { PortalEvent } from './portal-api';
import { contentHref, portalHome } from './portal-menu';
import { SharePanel } from './share-panel';

function coverOf(event: PortalEvent): string | null {
  const photo = event.media.find((file) => file.slot === 'hero' && file.type === 'PHOTO');
  if (photo) return eventMediaSrc(photo.src);
  const design = getCatalogTemplates().find(({ themeCode }) => themeCode === event.template?.themeCode);
  return design?.thumbnailPath || null;
}

function countdownLabel(eventDateIso: string): string | null {
  const target = new Date(eventDateIso);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / 86_400_000);
  if (diffDays > 0) return `${diffDays} hari lagi`;
  if (diffDays === 0) return 'hari ini';
  return 'acara selesai';
}

function ActivationStrip({ event }: { event: PortalEvent }) {
  if (event.status === 'ARCHIVED') return null;
  if (event.isActivated) {
    if (!event.isLive) return null;
    return (
      <section className="prt-strip prt-strip--ak">
        <div>
          <b>Undangan aktif</b>
          <p>
            {event.activeUntil
              ? `Bisa dibuka tamu sampai ${longDate(event.activeUntil)}.`
              : 'Sudah bisa dibuka dan dibagikan ke tamu.'}
          </p>
        </div>
      </section>
    );
  }
  const order = isWaitingOrder(event.order) ? event.order : null;
  const place = event.activationNeeds && NEED_PLACES[event.activationNeeds.code];
  return (
    <section className="prt-strip">
      <div>
        <b>{order ? orderStatusLabel(order.status) : 'Aktifkan undangan'}</b>
        <p>
          {order
            ? `${order.referenceCode} · ${orderDetailLine(order)}`
            : (event.activationNeeds?.message ??
              'Pilih paket supaya undangan bisa dibuka dan dibagikan ke tamu.')}
        </p>
      </div>
      {order ? (
        <Link href={`${portalHome(event.id)}/aktifkan`} className="prt-btn prt-btn--p">
          Lihat pesanan
        </Link>
      ) : place ? (
        <Link href={place.href(event.id)} className="prt-btn prt-btn--p">
          {place.label}
        </Link>
      ) : (
        <Link href={`${portalHome(event.id)}/aktifkan`} className="prt-btn prt-btn--p">
          Pilih paket
        </Link>
      )}
    </section>
  );
}

function Checklist({ event }: { event: PortalEvent }) {
  const [open, setOpen] = useState(true);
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
    <section className="prt-box" id="persiapan">
      <button
        type="button"
        className="prt-prog"
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
      >
        <span>
          <b>Persiapan undangan</b>
          <small>
            {done} dari {rows.length} selesai
          </small>
        </span>
        <span className="prt-pb" aria-hidden="true">
          <i style={{ width: `${(done / rows.length) * 100}%` }} />
        </span>
        <span className={`prt-ar${open ? ' prt-ar--open' : ''}`} aria-hidden="true">
          <svg className="prt-i" viewBox="0 0 24 24">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </span>
      </button>

      {open ? (
        <ul className="prt-todos">
          {rows.map(([isDone, label, href]) => {
            const inside = (
              <>
                <i aria-hidden="true">
                  {isDone ? (
                    <svg className="prt-i" viewBox="0 0 24 24">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  ) : null}
                </i>
                <span>
                  {label}
                  <span className="pt-hidden">{isDone ? ' (selesai)' : ' (belum)'}</span>
                </span>
                {!isDone && href ? <span className="prt-todo__go">Isi</span> : null}
              </>
            );
            return (
              <li key={label}>
                {!href ? (
                  <span className={`prt-todo${isDone ? ' prt-todo--d' : ''}`}>{inside}</span>
                ) : href === event.managePath ? (
                  <a href={href} className={`prt-todo${isDone ? ' prt-todo--d' : ''}`}>
                    {inside}
                  </a>
                ) : (
                  <Link href={href} className={`prt-todo${isDone ? ' prt-todo--d' : ''}`}>
                    {inside}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function SummaryTiles({ event }: { event: PortalEvent }) {
  const { stats } = event;
  if (stats.guests + stats.wishes + stats.attended === 0) return null;

  const tiles: [React.ReactNode, number, string, string][] = [
    [
      <path key="i" d="M5 12.5l4.5 4.5L19 7.5" />,
      stats.attended > 0 ? stats.attended : stats.yes,
      stats.attended > 0 ? 'Sudah datang' : 'Akan hadir',
      `dari ${stats.guests} undangan`,
    ],
    [
      <path key="i" d="M5 5h14v11h-7l-4 4v-4H5z" />,
      stats.wishes,
      'Ucapan',
      'dari tamu',
    ],
    [
      <path
        key="i"
        d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"
      />,
      stats.guests,
      'Tamu diundang',
      stats.unanswered > 0 ? `${stats.unanswered} belum menjawab` : `${stats.no} tidak hadir`,
    ],
  ];

  // Tahap 1 omits the Hadiah tile (scheduled for Tahap 5).
  return (
    <section className="prt-tiles" aria-label="Ringkasan tamu">
      {tiles.map(([icon, count, label, note]) => {
        const inner = (
          <>
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              {icon}
            </svg>
            <b>{count}</b>
            <span>{label}</span>
            <small>{note}</small>
          </>
        );
        return event.managePath ? (
          <a key={label} href={event.managePath} className="prt-tile">
            {inner}
          </a>
        ) : (
          <div key={label} className="prt-tile">
            {inner}
          </div>
        );
      })}
    </section>
  );
}

export function DashboardView({ event, origin }: { event: PortalEvent; origin: string }) {
  const home = portalHome(event.id);
  const cover = coverOf(event);
  const countdown = countdownLabel(event.eventDate);
  const displayLink = `${origin.replace(/^https?:\/\//, '')}/e/${event.slug}`;
  const fullLink = `${origin}/e/${event.slug}`;

  return (
    <>
      {event.readOnly ? (
        <p className="pt-notice" role="status">
          Masa aktif undangan sudah habis{event.activeUntil ? ` pada ${longDate(event.activeUntil)}` : ''}. Semua isinya
          masih bisa Anda lihat, tetapi tidak bisa diubah.
        </p>
      ) : null}

      <section className="prt-hero">
        <div className="prt-hm">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="" />
          ) : null}
        </div>
        <div>
          <h1 className="prt-serif">{event.title}</h1>
          <p>
            {longDate(event.eventDate)}
            {countdown ? ` · ${countdown}` : ''}
          </p>
          <p>{event.template ? `Desain ${event.template.name}` : 'Belum ada desain'}</p>
        </div>

        {event.isLive ? (
          <div className="prt-lnk">
            <span>{displayLink}</span>
            <a href={fullLink} target="_blank" rel="noopener" aria-label="Buka undangan">
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
              </svg>
            </a>
          </div>
        ) : null}

        <div className="prt-ha">
          {event.template ? (
            <a href={`${home}/pratinjau`} target="_blank" rel="noopener" className="prt-btn prt-btn--w">
              Lihat undangan
            </a>
          ) : null}
          {event.readOnly ? null : (
            <Link
              href={`${home}/tampilan`}
              className={`prt-btn ${event.template ? 'prt-btn--g' : 'prt-btn--w'}`}
            >
              {event.isActivated ? 'Atur tampilan' : event.template ? 'Ganti desain' : 'Pilih desain'}
            </Link>
          )}
        </div>
      </section>

      <ActivationStrip event={event} />
      {event.readOnly ? null : <Checklist event={event} />}
      <SummaryTiles event={event} />
      <SharePanel event={event} origin={origin} />
    </>
  );
}
