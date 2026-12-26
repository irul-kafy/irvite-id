'use client';

import React, { useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';
import { groupGuestsByTable, type PortalGuestItem } from './guests-model';

const DEFAULT_SEATS = 10;

/**
 * Optional tables view using the existing Guest.tableNumber field.
 * NO menu makanan (scheduled for Tahap 5).
 */
export function TablesSection({
  event,
  guests,
  onChanged,
  onSignedOut,
}: {
  event: PortalEvent;
  guests: PortalGuestItem[];
  onChanged: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const [selectedGuestId, setSelectedGuestId] = useState('');
  const [tableInput, setTableInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const tables = groupGuestsByTable(guests);
  const totalSeatedPax = tables.reduce((s, t) => s + t.expectedPax, 0);

  const assign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuestId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal(`${event.id}/guests/${selectedGuestId}`, {
      method: 'PATCH',
      body: { tableNumber: tableInput.trim() || null },
    });
    setBusy(false);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setNotice('Nomor meja disimpan.');
    setTableInput('');
    await onChanged();
  };

  return (
    <>
      <h1>Meja</h1>
      <p className="prt-lead">
        Boleh dilewati. {totalSeatedPax} orang di {tables.length} meja.
      </p>

      {tables.length === 0 ? (
        <div className="prt-ks">
          <b>Belum ada nomor meja</b>
          <p>Isi nomor meja tamu dari Daftar tamu atau form di bawah ini jika ingin mengatur tempat duduk.</p>
        </div>
      ) : (
        <div className="prt-mj">
          {tables.map((t) => (
            <div key={t.table} className="prt-mj__card">
              <b>Meja {t.table}</b>
              <small>{t.expectedPax} orang</small>
              <i className="prt-ku" aria-hidden="true">
                {Array.from({ length: DEFAULT_SEATS }, (_, idx) => (
                  <i key={idx} className={idx < t.expectedPax ? 'prt-ku__t' : undefined} />
                ))}
              </i>
              <span>
                {t.guests
                  .map((g) => g.name + (g.invitation?.status === 'RSVP_NO' ? ' (tidak hadir)' : ''))
                  .join(', ')}
              </span>
            </div>
          ))}
        </div>
      )}

      {!event.readOnly && guests.length > 0 ? (
        <form className="prt-guest-form" onSubmit={(e) => void assign(e)} style={{ marginTop: '1.5rem' }}>
          <h3>Atur nomor meja tamu</h3>
          <div className="prt-guest-form__grid">
            <label className="ca-field">
              <span>Pilih tamu</span>
              <select
                value={selectedGuestId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedGuestId(id);
                  const found = guests.find((g) => g.id === id);
                  setTableInput(found?.tableNumber ?? '');
                }}
              >
                <option value="">Pilih tamu…</option>
                {guests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} {g.tableNumber ? `(Meja ${g.tableNumber})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="ca-field">
              <span>Nomor meja (kosongkan untuk melepas)</span>
              <input
                value={tableInput}
                maxLength={40}
                placeholder="Contoh: A-1"
                onChange={(e) => setTableInput(e.target.value)}
              />
            </label>
          </div>
          {error ? (
            <p role="alert" className="ca-error" style={{ marginTop: '0.6rem' }}>
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="ca-success" style={{ marginTop: '0.6rem' }}>
              {notice}
            </p>
          ) : null}
          <div style={{ marginTop: '0.9rem' }}>
            <button type="submit" className="prt-btn prt-btn--p" disabled={busy || !selectedGuestId}>
              {busy ? 'Menyimpan…' : 'Simpan meja'}
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}
