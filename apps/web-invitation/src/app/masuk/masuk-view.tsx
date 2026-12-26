'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClientAuthForm } from '../../components/client-auth-form';
import { resolveSafeReturnPath } from '../../utils/safe-return-path';

export function MasukView({ rawReturnTo }: { rawReturnTo?: string }) {
  const router = useRouter();
  const returnTo = resolveSafeReturnPath(rawReturnTo, '/undangan-saya');
  const forCreate = returnTo.startsWith('/undangan-saya/baru');
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/client-auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        const data = await res.json().catch(() => null);
        if (res.ok && data?.client) {
          router.replace(returnTo);
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [router, returnTo]);

  const heading = forCreate
    ? tab === 'register'
      ? 'Daftar dulu untuk membuat undangan'
      : 'Masuk dulu untuk membuat undangan'
    : tab === 'register'
      ? 'Daftar akun'
      : 'Masuk ke akun';

  const subtitle = forCreate
    ? 'Setelah ini kalian langsung kembali ke pembuatan undangan.'
    : tab === 'register'
      ? 'Gratis. Bayar hanya saat undangan diaktifkan.'
      : 'Lanjutkan undangan yang sudah kalian simpan.';

  return (
    <div className="pub-auth-grid">
      <div className="pub-auth-left">
        <h1>{heading}</h1>
        <p>{subtitle}</p>
        {checking ? (
          <p role="status" style={{ color: '#637068' }}>
            Memeriksa sesi…
          </p>
        ) : (
          <ClientAuthForm
            onTabChange={setTab}
            onAuthenticated={() => router.replace(returnTo)}
          />
        )}
      </div>

      <aside className="pub-auth-right" aria-hidden="true">
        <h2>Undangan, tamu, dan pesanan tersimpan di satu akun</h2>
        <div className="pub-auth-right__phone">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/templates/sekar-kedaton/thumbnail.webp"
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
      </aside>
    </div>
  );
}
