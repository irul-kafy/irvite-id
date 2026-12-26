'use client';

import React, { useEffect, useState } from 'react';
import {
  contactLine,
  requestClientAccounts,
  type ClientAccountPage,
  type ClientContact,
} from '../../../client-accounts/client-accounts';

interface ClientOwnerCardProps {
  eventId: string;
  initialOwner: ClientContact | null;
}

/** Whose "Undangan Saya" this event appears in. Super admin only. */
export function ClientOwnerCard({ eventId, initialOwner }: ClientOwnerCardProps) {
  const [owner, setOwner] = useState(initialOwner);
  const [mode, setMode] = useState<'view' | 'search' | 'unlink'>('view');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; accounts: ClientContact[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const wanted = query.trim();
  useEffect(() => {
    if (mode !== 'search' || wanted.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ search: wanted, status: 'active', limit: '6' });
      const answer = await requestClientAccounts<ClientAccountPage>(`?${params}`);
      if (!active) return;
      if (answer.ok) setFound({ query: wanted, accounts: answer.data.data });
      else setNotice({ ok: false, message: answer.message });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [mode, wanted]);

  const save = async (account: ClientContact | null) => {
    setBusy(true);
    setNotice(null);
    const answer = await requestClientAccounts<{ clientAccount: ClientContact | null }>(`/events/${eventId}`, {
      method: 'PUT',
      body: { clientAccountId: account?.id ?? null },
    });
    setBusy(false);
    if (!answer.ok) {
      setNotice({ ok: false, message: answer.message });
      return;
    }
    setOwner(answer.data.clientAccount);
    setMode('view');
    setQuery('');
    setFound(null);
    setNotice({
      ok: true,
      message: account ? `Acara ini sekarang ada di akun ${account.name}.` : 'Acara ini tidak lagi ada di akun klien.',
    });
  };

  const buttons = { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' } as const;
  return (
    <div className="card mb-6" id="card-client-owner">
      <div className="card-header">
        <div>
          <h2 className="card-header__title">Akun Klien</h2>
          <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
            Pemilik acara ini. Acaranya tampil di halaman Undangan Saya milik klien.
          </p>
        </div>
      </div>
      <div className="card-body" style={{ display: 'grid', gap: '0.9rem' }}>
        {notice ? (
          <div className={`alert ${notice.ok ? 'alert--success' : 'alert--error'}`} role={notice.ok ? 'status' : 'alert'}>
            {notice.message}
          </div>
        ) : null}

        <div>
          {owner ? (
            <>
              <strong>{owner.name}</strong>
              <div className="text-xs text-muted">{contactLine(owner)}</div>
            </>
          ) : (
            <span className="text-muted">Belum terhubung ke akun klien.</span>
          )}
        </div>

        {mode === 'view' ? (
          <div style={buttons}>
            <button type="button" className="btn btn-secondary" onClick={() => setMode('search')}>
              {owner ? 'Ganti akun' : 'Hubungkan akun'}
            </button>
            {owner ? (
              <button type="button" className="btn btn-ghost" onClick={() => setMode('unlink')}>
                Lepas dari akun
              </button>
            ) : null}
          </div>
        ) : mode === 'unlink' ? (
          <div role="group" aria-label="Konfirmasi lepas dari akun" style={{ display: 'grid', gap: '0.6rem' }}>
            <span>Acara dan pesanannya akan hilang dari akun {owner?.name}. Data acaranya tetap ada.</span>
            <div style={buttons}>
              <button type="button" className="btn btn-ghost" disabled={busy} autoFocus onClick={() => setMode('view')}>
                Batal
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void save(null)}>
                {busy ? 'Menyimpan…' : 'Ya, lepas'}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            <label className="form-label" htmlFor="client-owner-search">
              Cari akun klien
            </label>
            <input
              id="client-owner-search"
              type="search"
              className="form-input"
              autoFocus
              autoComplete="off"
              placeholder="Nama, nomor HP, atau email"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {wanted.length >= 2 ? (
              <div aria-live="polite" style={{ display: 'grid', gap: '0.5rem' }}>
                {found?.query !== wanted ? (
                  <span className="text-xs text-muted">Mencari…</span>
                ) : found.accounts.length === 0 ? (
                  <span className="text-xs text-muted">Tidak ada akun aktif yang cocok.</span>
                ) : (
                  found.accounts.map((account) => (
                    <div
                      key={account.id}
                      style={{ ...buttons, alignItems: 'center', justifyContent: 'space-between' }}
                    >
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                        <strong>{account.name}</strong>{' '}
                        <span className="text-xs text-muted">{contactLine(account)}</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy || account.id === owner?.id}
                        onClick={() => void save(account)}
                      >
                        {account.id === owner?.id ? 'Sudah terhubung' : 'Hubungkan'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : null}
            <div style={buttons}>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setMode('view')}>
                Batal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
