'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClientAuthModal, type ClientProfile } from '@/components/client-auth-modal';
import { LandingNavbar } from '@/components/landing-navbar';
import { PasswordForm } from '@/components/client-area/password-form';
import '@/components/client-area/client-area.css';
import '../landing.css';
import '@/components/public-pages.css';

type AccountState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | { phase: 'signed-out' }
  | { phase: 'ready'; client: ClientProfile };

async function loadAccount(): Promise<AccountState> {
  try {
    const res = await fetch('/api/client-auth/me', { cache: 'no-store' });
    if (!res.ok) return { phase: 'failed' };
    const { client } = await res.json();
    return client ? { phase: 'ready', client } : { phase: 'signed-out' };
  } catch {
    return { phase: 'failed' };
  }
}

export default function ClientAccountPage() {
  const [state, setState] = useState<AccountState>({ phase: 'loading' });
  const [round, setRound] = useState(0);
  const [signingIn, setSigningIn] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void loadAccount().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [round]);

  const reload = useCallback(() => {
    setSigningIn(false);
    setState({ phase: 'loading' });
    setRound((now) => now + 1);
  }, []);

  const signOut = async () => {
    const res = await fetch('/api/client-auth/logout', { method: 'POST' }).catch(() => null);
    setSignOutFailed(!res?.ok);
    if (res?.ok) setState({ phase: 'signed-out' });
  };

  return (
    <>
      <LandingNavbar currentPath="/akun" />
      <main className="landing-main ca">
        <div className="pub-shell pub-sls">
          <div className="pub-sls__head">
            <div>
              <h1>Akun</h1>
              <p>Kelola profil dan kata sandi akun IRVITE kalian.</p>
            </div>
            <Link href="/undangan-saya" className="pub-btn">
              ← Undangan Saya
            </Link>
          </div>

          {state.phase === 'loading' ? (
            <p className="ca-panel" role="status">
              Memuat akun…
            </p>
          ) : state.phase === 'failed' ? (
            <section className="ca-panel" role="alert">
              <h2>Akun belum bisa dimuat</h2>
              <p>Periksa koneksi internet Anda, lalu coba lagi.</p>
              <button type="button" className="pub-btn pub-btn--primary" onClick={reload}>
                Coba lagi
              </button>
            </section>
          ) : state.phase === 'signed-out' ? (
            <section className="ca-panel">
              <h2>Anda belum masuk</h2>
              <p>Masuk atau daftar gratis untuk menyimpan dan memesan undangan.</p>
              <button type="button" className="pub-btn pub-btn--primary" onClick={() => setSigningIn(true)}>
                Masuk / Daftar
              </button>
            </section>
          ) : (
            <div className="pub-akun-grid">
              <section className="pub-akun-card">
                <h2>{state.client.name}</h2>
                <p>{state.client.phone ? `WhatsApp +${state.client.phone}` : state.client.email}</p>
                <button type="button" className="pub-btn" onClick={() => void signOut()}>
                  Keluar
                </button>
                {signOutFailed ? (
                  <p className="ca-error" role="alert">
                    Belum berhasil keluar. Coba lagi.
                  </p>
                ) : null}
              </section>
              <section className="pub-akun-card">
                <h2>Ganti kata sandi</h2>
                {state.client.hasPassword === false ? (
                  <p>Akun ini masuk lewat Google, jadi tidak memakai kata sandi.</p>
                ) : (
                  <>
                    <p>Perangkat lain yang memakai akun ini harus masuk lagi setelahnya.</p>
                    <PasswordForm
                      doneText="Kata sandi sudah diganti."
                      onSignedOut={() => setState({ phase: 'signed-out' })}
                    />
                  </>
                )}
              </section>
            </div>
          )}
          <ClientAuthModal open={signingIn} onClose={() => setSigningIn(false)} onAuthenticated={reload} />
        </div>
      </main>
    </>
  );
}
