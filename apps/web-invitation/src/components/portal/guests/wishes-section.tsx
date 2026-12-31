'use client';

import React, { useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';
import type { PortalWishItem } from './guests-model';

type WishFilter = 'semua' | 'tampil' | 'sembunyi';

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

export function WishesSection({
  event,
  wishes,
  onChanged,
  onSignedOut,
}: {
  event: PortalEvent;
  wishes: PortalWishItem[];
  onChanged: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const [filter, setFilter] = useState<WishFilter>('semua');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hiddenCount = wishes.filter((w) => Boolean(w.hiddenAt)).length;
  const visibleCount = wishes.length - hiddenCount;
  const effectiveFilter: WishFilter = hiddenCount === 0 ? 'semua' : filter;
  const shown = wishes.filter((w) => {
    if (effectiveFilter === 'tampil') return !w.hiddenAt;
    if (effectiveFilter === 'sembunyi') return Boolean(w.hiddenAt);
    return true;
  });

  const toggleVisibility = async (wish: PortalWishItem) => {
    const nextHidden = !wish.hiddenAt;
    setBusyId(wish.id);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal(`${event.id}/wishes/${wish.id}/visibility`, {
      method: 'PATCH',
      body: { hidden: nextHidden },
    });
    setBusyId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setNotice(
      nextHidden
        ? 'Ucapan disembunyikan dari undangan.'
        : 'Ucapan ditampilkan kembali di undangan.',
    );
    if (!nextHidden && hiddenCount <= 1 && filter === 'sembunyi') {
      setFilter('semua');
    }
    await onChanged();
  };

  const remove = async (wishId: string) => {
    const removedWasHidden = Boolean(wishes.find((w) => w.id === wishId)?.hiddenAt);
    setBusyId(wishId);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal(`${event.id}/wishes/${wishId}`, { method: 'DELETE' });
    setBusyId(null);
    setDeletingId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    if (removedWasHidden && hiddenCount <= 1 && filter === 'sembunyi') {
      setFilter('semua');
    }
    setNotice('Ucapan dihapus.');
    await onChanged();
  };

  return (
    <>
      <h1>Ucapan</h1>
      <p className="prt-lead">
        {visibleCount} ucapan tampil di undangan
        {hiddenCount > 0 ? ` · ${hiddenCount} disembunyikan` : ''}
      </p>

      {hiddenCount > 0 ? (
        <div className="prt-seg" role="group" aria-label="Saring ucapan" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            aria-pressed={filter === 'semua'}
            onClick={() => setFilter('semua')}
          >
            Semua <b>{wishes.length}</b>
          </button>
          <button
            type="button"
            aria-pressed={filter === 'tampil'}
            onClick={() => setFilter('tampil')}
          >
            Tampil <b>{visibleCount}</b>
          </button>
          <button
            type="button"
            aria-pressed={filter === 'sembunyi'}
            onClick={() => setFilter('sembunyi')}
          >
            Disembunyikan <b>{hiddenCount}</b>
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="ca-error" style={{ marginBottom: '0.8rem' }}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="ca-success" style={{ marginBottom: '0.8rem' }}>
          {notice}
        </p>
      ) : null}

      {wishes.length === 0 ? (
        <div className="prt-ks">
          <b>Belum ada ucapan</b>
          <p>Doa dan ucapan dari tamu akan tampil di sini setelah undangan dibagikan.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="prt-none">Tidak ada ucapan pada filter ini.</p>
      ) : (
        <div>
          {shown.map((w) => {
            const isHidden = Boolean(w.hiddenAt);
            return (
              <article
                key={w.id}
                className={`prt-wish${isHidden ? ' prt-wish--hidden' : ''}`}
              >
                <p className="prt-serif">“{w.message}”</p>
                <div className="prt-wish__meta">
                  <span className="prt-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {w.name}
                    {formatDate(w.createdAt) ? ` · ${formatDate(w.createdAt)}` : ''}
                    {isHidden ? (
                      <span className="prt-st prt-st--mt">Disembunyikan</span>
                    ) : null}
                  </span>
                  {!event.readOnly ? (
                    <div className="prt-row-actions">
                      <button
                        type="button"
                        className="prt-mini-btn"
                        disabled={busyId === w.id}
                        onClick={() => void toggleVisibility(w)}
                      >
                        {isHidden ? 'Tampilkan' : 'Sembunyikan'}
                      </button>
                      {deletingId === w.id ? (
                        <button
                          type="button"
                          className="prt-mini-btn prt-mini-btn--danger"
                          disabled={busyId === w.id}
                          onClick={() => void remove(w.id)}
                          onBlur={() => setDeletingId(null)}
                        >
                          Yakin hapus?
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="prt-mini-btn"
                          onClick={() => setDeletingId(w.id)}
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
