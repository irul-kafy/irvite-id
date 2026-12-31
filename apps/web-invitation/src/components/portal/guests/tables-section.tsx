'use client';

import React, { useMemo, useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';
import {
  formatMealRecapText,
  groupGuestsByTable,
  summarizeMealChoices,
  type PortalGuestItem,
} from './guests-model';

const DEFAULT_SEATS = 10;
const MAX_MEAL_OPTIONS = 20;
const QUICK_MENU_SUGGESTIONS = ['Ayam', 'Daging', 'Ikan', 'Vegetarian'];

/**
 * Optional tables & meal menu view (Tahap 5.2).
 * Uses Guest.tableNumber, Event.mealOptions, and Invitation.mealChoice.
 */
export function TablesSection({
  event,
  guests,
  mealOptions = [],
  onChanged,
  onSignedOut,
}: {
  event: PortalEvent;
  guests: PortalGuestItem[];
  mealOptions?: string[];
  onChanged: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const [selectedGuestId, setSelectedGuestId] = useState('');
  const [tableInput, setTableInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newMenu, setNewMenu] = useState('');
  const [menuBusy, setMenuBusy] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const [mealGuestId, setMealGuestId] = useState('');
  const [mealInput, setMealInput] = useState('');
  const [mealAssignBusy, setMealAssignBusy] = useState(false);
  const [copiedRecap, setCopiedRecap] = useState(false);

  const personalGuests = useMemo(
    () => guests.filter((g) => g.kind !== 'GROUP'),
    [guests],
  );
  const tables = useMemo(() => groupGuestsByTable(personalGuests), [personalGuests]);
  const totalSeatedPax = tables.reduce((s, t) => s + t.expectedPax, 0);
  const mealSummary = useMemo(
    () => summarizeMealChoices(guests, mealOptions),
    [guests, mealOptions],
  );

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

  const saveMealOptions = async (nextOptions: string[], successMessage: string) => {
    setMenuBusy(true);
    setMenuError(null);
    setMenuNotice(null);
    const answer = await sendToPortal<{ mealOptions: string[] }>(
      `${event.id}/meal-options`,
      {
        method: 'PATCH',
        body: { mealOptions: nextOptions },
      },
    );
    setMenuBusy(false);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setMenuError(answer.message);
      return false;
    }
    setMenuNotice(successMessage);
    await onChanged();
    return true;
  };

  const addMealOption = async (rawName: string) => {
    const clean = rawName.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    if (mealOptions.length >= MAX_MEAL_OPTIONS) {
      setMenuError(`Maksimal ${MAX_MEAL_OPTIONS} pilihan menu per acara.`);
      return;
    }
    if (mealOptions.some((m) => m.toLowerCase() === clean.toLowerCase())) {
      setMenuError('Menu tersebut sudah ada di daftar.');
      return;
    }
    const ok = await saveMealOptions([...mealOptions, clean], `Menu "${clean}" ditambahkan.`);
    if (ok) setNewMenu('');
  };

  const removeMealOption = async (optionToRemove: string) => {
    const next = mealOptions.filter((m) => m !== optionToRemove);
    await saveMealOptions(next, `Menu "${optionToRemove}" dihapus.`);
  };

  const assignMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealGuestId) return;
    setMealAssignBusy(true);
    setMenuError(null);
    setMenuNotice(null);
    const answer = await sendToPortal(`${event.id}/guests/${mealGuestId}`, {
      method: 'PATCH',
      body: { mealChoice: mealInput || null },
    });
    setMealAssignBusy(false);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setMenuError(answer.message);
      return;
    }
    setMenuNotice('Pilihan menu tamu disimpan.');
    await onChanged();
  };

  const copyRecap = async () => {
    try {
      await navigator.clipboard.writeText(
        formatMealRecapText(event.title, mealSummary),
      );
      setCopiedRecap(true);
      setMenuNotice('Rekap menu disalin ke papan klip.');
      setTimeout(() => setCopiedRecap(false), 2500);
    } catch {
      setMenuError('Gagal menyalin rekap. Silakan coba lagi.');
    }
  };

  const hasMenuGroups = mealSummary.groups.length > 0;

  return (
    <>
      <h1>Meja &amp; menu</h1>
      <p className="prt-lead">
        Boleh dilewati. {totalSeatedPax} orang di {tables.length} meja
        {mealOptions.length > 0 ? ` · ${mealOptions.length} pilihan menu` : ''}.
      </p>

      <div className="prt-mh2">
        <h3>Meja</h3>
      </div>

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

      {!event.readOnly && personalGuests.length > 0 ? (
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
                  const found = personalGuests.find((g) => g.id === id);
                  setTableInput(found?.tableNumber ?? '');
                }}
              >
                <option value="">Pilih tamu…</option>
                {personalGuests.map((g) => (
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

      <div className="prt-mh2">
        <h3>Pilihan menu</h3>
        {mealOptions.length > 0 && mealSummary.totalSelectedPax > 0 ? (
          <button type="button" className="prt-btn" onClick={() => void copyRecap()}>
            {copiedRecap ? 'Tersalin' : 'Salin rekap'}
          </button>
        ) : null}
      </div>

      {!event.readOnly ? (
        <form
          className="prt-menu-add"
          onSubmit={(e) => {
            e.preventDefault();
            void addMealOption(newMenu);
          }}
        >
          <input
            value={newMenu}
            maxLength={60}
            placeholder="Contoh: Paket Ayam, Daging, Vegetarian"
            aria-label="Nama menu baru"
            onChange={(e) => setNewMenu(e.target.value)}
            disabled={menuBusy || mealOptions.length >= MAX_MEAL_OPTIONS}
          />
          <button
            type="submit"
            className="prt-btn prt-btn--p"
            disabled={
              menuBusy ||
              !newMenu.trim() ||
              mealOptions.length >= MAX_MEAL_OPTIONS
            }
          >
            {menuBusy ? 'Menyimpan…' : '+ Tambah menu'}
          </button>
        </form>
      ) : null}

      {!event.readOnly && mealOptions.length === 0 ? (
        <div className="prt-menu-quick" aria-label="Saran menu cepat">
          <span>Tambah cepat:</span>
          {QUICK_MENU_SUGGESTIONS.map((item) => (
            <button
              key={item}
              type="button"
              className="prt-mini-btn"
              disabled={menuBusy}
              onClick={() => void addMealOption(item)}
            >
              + {item}
            </button>
          ))}
        </div>
      ) : null}

      {menuError ? (
        <p role="alert" className="ca-error" style={{ marginTop: '0.6rem' }}>
          {menuError}
        </p>
      ) : null}
      {menuNotice ? (
        <p role="status" className="ca-success" style={{ marginTop: '0.6rem' }}>
          {menuNotice}
        </p>
      ) : null}

      {!hasMenuGroups ? (
        <p className="prt-muted" style={{ marginTop: '0.8rem' }}>
          Belum ada menu. Kalau diisi, misalnya Ayam, Daging, atau Vegetarian, tamu bisa memilihnya saat menjawab hadir.
        </p>
      ) : (
        <>
          <div className="prt-menu-grid">
            {mealSummary.groups.map((group) => (
              <div key={group.option} className="prt-menu-card">
                <div className="prt-menu-card__head">
                  <div>
                    <b>
                      {group.option}
                      {group.isRemoved ? ' (menu lama)' : ''}
                    </b>
                    <small>
                      {group.paxCount} porsi · {group.guestCount} undangan
                    </small>
                  </div>
                  {!event.readOnly && !group.isRemoved ? (
                    <button
                      type="button"
                      className="prt-menu-del"
                      aria-label={`Hapus menu ${group.option}`}
                      disabled={menuBusy}
                      onClick={() => void removeMealOption(group.option)}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
                <span className="prt-menu-card__guests">
                  {group.guests.length > 0
                    ? group.guests.map((g) => g.name).join(', ')
                    : 'Belum ada tamu yang memilih menu ini.'}
                </span>
              </div>
            ))}
          </div>
          <p className="prt-muted" style={{ marginTop: '0.9rem' }}>
            Total pilihan menu: {mealSummary.totalSelectedPax} porsi dari{' '}
            {mealSummary.totalSelectedGuests} undangan.
            {mealSummary.unselectedAttendingGuests > 0
              ? ` ${mealSummary.unselectedAttendingGuests} undangan yang hadir (${mealSummary.unselectedAttendingPax} orang) belum memilih menu.`
              : ''}
          </p>
        </>
      )}

      {!event.readOnly && personalGuests.length > 0 && mealOptions.length > 0 ? (
        <form
          className="prt-guest-form"
          onSubmit={(e) => void assignMeal(e)}
          style={{ marginTop: '1.25rem' }}
        >
          <h3>Atur pilihan menu tamu</h3>
          <div className="prt-guest-form__grid">
            <label className="ca-field">
              <span>Pilih tamu</span>
              <select
                value={mealGuestId}
                onChange={(e) => {
                  const id = e.target.value;
                  setMealGuestId(id);
                  const found = personalGuests.find((g) => g.id === id);
                  const current = found?.invitation?.mealChoice ?? '';
                  setMealInput(mealOptions.includes(current) ? current : '');
                }}
              >
                <option value="">Pilih tamu…</option>
                {personalGuests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.invitation?.mealChoice ? ` (${g.invitation.mealChoice})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="ca-field">
              <span>Pilihan menu (kosongkan untuk melepas)</span>
              <select
                value={mealInput}
                onChange={(e) => setMealInput(e.target.value)}
              >
                <option value="">Belum memilih menu</option>
                {mealOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div style={{ marginTop: '0.9rem' }}>
            <button
              type="submit"
              className="prt-btn prt-btn--p"
              disabled={mealAssignBusy || !mealGuestId}
            >
              {mealAssignBusy ? 'Menyimpan…' : 'Simpan menu tamu'}
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}
