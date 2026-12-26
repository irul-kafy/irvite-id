'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getGeneralContactUrl } from '../utils/contact';
import './client-auth-modal.css';

export interface ClientProfile {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  avatarUrl?: string | null;
  /** False for an account that only signs in through Google. */
  hasPassword?: boolean;
}

interface ClientAuthModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onAuthenticated: (client: ClientProfile) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

/** Closing removes the dialog, so a typed password never waits for the next person. */
export function ClientAuthModal({ open, ...dialog }: ClientAuthModalProps) {
  return open ? <ClientAuthDialog {...dialog} /> : null;
}

function ClientAuthDialog({ reason, onClose, onAuthenticated }: Omit<ClientAuthModalProps, 'open'>) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const forgotPasswordUrl = getGeneralContactUrl(
    'Halo IRVITE, saya lupa kata sandi akun saya. Mohon dibantu mengatur ulang.',
  );

  useEffect(() => {
    if (!googleClientId) return;
    let cancelled = false;

    const initGoogle = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response.credential) return;
          setLoading(true);
          setError(null);
          try {
            const res = await fetch('/api/client-auth/google', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken: response.credential }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.client) {
              throw new Error(data.message || 'Gagal masuk dengan Google.');
            }
            onAuthenticated(data.client);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 340,
        text: 'continue_with',
      });
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);
    return () => {
      cancelled = true;
    };
  }, [googleClientId, onAuthenticated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        tab === 'login' ? '/api/client-auth/login' : '/api/client-auth/register';
      const payload =
        tab === 'login' ? { phone, password } : { name, phone, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.client) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(', ')
            : data.message || 'Autentikasi gagal.',
        );
      }
      onAuthenticated(data.client);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="irv-auth-backdrop" role="dialog" aria-modal="true" aria-label="Akun IRVITE">
      <div className="irv-auth-modal">
        <div className="irv-auth-head">
          <div>
            <span className="irv-auth-eyebrow">Akun Klien IRVITE</span>
            <h2>{tab === 'login' ? 'Masuk ke Akun Anda' : 'Daftar Akun Gratis'}</h2>
          </div>
          <button
            type="button"
            className="irv-auth-close"
            onClick={onClose}
            aria-label="Tutup jendela akun"
          >
            ✕
          </button>
        </div>

        {reason && <p className="irv-auth-reason">{reason}</p>}

        <div className="irv-auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            className={`irv-auth-tab ${tab === 'login' ? 'irv-auth-tab--active' : ''}`}
            onClick={() => {
              setTab('login');
              setError(null);
            }}
          >
            Masuk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            className={`irv-auth-tab ${tab === 'register' ? 'irv-auth-tab--active' : ''}`}
            onClick={() => {
              setTab('register');
              setError(null);
            }}
          >
            Daftar Gratis
          </button>
        </div>

        <form onSubmit={handleSubmit} className="irv-auth-form">
          {tab === 'register' && (
            <label className="irv-auth-field">
              <span>Nama Lengkap</span>
              <input
                type="text"
                required
                minLength={2}
                placeholder="Contoh: Sifa Rahmawati"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label className="irv-auth-field">
            <span>Nomor HP / WhatsApp</span>
            <input
              type="tel"
              autoComplete="tel"
              required
              placeholder="Contoh: 081234567890"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="irv-auth-field">
            <span>Kata Sandi</span>
            <input
              type="password"
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              placeholder="Minimal 6 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {error && <div className="irv-auth-error">{error}</div>}

          <button type="submit" className="irv-auth-submit" disabled={loading}>
            {loading
              ? 'Memproses...'
              : tab === 'login'
                ? 'Masuk Sekarang'
                : 'Daftar Akun Gratis'}
          </button>
          {tab === 'login' && forgotPasswordUrl ? (
            <a href={forgotPasswordUrl} target="_blank" rel="noopener noreferrer" className="irv-auth-forgot">
              Lupa kata sandi? Hubungi admin
            </a>
          ) : null}
        </form>

        <div className="irv-auth-divider">
          <span>atau</span>
        </div>

        {googleClientId ? (
          <div ref={googleBtnRef} className="irv-auth-google-slot" />
        ) : (
          <button
            type="button"
            className="irv-auth-google-fallback"
            onClick={() =>
              setError(
                'Login Google belum tersedia. Gunakan No. HP & Kata Sandi untuk masuk.',
              )
            }
          >
            Lanjutkan dengan Google
          </button>
        )}
      </div>
    </div>
  );
}
