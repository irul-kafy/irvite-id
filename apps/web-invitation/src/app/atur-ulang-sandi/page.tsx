'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClientAreaShell } from '@/components/client-area/client-area-shell';
import { PasswordForm } from '@/components/client-area/password-form';
import { readResetToken } from '@/components/client-area/password-rules';

export default function ResetPasswordPage() {
  // Undefined until the address has been read in the browser
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const read = () => {
      const found = readResetToken(window.location.hash);
      setToken((now) => found ?? now ?? null);
      // A one-time link should not stay in the browser history
      if (found) window.history.replaceState(null, '', window.location.pathname);
    };
    const timer = window.setTimeout(read, 0);
    window.addEventListener('hashchange', read);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', read);
    };
  }, []);

  return (
    <ClientAreaShell title="Atur ulang kata sandi">
      {done ? (
        <section className="ca-panel" role="status">
          <h2>Kata sandi baru tersimpan</h2>
          <p>Masuk lagi dengan nomor HP dan kata sandi baru Anda.</p>
          <Link href="/undangan-saya" className="ca-btn ca-btn--primary">
            Masuk
          </Link>
        </section>
      ) : token ? (
        <section className="ca-panel">
          <p>Buat kata sandi baru untuk akun IRVITE Anda.</p>
          <PasswordForm resetToken={token} onDone={() => setDone(true)} />
        </section>
      ) : token === null ? (
        <section className="ca-panel">
          <h2>Link tidak lengkap</h2>
          <p>Buka lagi link dari admin langsung dari pesan WhatsApp, atau minta link baru.</p>
        </section>
      ) : null}
    </ClientAreaShell>
  );
}
