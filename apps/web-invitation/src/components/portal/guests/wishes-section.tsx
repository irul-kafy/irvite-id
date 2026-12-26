'use client';

import React, { useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';
import type { PortalWishItem } from './guests-model';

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
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (wishId: string) => {
    setBusyId(wishId);
    setError(null);
    const answer = await sendToPortal(`${event.id}/wishes/${wishId}`, { method: 'DELETE' });
    setBusyId(null);
    setDeletingId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    await onChanged();
  };

  return (
    <>
      <h1>Ucapan</h1>
      <p className="prt-lead">{wishes.length} ucapan dari tamu</p>

      {error ? (
        <p role="alert" className="ca-error" style={{ marginBottom: '0.8rem' }}>
          {error}
        </p>
      ) : null}

      {wishes.length === 0 ? (
        <div className="prt-ks">
          <b>Belum ada ucapan</b>
          <p>Doa dan ucapan dari tamu akan tampil di sini setelah undangan dibagikan.</p>
        </div>
      ) : (
        <div>
          {wishes.map((w) => (
            <article key={w.id} className="prt-wish">
              <p className="prt-serif">“{w.message}”</p>
              <div className="prt-wish__meta">
                <span className="prt-muted">
                  {w.name}
                  {formatDate(w.createdAt) ? ` · ${formatDate(w.createdAt)}` : ''}
                </span>
                {!event.readOnly ? (
                  deletingId === w.id ? (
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
                  )
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
