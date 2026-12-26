'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getCanonicalInvitationOrigin } from '@/utils/url';
import {
  buildPasswordResetUrl,
  buildPasswordResetWhatsApp,
  contactLine,
  requestClientAccounts,
  type ClientAccountDetail,
  type ClientAccountItem,
  type ClientAccountPage,
} from './client-accounts';
import '../staff/staff.css';

type Dialog =
  | { kind: 'detail'; account: ClientAccountItem; detail: ClientAccountDetail | null; error?: string }
  | { kind: 'toggle'; account: ClientAccountItem; error?: string }
  | { kind: 'reset'; account: ClientAccountItem; url?: string; error?: string };

type Status = 'all' | 'active' | 'inactive';

const EVENT_STATUS: Record<string, string> = { DRAFT: 'Draft', PUBLISHED: 'Published', ARCHIVED: 'Arsip' };

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span className={`staff-status-badge ${isActive ? 'active' : 'inactive'}`}>
      {isActive ? 'Aktif' : 'Nonaktif'}
    </span>
  );
}

function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState('Salin link');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setLabel('Tersalin');
    } catch {
      setLabel('Gagal, salin manual');
    }
  };
  return (
    <button type="button" className="btn btn-secondary" onClick={() => void copy()}>
      {label}
    </button>
  );
}

