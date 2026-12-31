'use client';

import React, { useMemo, useState } from 'react';
import {
  buildWhatsAppShareUrl,
  DEFAULT_GUEST_WA_TEMPLATE,
  renderGuestMessageTemplate,
} from '@/utils/whatsapp-share';
import { sendToPortal, type PortalEvent } from '../portal-api';
import {
  filterGuests,
  GUEST_CATEGORIES,
  guestCategoryLabel,
  rsvpLabel,
  summarizeGroupMembers,
  type GuestFilter,
  type PortalGuestItem,
} from './guests-model';

const PAGE_SIZE = 50;

interface GuestFormState {
  id: string | null;
  name: string;
  phoneNumber: string;
  category: string;
  maxPax: string;
  tableNumber: string;
  customGreeting: string;
  mealChoice: string;
}

const EMPTY_FORM: GuestFormState = {
  id: null,
  name: '',
  phoneNumber: '',
  category: 'REGULAR',
  maxPax: '2',
  tableNumber: '',
  customGreeting: '',
  mealChoice: '',
};

export function GuestListSection({
  event,
  guests,
  mealOptions = [],
  guestMessageTemplate = null,
  onOpenImport,
  onChanged,
  onSignedOut,
}: {
  event: PortalEvent;
  guests: PortalGuestItem[];
  mealOptions?: string[];
  guestMessageTemplate?: string | null;
  onOpenImport: () => void;
  onChanged: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GuestFilter>('semua');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<GuestFormState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplDraft, setTplDraft] = useState(
    guestMessageTemplate || DEFAULT_GUEST_WA_TEMPLATE,
  );
  const [tplBusy, setTplBusy] = useState(false);

  const filtered = useMemo(() => filterGuests(guests, query, filter), [guests, query, filter]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const yesCount = guests.reduce((sum, g) => {
    if (g.kind === 'GROUP') {
      return sum + summarizeGroupMembers(g.groupMembers ?? []).yesCount;
    }
    return sum + (g.invitation?.status === 'RSVP_YES' ? 1 : 0);
  }, 0);
  const noCount = guests.reduce((sum, g) => {
    if (g.kind === 'GROUP') {
      return sum + summarizeGroupMembers(g.groupMembers ?? []).noCount;
    }
    return sum + (g.invitation?.status === 'RSVP_NO' ? 1 : 0);
  }, 0);
  const pendingCount = guests.reduce((sum, g) => {
    if (g.kind === 'GROUP') {
      return sum + ((g.groupMembers ?? []).length === 0 ? 1 : 0);
    }
    const status = g.invitation?.status;
    return sum + (status === 'RSVP_YES' || status === 'RSVP_NO' ? 0 : 1);
  }, 0);
  const totalPax = guests.reduce((sum, g) => {
    if (g.kind === 'GROUP') {
      const gs = summarizeGroupMembers(g.groupMembers ?? []);
      return sum + (gs.yesPax > 0 ? gs.yesPax : 0);
    }
    return sum + (g.maxPax || 1);
  }, 0);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const saveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const cleanName = form.name.trim();
    if (!cleanName) {
      setError('Nama tamu wajib diisi.');
      return;
    }
    const maxPax = Math.min(20, Math.max(1, Number.parseInt(form.maxPax, 10) || 1));
    const body: Record<string, unknown> = {
      name: cleanName,
      phoneNumber: form.phoneNumber.trim() || null,
      category: form.category,
      maxPax,
      tableNumber: form.tableNumber.trim() || null,
      customGreeting: form.customGreeting.trim() || null,
      ...(form.id && mealOptions.length > 0
        ? { mealChoice: form.mealChoice || null }
        : {}),
    };

    setBusyId(form.id ?? 'new');
    setError(null);
    setNotice(null);
    const answer = form.id
      ? await sendToPortal(`${event.id}/guests/${form.id}`, { method: 'PATCH', body })
      : await sendToPortal(`${event.id}/guests`, { method: 'POST', body });
    setBusyId(null);

    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setForm(null);
    setNotice(form.id ? 'Data tamu diperbarui.' : 'Tamu ditambahkan.');
    await onChanged();
  };

  const removeGuest = async (guestId: string) => {
    setBusyId(guestId);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal(`${event.id}/guests/${guestId}`, { method: 'DELETE' });
    setBusyId(null);
    setDeletingId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setNotice('Tamu dihapus.');
    await onChanged();
  };

  const sendWa = async (guest: PortalGuestItem) => {
    const inviteUrl = guest.invitation?.uniqueCode
      ? `${origin}/i/${guest.invitation.uniqueCode}`
      : `${origin}/e/${event.slug}`;
    const url = buildWhatsAppShareUrl(
      guest.name,
      event.title,
      inviteUrl,
      guest.phoneNumber,
      guest.customGreeting,
      guestMessageTemplate,
    );
    window.open(url, '_blank', 'noopener,noreferrer');

    if (!event.readOnly && !guest.isWaSent) {
      const answer = await sendToPortal(`${event.id}/guests/${guest.id}/wa-status`, {
        method: 'POST',
        body: { isSent: true },
      });
      if (answer.ok) await onChanged();
      else if (answer.signedOut) onSignedOut();
    }
  };

  const saveTemplate = async (nextTemplate: string | null) => {
    setTplBusy(true);
    setError(null);
    setNotice(null);
    const answer = await sendToPortal<{ guestMessageTemplate: string | null }>(
      `${event.id}/message-template`,
      { method: 'PATCH', body: { template: nextTemplate } },
    );
    setTplBusy(false);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setTplDraft(answer.data.guestMessageTemplate || DEFAULT_GUEST_WA_TEMPLATE);
    setNotice(
      answer.data.guestMessageTemplate
        ? 'Template pesan WA disimpan.'
        : 'Template pesan WA dikembalikan ke bawaan.',
    );
    await onChanged();
  };

  const sampleGuestName = guests[0]?.name || 'Budi Santoso';
  const sampleUrl = `${origin || 'https://irvite.id'}/e/${event.slug}`;
  const previewMessage = renderGuestMessageTemplate(
    tplDraft.trim() || DEFAULT_GUEST_WA_TEMPLATE,
    {
      guestName: sampleGuestName,
      eventTitle: event.title,
      canonicalUrl: sampleUrl,
    },
  );

  return (
    <>
      <div className="prt-gh">
        <div>
          <h1>Daftar tamu</h1>
          <p className="prt-muted">
            {guests.length} undangan untuk {totalPax} orang
          </p>
        </div>
        <div className="prt-r">
          {!event.readOnly ? (
            <button
              type="button"
              className="prt-btn"
              onClick={() => {
                setError(null);
                setTplDraft(guestMessageTemplate || DEFAULT_GUEST_WA_TEMPLATE);
                setTplOpen((open) => !open);
              }}
            >
              Ubah pesan WA
            </button>
          ) : null}
          {!event.readOnly ? (
            <button type="button" className="prt-btn" onClick={onOpenImport}>
              Impor
            </button>
          ) : null}
          <a
            href={`/api/client/events/${encodeURIComponent(event.id)}/guests/export?format=xlsx`}
            className="prt-btn"
          >
            Ekspor
          </a>
          {!event.readOnly ? (
            <button
              type="button"
              className="prt-btn prt-btn--p"
              onClick={() => {
                setError(null);
                setForm({ ...EMPTY_FORM });
              }}
            >
              Tambah manual
            </button>
          ) : null}
        </div>
      </div>

      {event.readOnly ? (
        <p className="pt-notice" role="status" style={{ marginTop: '1rem' }}>
          Masa aktif undangan sudah habis. Daftar tamu hanya bisa dilihat dan diekspor.
        </p>
      ) : null}

      {tplOpen && !event.readOnly ? (
        <section className="prt-guest-form" aria-label="Ubah template pesan WA">
          <h3>Ubah pesan WhatsApp</h3>
          <p className="prt-muted" style={{ margin: '0.25rem 0 0.7rem', fontSize: '13.5px' }}>
            Gunakan penanda berikut agar terisi otomatis untuk tiap tamu. Kalau <code>{'{link}'}</code> dihapus, tautan tetap ditambahkan di akhir.
          </p>
          <div className="prt-wa-tpl-chips">
            {['{nama}', '{acara}', '{link}'].map((tag) => (
              <button
                key={tag}
                type="button"
                className="prt-mini-btn"
                onClick={() =>
                  setTplDraft((prev) => `${prev}${prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : ''}${tag}`)
                }
              >
                + {tag}
              </button>
            ))}
          </div>
          <label className="ca-field" style={{ marginTop: '0.6rem' }}>
            <span>Isi pesan undangan</span>
            <textarea
              rows={6}
              maxLength={1000}
              value={tplDraft}
              onChange={(e) => setTplDraft(e.target.value)}
            />
          </label>
          <div className="prt-wa-tpl-preview">
            <small>Pratinjau untuk {sampleGuestName}</small>
            <pre>{previewMessage}</pre>
          </div>
          <div className="prt-ha" style={{ marginTop: '0.9rem' }}>
            <button
              type="button"
              className="prt-btn prt-btn--p"
              disabled={tplBusy}
              onClick={() => void saveTemplate(tplDraft)}
            >
              {tplBusy ? 'Menyimpan…' : 'Simpan pesan WA'}
            </button>
            {guestMessageTemplate ? (
              <button
                type="button"
                className="prt-btn"
                disabled={tplBusy}
                onClick={() => void saveTemplate(null)}
              >
                Kembalikan bawaan
              </button>
            ) : null}
            <button
              type="button"
              className="prt-btn"
              onClick={() => setTplOpen(false)}
            >
              Tutup
            </button>
          </div>
        </section>
      ) : null}

      {form && !event.readOnly ? (
        <form className="prt-guest-form" onSubmit={(e) => void saveForm(e)}>
          <h3>{form.id ? 'Ubah tamu' : 'Tambah tamu'}</h3>
          <div className="prt-guest-form__grid">
            <label className="ca-field">
              <span>Nama tamu</span>
              <input
                value={form.name}
                maxLength={120}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Contoh: Budi Santoso & Keluarga"
                required
              />
            </label>
            <label className="ca-field">
              <span>Nomor WhatsApp (opsional)</span>
              <input
                value={form.phoneNumber}
                onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                placeholder="0812xxxxxxxx"
                inputMode="tel"
              />
            </label>
            <label className="ca-field">
              <span>Kategori</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {GUEST_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="ca-field">
              <span>Jumlah orang</span>
              <input
                type="number"
                min={1}
                max={20}
                value={form.maxPax}
                onChange={(e) => setForm({ ...form, maxPax: e.target.value })}
              />
            </label>
            <label className="ca-field">
              <span>Meja (opsional)</span>
              <input
                value={form.tableNumber}
                maxLength={40}
                onChange={(e) => setForm({ ...form, tableNumber: e.target.value })}
                placeholder="Contoh: A-1"
              />
            </label>
            <label className="ca-field">
              <span>Sapaan khusus (opsional)</span>
              <input
                value={form.customGreeting}
                maxLength={200}
                onChange={(e) => setForm({ ...form, customGreeting: e.target.value })}
                placeholder="Tanpa mengurangi rasa hormat..."
              />
            </label>
            {form.id && mealOptions.length > 0 ? (
              <label className="ca-field">
                <span>Pilihan menu (opsional)</span>
                <select
                  value={form.mealChoice}
                  onChange={(e) => setForm({ ...form, mealChoice: e.target.value })}
                >
                  <option value="">Belum memilih menu</option>
                  {mealOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          <div className="prt-ha" style={{ marginTop: '1rem' }}>
            <button type="submit" className="prt-btn prt-btn--p" disabled={busyId !== null}>
              {busyId !== null ? 'Menyimpan…' : 'Simpan tamu'}
            </button>
            <button type="button" className="prt-btn" onClick={() => setForm(null)}>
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

      {guests.length > 0 ? (
        <div style={{ marginTop: '1.3rem' }}>
          <div
            className="prt-meter"
            role="img"
            aria-label={`${yesCount} hadir, ${noCount} tidak hadir, ${pendingCount} belum menjawab`}
          >
            {yesCount > 0 ? <i className="prt-m1" style={{ flex: yesCount }} /> : null}
            {noCount > 0 ? <i className="prt-m2" style={{ flex: noCount }} /> : null}
            {pendingCount > 0 ? <i className="prt-m3" style={{ flex: pendingCount }} /> : null}
          </div>
          <div className="prt-lg">
            <span style={{ ['--c' as string]: '#2b7a55' }}>{yesCount} hadir</span>
            <span style={{ ['--c' as string]: '#b7584a' }}>{noCount} tidak hadir</span>
            <span style={{ ['--c' as string]: '#c3cfc8' }}>{pendingCount} belum menjawab</span>
          </div>
        </div>
      ) : null}

      <div className="prt-tools">
        <label className="prt-srch">
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" />
          </svg>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama, nomor, atau meja"
            aria-label="Cari tamu"
          />
        </label>
        <select
          value={filter}
          aria-label="Saring tamu"
          onChange={(e) => {
            setFilter(e.target.value as GuestFilter);
            setPage(1);
          }}
        >
          <option value="semua">Semua tamu</option>
          <option value="belum">Belum dikirim</option>
          <option value="hadir">Hadir</option>
          <option value="tidak">Tidak hadir</option>
          <option value="menunggu">Belum menjawab</option>
        </select>
        {event.managePath ? (
          <a href={event.managePath} className="prt-btn" style={{ borderRadius: '8px' }}>
            Alat lainnya
          </a>
        ) : null}
      </div>

      {guests.length === 0 ? (
        <div className="prt-ks">
          <b>Belum ada tamu</b>
          <p>Tambahkan tamu satu per satu atau impor dari file Excel.</p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="prt-none">Tidak ada tamu yang cocok. Ubah kata pencarian atau pilihannya.</p>
      ) : (
        <>
          <table className="prt-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Kategori</th>
                <th>Undangan</th>
                <th>Jawaban</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((g) => {
                const isGroup = g.kind === 'GROUP';
                const grpSummary = isGroup ? summarizeGroupMembers(g.groupMembers ?? []) : null;
                const rsvp = rsvpLabel(g.invitation?.status);
                return (
                  <tr key={g.id}>
                    <td className="prt-guest-name">
                      <b>{g.name}</b>
                      {isGroup ? (
                        <span className="prt-st" style={{ marginLeft: '0.4rem' }}>
                          Grup WA
                        </span>
                      ) : null}
                      <small className="prt-num">{g.phoneNumber || (isGroup ? 'Link grup' : 'Tanpa nomor WA')}</small>
                    </td>
                    <td>
                      {guestCategoryLabel(g.category)}
                      <br />
                      <small>
                        {g.tableNumber ? `Meja ${g.tableNumber} · ` : ''}
                        {g.maxPax} orang
                        {g.invitation?.mealChoice
                          ? ` · Menu: ${g.invitation.mealChoice}`
                          : ''}
                      </small>
                    </td>
                    <td>
                      {g.isWaSent ? (
                        <span className="prt-muted">Sudah dibuka di WA</span>
                      ) : (
                        <span className="prt-st">Belum dikirim</span>
                      )}
                    </td>
                    <td>
                      {isGroup && grpSummary ? (
                        <span className="prt-st prt-st--mt">
                          {grpSummary.totalResponses > 0
                            ? `${grpSummary.yesCount} hadir (${grpSummary.yesPax} org)`
                            : 'Belum ada jawaban'}
                        </span>
                      ) : (
                        <span
                          className={`prt-st${
                            rsvp.tone === 'ok' ? ' prt-st--ok' : rsvp.tone === 'no' ? ' prt-st--no' : ' prt-st--mt'
                          }`}
                        >
                          {rsvp.label}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="prt-row-actions">
                        <button
                          type="button"
                          className="prt-wa"
                          onClick={() => void sendWa(g)}
                        >
                          {g.isWaSent ? 'Kirim lagi' : 'Kirim WA'}
                        </button>
                        {!event.readOnly ? (
                          <>
                            <button
                              type="button"
                              className="prt-mini-btn"
                              onClick={() => {
                                setError(null);
                                setForm({
                                  id: g.id,
                                  name: g.name,
                                  phoneNumber: g.phoneNumber ?? '',
                                  category: g.category || 'REGULAR',
                                  maxPax: String(g.maxPax || 1),
                                  tableNumber: g.tableNumber ?? '',
                                  customGreeting: g.customGreeting ?? '',
                                  mealChoice:
                                    g.invitation?.mealChoice &&
                                    mealOptions.includes(g.invitation.mealChoice)
                                      ? g.invitation.mealChoice
                                      : '',
                                });
                              }}
                            >
                              Ubah
                            </button>
                            {deletingId === g.id ? (
                              <button
                                type="button"
                                className="prt-mini-btn prt-mini-btn--danger"
                                disabled={busyId === g.id}
                                onClick={() => void removeGuest(g.id)}
                                onBlur={() => setDeletingId(null)}
                              >
                                Yakin hapus?
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="prt-mini-btn"
                                onClick={() => setDeletingId(g.id)}
                              >
                                Hapus
                              </button>
                            )}
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {totalPages > 1 ? (
            <div className="prt-pager">
              <button
                type="button"
                className="prt-btn"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </button>
              <span className="prt-muted">
                Halaman {safePage} dari {totalPages}
              </span>
              <button
                type="button"
                className="prt-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
