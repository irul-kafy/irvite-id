'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { longDate } from '../client-area/my-invitations';
import { orderDetailLine, orderStatusLabel } from '../client-orders';
import { isWaitingOrder, NEED_PLACES } from './activation';
import type { PortalEvent } from './portal-api';
import { contentHref, portalHome } from './portal-menu';
import { SharePanel } from './share-panel';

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
  const draftNeedsPublish = Boolean(
    !order && event.activationNeeds?.code === 'DESIGN' && event.hasDesignDraft && event.canOpenStudio,
  );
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
      ) : draftNeedsPublish ? (
        <Link href={`${portalHome(event.id)}/studio`} className="prt-btn prt-btn--p">
          Buka Studio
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

function StudioResumeStrip({ event }: { event: PortalEvent }) {
  const alreadyOffersStudio =
    !event.isActivated &&
    !isWaitingOrder(event.order) &&
    event.activationNeeds?.code === 'DESIGN' &&
    Boolean(event.hasDesignDraft);
  if (!event.canOpenStudio || alreadyOffersStudio) return null;
  return (
    <section className="prt-strip">
      <div>
        <b>Studio desain</b>
        <p>Lanjutkan mengedit tata letak, teks, foto, dan animasi undangan langsung di HP atau laptop.</p>
      </div>
      <Link href={`${portalHome(event.id)}/studio`} className="prt-btn prt-btn--p">
        Buka Studio
      </Link>
    </section>
  );
}

function Checklist({ event }: { event: PortalEvent }) {
  const [open, setOpen] = useState(true);
  const { checklist, id } = event;
  const studioDraftStep = !checklist.desain && Boolean(event.hasDesignDraft && event.canOpenStudio);
  const rows: [boolean, string, string | null, string][] = [
    [checklist.mempelai, 'Isi nama lengkap mempelai', contentHref(id, 'mempelai'), 'Isi'],
    [checklist.acara, 'Isi rangkaian acara', contentHref(id, 'acara'), 'Isi'],
    [
      checklist.desain,
      studioDraftStep ? 'Tayangkan desain di Studio' : 'Pilih desain',
      studioDraftStep ? `${portalHome(id)}/studio` : `${portalHome(id)}/tampilan`,
      studioDraftStep ? 'Buka Studio' : 'Isi',
    ],
    [checklist.tamu, 'Tambah tamu pertama', `${portalHome(id)}/tamu`, 'Isi'],
    [checklist.aktivasi, 'Aktifkan undangan', `${portalHome(id)}/aktifkan`, 'Isi'],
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
          {rows.map(([isDone, label, href, actionLabel]) => {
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
                {!isDone && href ? <span className="prt-todo__go">{actionLabel}</span> : null}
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
  const giftCount = stats.giftNotes ?? 0;
  if (stats.guests + stats.wishes + stats.attended + giftCount === 0) return null;

  const tiles: [React.ReactNode, number, string, string, string][] = [
    [
      <path key="i" d="M5 12.5l4.5 4.5L19 7.5" />,
      stats.attended > 0 ? stats.attended : stats.yes,
      stats.attended > 0 ? 'Sudah datang' : 'Akan hadir',
      `dari ${stats.guests} undangan`,
      `${portalHome(event.id)}/tamu`,
    ],
    [
      <path key="i" d="M5 5h14v11h-7l-4 4v-4H5z" />,
      stats.wishes,
      'Ucapan',
      'dari tamu',
      `${portalHome(event.id)}/tamu?bagian=ucapan`,
    ],
    [
      <path
        key="i"
        d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"
      />,
      stats.guests,
      'Tamu diundang',
      stats.unanswered > 0 ? `${stats.unanswered} belum menjawab` : `${stats.no} tidak hadir`,
      `${portalHome(event.id)}/tamu?bagian=daftar`,
    ],
    [
      <path
        key="i"
        d="M4 9h16v4H4zM5.5 13h13v7h-13zM12 9v11M12 9c-5 0-5-5-2-5 1.5 0 2 2 2 5ZM12 9c5 0 5-5 2-5-1.5 0-2 2-2 5Z"
      />,
      giftCount,
      'Hadiah',
      'Catatan pribadi',
      `${portalHome(event.id)}/tamu?bagian=hadiah`,
    ],
  ];

  return (
    <section className="prt-tiles" aria-label="Ringkasan tamu">
      {tiles.map(([icon, count, label, note, href]) => (
        <Link key={label} href={href} className="prt-tile">
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            {icon}
          </svg>
          <b>{count}</b>
          <span>{label}</span>
          <small>{note}</small>
        </Link>
      ))}
    </section>
  );
}

export function DashboardView({ event, origin }: { event: PortalEvent; origin: string }) {
  return (
    <>
      {event.readOnly ? (
        <p className="pt-notice" role="status">
          Masa aktif undangan sudah habis{event.activeUntil ? ` pada ${longDate(event.activeUntil)}` : ''}. Semua isinya
          masih bisa Anda lihat, tetapi tidak bisa diubah.
        </p>
      ) : null}

      <ActivationStrip event={event} />
      <StudioResumeStrip event={event} />
      {event.readOnly ? null : <Checklist event={event} />}
      <SummaryTiles event={event} />
      <SharePanel event={event} origin={origin} />
    </>
  );
}