export default function ClientAccountsClient() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status>('all');
  const [page, setPage] = useState(1);
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<ClientAccountPage | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '20', status });
    if (search) params.set('search', search);
    void requestClientAccounts<ClientAccountPage>(`?${params}`).then((answer) => {
      if (!active) return;
      if (answer.ok) {
        setResult(answer.data);
        setError('');
      } else if (answer.status === 401) {
        router.push('/login');
      } else {
        setError(answer.status === 403 ? 'Hanya Super Admin yang bisa membuka halaman ini.' : answer.message);
      }
    });
    return () => {
      active = false;
    };
  }, [page, status, search, round, router]);

  // Search once the typing pauses
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  const close = useCallback(() => setDialog(null), []);
  useEffect(() => {
    if (!dialog || busy) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, busy, close]);

  const openDetail = async (account: ClientAccountItem) => {
    setDialog({ kind: 'detail', account, detail: null });
    const answer = await requestClientAccounts<ClientAccountDetail>(`/${account.id}`);
    setDialog((now) =>
      now?.kind === 'detail' && now.account.id === account.id
        ? { ...now, detail: answer.ok ? answer.data : null, error: answer.ok ? undefined : answer.message }
        : now,
    );
  };

  const toggle = async (account: ClientAccountItem) => {
    setBusy(true);
    const answer = await requestClientAccounts(`/${account.id}`, {
      method: 'PATCH',
      body: { isActive: !account.isActive },
    });
    setBusy(false);
    if (!answer.ok) {
      setDialog({ kind: 'toggle', account, error: answer.message });
      return;
    }
    close();
    setNotice(`Akun ${account.name} ${account.isActive ? 'dinonaktifkan' : 'diaktifkan lagi'}.`);
    setRound((now) => now + 1);
  };

  const createReset = async (account: ClientAccountItem) => {
    setBusy(true);
    const answer = await requestClientAccounts<{ token: string }>(`/${account.id}/password-reset`, { method: 'POST' });
    setBusy(false);
    setDialog(
      answer.ok
        ? { kind: 'reset', account, url: buildPasswordResetUrl(getCanonicalInvitationOrigin(), answer.data.token) }
        : { kind: 'reset', account, error: answer.message },
    );
  };

  const accounts = result?.data ?? [];
  const meta = result?.meta;

  return (
    <div className="staff-page-container">
      <div className="staff-page-header">
        <div>
          <h1>Akun Klien</h1>
          <p>Klien yang mendaftar di website, undangan milik mereka, dan bantuan kalau lupa kata sandi.</p>
        </div>
      </div>

      {notice ? (
        <div className="alert-box success" role="status">
          {notice}
        </div>
      ) : null}

      <div className="staff-controls-card">
        <div className="staff-search-box">
          <input
            type="search"
            className="staff-search-input"
            aria-label="Cari akun klien"
            placeholder="Cari nama, nomor HP, atau email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <select
          className="staff-filter-select"
          aria-label="Status akun"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as Status);
            setPage(1);
          }}
        >
          <option value="all">Semua status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </div>

      {error ? (
        <div className="alert-box danger" role="alert">
          {error}
        </div>
      ) : (
        <div className="staff-table-card">
          <div className="staff-table-wrapper">
            <table className="staff-table">
              <thead>
                <tr>
                  <th>Klien</th>
                  <th>Status</th>
                  <th>Undangan</th>
                  <th>Terdaftar</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <strong>{account.name}</strong>
                      <div className="form-hint">{contactLine(account)}</div>
                    </td>
                    <td>
                      <StatusBadge isActive={account.isActive} />
                    </td>
                    <td>{account.eventCount}</td>
                    <td>{shortDate(account.createdAt)}</td>
                    <td>
                      <div className="staff-action-buttons">
                        <button type="button" className="btn-sm-action" onClick={() => void openDetail(account)}>
                          Undangan
                        </button>
                        {account.hasPassword && account.isActive ? (
                          <button
                            type="button"
                            className="btn-sm-action"
                            onClick={() => setDialog({ kind: 'reset', account })}
                          >
                            Atur ulang sandi
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className={`btn-sm-action ${account.isActive ? 'danger' : 'success'}`}
                          onClick={() => setDialog({ kind: 'toggle', account })}
                        >
                          {account.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {accounts.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      {!result
                        ? 'Memuat akun klien…'
                        : search || status !== 'all'
                          ? 'Tidak ada akun yang cocok.'
                          : 'Belum ada klien yang mendaftar.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {meta && meta.totalPages > 1 ? (
            <div className="staff-pagination-bar">
              <span>
                Halaman {meta.page} dari {meta.totalPages} ({meta.total} akun)
              </span>
              <div className="staff-pagination-nav">
                <button
                  type="button"
                  className="btn-sm-action"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  className="btn-sm-action"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Berikutnya
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {dialog ? (
        <div className="modal-overlay">
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="client-account-dialog">
            <div className="modal-header">
              <h3 id="client-account-dialog">
                {dialog.kind === 'detail'
                  ? `Undangan milik ${dialog.account.name}`
                  : dialog.kind === 'reset'
                    ? `Atur ulang sandi ${dialog.account.name}`
                    : `${dialog.account.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${dialog.account.name}?`}
              </h3>
            </div>
            <div className="modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {dialog.error ? (
                <div className="alert-box danger" role="alert">
                  {dialog.error}
                </div>
              ) : null}
              {dialog.kind === 'detail' ? (
                <DetailEvents detail={dialog.detail} failed={Boolean(dialog.error)} />
              ) : dialog.kind === 'toggle' ? (
                <p style={{ margin: 0 }}>
                  {dialog.account.isActive
                    ? 'Klien langsung keluar dari semua perangkat dan tidak bisa masuk lagi. Undangannya tetap aktif untuk tamu.'
                    : 'Klien bisa masuk lagi dengan kata sandi lamanya.'}
                </p>
              ) : dialog.url ? (
                <>
                  <p style={{ marginTop: 0 }}>
                    Kirim link ini ke klien. Berlaku 30 menit, satu kali pakai, dan tidak bisa dilihat lagi setelah
                    jendela ini ditutup.
                  </p>
                  <input
                    className="staff-search-input"
                    aria-label="Link atur ulang sandi"
                    readOnly
                    value={dialog.url}
                    onFocus={(event) => event.target.select()}
                  />
                </>
              ) : (
                <p style={{ margin: 0 }}>
                  Pastikan yang meminta memang pemilik akun, misalnya dari nomor WhatsApp-nya. Link yang dibuat sebelumnya
                  tidak berlaku lagi.
                </p>
              )}
            </div>
            <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" onClick={close} disabled={busy} autoFocus>
                {dialog.kind === 'detail' || (dialog.kind === 'reset' && dialog.url) ? 'Tutup' : 'Batal'}
              </button>
              {dialog.kind === 'toggle' ? (
                <button
                  type="button"
                  className={`btn ${dialog.account.isActive ? 'btn-danger' : 'btn-primary'}`}
                  disabled={busy}
                  onClick={() => void toggle(dialog.account)}
                >
                  {busy ? 'Menyimpan…' : dialog.account.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
              ) : null}
              {dialog.kind === 'reset' && !dialog.url ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void createReset(dialog.account)}
                >
                  {busy ? 'Membuat…' : 'Buat link'}
                </button>
              ) : null}
              {dialog.kind === 'reset' && dialog.url ? (
                <>
                  <CopyButton text={dialog.url} />
                  <WhatsAppLink account={dialog.account} url={dialog.url} />
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function WhatsAppLink({ account, url }: { account: ClientAccountItem; url: string }) {
  const href = buildPasswordResetWhatsApp(account.phone, account.name, url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
      Kirim WhatsApp
    </a>
  ) : null;
}

function DetailEvents({ detail, failed }: { detail: ClientAccountDetail | null; failed: boolean }) {
  if (!detail) return failed ? null : <p style={{ margin: 0 }}>Memuat undangan…</p>;
  if (detail.events.length === 0) return <p style={{ margin: 0 }}>Akun ini belum punya undangan.</p>;
  return (
    <ul style={{ display: 'grid', gap: '0.75rem', margin: 0, padding: 0, listStyle: 'none' }}>
      {detail.events.map((event) => (
        <li key={event.id}>
          <Link href={`/events/${event.id}`} style={{ fontWeight: 600, color: 'var(--admin-accent)' }}>
            {event.title}
          </Link>
          <div className="form-hint">
            {[EVENT_STATUS[event.status] ?? event.status, shortDate(event.eventDate), event.referenceCode]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </li>
      ))}
    </ul>
  );
}
