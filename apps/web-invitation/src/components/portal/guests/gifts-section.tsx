'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { sendToPortal, type PortalEvent } from '../portal-api';
import { portalHome } from '../portal-menu';
import {
  filterGiftNotes,
  formatGiftRecapText,
  formatRupiah,
  GIFT_NOTE_KINDS,
  giftKindLabel,
  summarizeGiftNotes,
  type GiftNoteFilter,
  type GiftNoteKind,
  type PortalGiftNoteItem,
  type PortalGiftNotesResponse,
} from './guests-model';

interface GiftFormState {
  id: string | null;
  senderName: string;
  kind: GiftNoteKind;
  amount: string;
  itemName: string;
  notes: string;
  thanked: boolean;
}

const EMPTY_FORM: GiftFormState = {
  id: null,
  senderName: '',
  kind: 'TRANSFER',
  amount: '',
  itemName: '',
  notes: '',
  thanked: false,
};

function parseAmountInput(raw: string): number | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

/**
 * Private gift notes section (Tahap 5.3).
 * Never exposed to public invitation guests.
 */
export function GiftsSection({
  event,
  initialData,
  onChanged,
  onSignedOut,
}: {
  event: PortalEvent;
  initialData?: PortalGiftNotesResponse | null;
  onChanged: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const [items, setItems] = useState<PortalGiftNoteItem[]>(initialData?.items ?? []);
  const [loading, setLoading] = useState(!initialData);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GiftNoteFilter>('semua');
  const [form, setForm] = useState<GiftFormState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedRecap, setCopiedRecap] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    const answer = await sendToPortal<PortalGiftNotesResponse>(
      `${event.id}/gift-notes`,
    );
    setLoading(false);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setLoadError(answer.message);
      return;
    }
    setItems(answer.data.items);
  }, [event.id, onSignedOut]);

  useEffect(() => {
    if (initialData) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [initialData, load]);

  const summary = useMemo(() => summarizeGiftNotes(items), [items]);
  const filtered = useMemo(
    () => filterGiftNotes(items, query, filter),
    [items, query, filter],
  );

  const saveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const cleanSender = form.senderName.trim();
    if (!cleanSender) {
      setError('Nama pengirim wajib diisi.');
      return;
    }
    const cleanItem = form.itemName.trim();
    if (form.kind === 'ITEM' && !cleanItem) {
      setError('Nama barang hadiah wajib diisi.');
      return;
    }
    const parsedAmount = parseAmountInput(form.amount);
    const body = {
      senderName: cleanSender,
      kind: form.kind,
      amount: form.kind === 'ITEM' && !form.amount.trim() ? null : parsedAmount,
      itemName: cleanItem || null,
      notes: form.notes.trim() || null,
      thanked: form.thanked,
    };

    setBusyId(form.id ?? 'new');
    setError(null);
    setNotice(null);
    const answer = form.id
      ? await sendToPortal<PortalGiftNoteItem>(
          `${event.id}/gift-notes/${form.id}`,
          { method: 'PATCH', body },
        )
      : await sendToPortal<PortalGiftNoteItem>(`${event.id}/gift-notes`, {
          method: 'POST',
          body,
        });
    setBusyId(null);

    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setForm(null);
    setNotice(form.id ? 'Catatan hadiah diperbarui.' : 'Catatan hadiah ditambahkan.');
    await Promise.all([load(), onChanged()]);
  };

  const toggleThanked = async (item: PortalGiftNoteItem) => {
    setBusyId(item.id);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal<PortalGiftNoteItem>(
      `${event.id}/gift-notes/${item.id}`,
      { method: 'PATCH', body: { thanked: !item.thankedAt } },
    );
    setBusyId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setNotice(
      !item.thankedAt
        ? `Ditandai sudah terima kasih ke ${item.senderName}.`
        : `Tanda terima kasih untuk ${item.senderName} dibatalkan.`,
    );
    await Promise.all([load(), onChanged()]);
  };

  const removeNote = async (giftNoteId: string) => {
    setBusyId(giftNoteId);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal(`${event.id}/gift-notes/${giftNoteId}`, {
      method: 'DELETE',
    });
    setBusyId(null);
    setDeletingId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setNotice('Catatan hadiah dihapus.');
    await Promise.all([load(), onChanged()]);
  };

  const copyRecap = async () => {
    try {
      await navigator.clipboard.writeText(
        formatGiftRecapText(event.title, items, summary),
      );
      setCopiedRecap(true);
      setNotice('Rekap catatan hadiah disalin.');
      setTimeout(() => setCopiedRecap(false), 2500);
    } catch {
      setError('Gagal menyalin rekap. Silakan coba lagi.');
    }
  };

  return (
    <>
      <div className="prt-mh2" style={{ marginTop: 0 }}>
        <h1>Hadiah</h1>
        <div className="prt-r">
          {items.length > 0 ? (
            <button
              type="button"
              className="prt-btn"
              onClick={() => void copyRecap()}
            >
              {copiedRecap ? 'Tersalin' : 'Salin rekap'}
            </button>
          ) : null}
          {!event.readOnly ? (
            <button
              type="button"
              className="prt-btn prt-btn--p"
              onClick={() => {
                setError(null);
                setForm({ ...EMPTY_FORM });
              }}
            >
              + Catat hadiah
            </button>
          ) : null}
        </div>
      </div>

      <p className="prt-lead">Catatan pribadi Anda. Tamu tidak melihatnya.</p>

      {event.readOnly ? (
        <p className="pt-notice" role="status" style={{ marginBottom: '1rem' }}>
          Masa aktif undangan sudah habis. Catatan hadiah hanya bisa dilihat.
        </p>
      ) : null}

      {loading ? (
        <p role="status" className="prt-muted">
          Memuat catatan hadiah…
        </p>
      ) : loadError ? (
        <div className="prt-ks" role="alert">
          <b>Catatan hadiah belum bisa dimuat</b>
          <p>{loadError}</p>
          <button
            type="button"
            className="prt-btn"
            style={{ marginTop: '0.8rem' }}
            onClick={() => {
              setLoading(true);
              void load();
            }}
          >
            Coba lagi
          </button>
        </div>
      ) : (
        <>
          {items.length > 0 ? (
            <div className="prt-gift-summary">
              <div className="prt-gift-stat">
                <small>Total uang masuk</small>
                <b className="prt-serif">{formatRupiah(summary.totalAmount)}</b>
                <span>
                  Transfer {formatRupiah(summary.transferAmount)} · Tunai{' '}
                  {formatRupiah(summary.cashAmount)}
                </span>
              </div>
              <div className="prt-gift-stat">
                <small>Kado barang</small>
                <b className="prt-serif">{summary.itemCount} barang</b>
                <span>dari {summary.totalNotes} catatan</span>
              </div>
              <div className="prt-gift-stat">
                <small>Terima kasih</small>
                <b className="prt-serif">
                  {summary.thankedCount}/{summary.totalNotes}
                </b>
                <span>sudah diucapkan</span>
              </div>
            </div>
          ) : null}

          {form && !event.readOnly ? (
            <form
              className="prt-guest-form"
              onSubmit={(e) => void saveForm(e)}
            >
              <h3>{form.id ? 'Ubah catatan hadiah' : 'Catat hadiah baru'}</h3>
              <div className="prt-guest-form__grid">
                <label className="ca-field">
                  <span>Nama pengirim</span>
                  <input
                    value={form.senderName}
                    maxLength={120}
                    placeholder="Contoh: Budi Santoso"
                    onChange={(e) =>
                      setForm({ ...form, senderName: e.target.value })
                    }
                    required
                  />
                </label>
                <label className="ca-field">
                  <span>Jenis hadiah</span>
                  <select
                    value={form.kind}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        kind: e.target.value as GiftNoteKind,
                      })
                    }
                  >
                    {GIFT_NOTE_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ca-field">
                  <span>
                    {form.kind === 'ITEM'
                      ? 'Perkiraan nominal (opsional)'
                      : 'Nominal (Rp)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.amount}
                    placeholder="Contoh: 500000"
                    onChange={(e) =>
                      setForm({
                        ...form,
                        amount: e.target.value.replace(/[^\d.]/g, ''),
                      })
                    }
                  />
                </label>
                <label className="ca-field">
                  <span>
                    {form.kind === 'ITEM'
                      ? 'Nama barang'
                      : 'Keterangan barang (opsional)'}
                  </span>
                  <input
                    value={form.itemName}
                    maxLength={160}
                    placeholder="Contoh: Set peralatan makan"
                    onChange={(e) =>
                      setForm({ ...form, itemName: e.target.value })
                    }
                    required={form.kind === 'ITEM'}
                  />
                </label>
                <label className="ca-field" style={{ gridColumn: '1 / -1' }}>
                  <span>Catatan (opsional)</span>
                  <input
                    value={form.notes}
                    maxLength={500}
                    placeholder="Contoh: Titip lewat tante, transfer BCA"
                    onChange={(e) =>
                      setForm({ ...form, notes: e.target.value })
                    }
                  />
                </label>
              </div>
              <label className="prt-gift-check">
                <input
                  type="checkbox"
                  checked={form.thanked}
                  onChange={(e) =>
                    setForm({ ...form, thanked: e.target.checked })
                  }
                />
                <span>Sudah ucapkan terima kasih</span>
              </label>
              <div className="prt-ha" style={{ marginTop: '1rem' }}>
                <button
                  type="submit"
                  className="prt-btn prt-btn--p"
                  disabled={busyId !== null}
                >
                  {busyId !== null ? 'Menyimpan…' : 'Simpan catatan'}
                </button>
                <button
                  type="button"
                  className="prt-btn"
                  onClick={() => setForm(null)}
                >
                  Batal
                </button>
              </div>
            </form>
          ) : null}

          {error ? (
            <p role="alert" className="ca-error" style={{ marginTop: '0.8rem' }}>
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="ca-success" style={{ marginTop: '0.8rem' }}>
              {notice}
            </p>
          ) : null}

          {items.length > 0 ? (
            <div className="prt-tools">
              <label className="prt-srch">
                <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" />
                </svg>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari pengirim, barang, atau catatan"
                  aria-label="Cari catatan hadiah"
                />
              </label>
              <select
                value={filter}
                aria-label="Saring catatan hadiah"
                onChange={(e) => setFilter(e.target.value as GiftNoteFilter)}
              >
                <option value="semua">Semua hadiah</option>
                <option value="TRANSFER">Transfer</option>
                <option value="CASH">Tunai</option>
                <option value="ITEM">Barang</option>
                <option value="belum-terima-kasih">Belum terima kasih</option>
              </select>
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className="prt-ks">
              <b>Belum ada catatan</b>
              <p>
                Catat pengirim dan hadiahnya supaya mudah saat mengucapkan terima kasih.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <p className="prt-none">
              Tidak ada catatan hadiah yang cocok. Ubah kata pencarian atau pilihannya.
            </p>
          ) : (
            <div className="prt-gift-list">
              {filtered.map((item) => {
                const valueText =
                  item.kind === 'ITEM'
                    ? item.itemName || 'Barang'
                    : item.amount !== null
                      ? formatRupiah(item.amount)
                      : 'Nominal belum diisi';
                return (
                  <article key={item.id} className="prt-gift-card">
                    <div className="prt-gift-card__main">
                      <div className="prt-gift-card__title">
                        <b>{item.senderName}</b>
                        <span className="prt-st">{giftKindLabel(item.kind)}</span>
                        {item.thankedAt ? (
                          <span className="prt-st prt-st--ok">
                            Sudah terima kasih
                          </span>
                        ) : (
                          <span className="prt-st prt-st--mt">
                            Belum terima kasih
                          </span>
                        )}
                      </div>
                      <strong className="prt-gift-card__value">{valueText}</strong>
                      {item.kind === 'ITEM' && item.amount !== null ? (
                        <small className="prt-muted">
                          Perkiraan {formatRupiah(item.amount)}
                        </small>
                      ) : null}
                      {item.kind !== 'ITEM' && item.itemName ? (
                        <small className="prt-muted">{item.itemName}</small>
                      ) : null}
                      {item.notes ? (
                        <p className="prt-gift-card__notes">{item.notes}</p>
                      ) : null}
                    </div>
                    {!event.readOnly ? (
                      <div className="prt-row-actions">
                        <button
                          type="button"
                          className="prt-mini-btn"
                          disabled={busyId === item.id}
                          onClick={() => void toggleThanked(item)}
                        >
                          {item.thankedAt
                            ? 'Batal terima kasih'
                            : 'Terima kasih'}
                        </button>
                        <button
                          type="button"
                          className="prt-mini-btn"
                          onClick={() => {
                            setError(null);
                            setForm({
                              id: item.id,
                              senderName: item.senderName,
                              kind: item.kind,
                              amount:
                                item.amount !== null ? String(item.amount) : '',
                              itemName: item.itemName ?? '',
                              notes: item.notes ?? '',
                              thanked: Boolean(item.thankedAt),
                            });
                          }}
                        >
                          Ubah
                        </button>
                        {deletingId === item.id ? (
                          <button
                            type="button"
                            className="prt-mini-btn prt-mini-btn--danger"
                            disabled={busyId === item.id}
                            onClick={() => void removeNote(item.id)}
                            onBlur={() => setDeletingId(null)}
                          >
                            Yakin hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="prt-mini-btn"
                            onClick={() => setDeletingId(item.id)}
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <p className="prt-muted" style={{ marginTop: '1.25rem' }}>
        Rekening untuk hadiah diatur di{' '}
        <Link
          href={`${portalHome(event.id)}/data?bagian=hadiah`}
          className="prt-link"
        >
          Isi, bagian Hadiah
        </Link>
        .
      </p>
    </>
  );
}
