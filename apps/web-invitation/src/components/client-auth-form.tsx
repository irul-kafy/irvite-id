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

export interface ClientAuthFormProps {
  initialTab?: 'login' | 'register';
  onTabChange?: (tab: 'login' | 'register') => void;
  onAuthenticated: (client: ClientProfile) => void;
}

export function ClientAuthForm({
  initialTab = 'login',
  onTabChange,
  onAuthenticated,
}: ClientAuthFormProps) {
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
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

  const switchTab = (next: 'login' | 'register') => {
    setTab(next);
    setError(null);
    onTabChange?.(next);
  };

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
    <>
      <div className="irv-auth-tabs" role="tablist" aria-label="Akun">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'login'}
          className={`irv-auth-tab ${tab === 'login' ? 'irv-auth-tab--active' : ''}`}
          onClick={() => switchTab('login')}
        >
          Masuk
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'register'}
          className={`irv-auth-tab ${tab === 'register' ? 'irv-auth-tab--active' : ''}`}
          onClick={() => switchTab('register')}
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

        {error && <div className="irv-auth-error" role="alert">{error}</div>}

        <button type="submit" className="irv-auth-submit" disabled={loading}>
          {loading
            ? 'Memproses...'
            : tab === 'login'
              ? 'Masuk Sekarang'
              : 'Daftar Akun Gratis'}
        </button>
        {tab === 'login' && forgotPasswordUrl ? (
          <a
            href={forgotPasswordUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="irv-auth-forgot"
          >
            Lupa kata sandi? Hubungi admin
          </a>
        ) : null}
      </form>

      {googleClientId ? (
        <>
          <div className="irv-auth-divider">
            <span>atau</span>
          </div>
          <div ref={googleBtnRef} className="irv-auth-google-slot" />
        </>
      ) : null}
    </>
  );
}
