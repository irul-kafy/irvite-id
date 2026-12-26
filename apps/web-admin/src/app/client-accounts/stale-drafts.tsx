'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { buildStaleDraftWhatsApp, requestClientAccounts, shortDate, type StaleDraft } from './client-accounts';

/** Drafts nobody touched for half a year: a reason to ask, never deleted by itself. */
export function StaleDrafts() {
  const [drafts, setDrafts] = useState<StaleDraft[] | null>(null);
  useEffect(() => {
    let active = true;
    void requestClientAccounts<{ data: StaleDraft[] }>('/stale-drafts').then((answer) => {
      if (active && answer.ok) setDrafts(answer.data.data);
    });
    return () => {
      active = false;
    };
  }, []);
  // The list above already says so when the server cannot be reached.
  if (!drafts || drafts.length === 0) return null;

  return (
    <section className="staff-table-card" style={{ marginTop: '1.5rem' }} aria-labelledby="stale-drafts">
      <div style={{ padding: '1rem' }}>
        <h2 id="stale-drafts" style={{ margin: 0, fontSize: '1.05rem' }}>
          Draft lama ({drafts.length})
        </h2>
        <p className="form-hint" style={{ margin: '0.25rem 0 0' }}>
          Tidak disentuh klien selama 6 bulan. Tanyakan dulu ke klien sebelum menghapusnya.
        </p>
      </div>
      <div className="staff-table-wrapper">
        <table className="staff-table">
          <thead>
            <tr>
              <th>Undangan</th>
              <th>Klien</th>
              <th>Terakhir diubah</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {drafts.map(({ id, title, updatedAt, clientAccount }) => {
              const chat = buildStaleDraftWhatsApp(clientAccount.phone, clientAccount.name, title);
              return (
                <tr key={id}>
                  <td>
                    <Link href={`/events/${id}`} style={{ fontWeight: 600, color: 'var(--admin-accent)' }}>
                      {title}
                    </Link>
                  </td>
                  <td>{clientAccount.name}</td>
                  <td>{shortDate(updatedAt)}</td>
                  <td>
                    {chat ? (
                      <a href={chat} target="_blank" rel="noopener noreferrer" className="btn-sm-action">
                        Tanya lewat WhatsApp
                      </a>
                    ) : (
                      'Tanpa nomor'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
