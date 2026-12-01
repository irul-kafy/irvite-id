'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { syncAdminShellAuth } from '@/components/admin-shell';
import './account.css';

interface CurrentUserInfo {
  id: string;
  email: string;
  role: string;
}

export default function SuperAdminAccountPage() {
  const [user, setUser] = useState<CurrentUserInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Email change form state
  const [newEmail, setNewEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [showEmailPw, setShowEmailPw] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);

  // Password change form state
  const [pwCurrentPassword, setPwCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPwCurrent, setShowPwCurrent] = useState(false);
  const [showPwNew, setShowPwNew] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!mounted) return;
        if (data?.user) {
          setUser(data.user);
          setNewEmail(data.user.email || '');
        }
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = newEmail.trim().toLowerCase();
    if (!cleanedEmail) {
      setBanner({ type: 'error', message: 'Alamat email baru wajib diisi.' });
      return;
    }
    if (user && cleanedEmail === user.email.toLowerCase()) {
      setBanner({
        type: 'error',
        message: 'Alamat email baru masih sama dengan email aktif saat ini.',
      });
      return;
    }
    if (!emailCurrentPassword) {
      setBanner({
        type: 'error',
        message: 'Masukkan kata sandi saat ini untuk mengonfirmasi perubahan email.',
      });
      return;
    }

    try {
      setSavingEmail(true);
      setBanner(null);

      const res = await fetch('/api/auth/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newEmail: cleanedEmail,
          currentPassword: emailCurrentPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || 'Gagal memperbarui alamat email.');
      }

      if (data?.user) {
        setUser(data.user);
        setNewEmail(data.user.email);
        syncAdminShellAuth(data.user.role, data.user.email);
      }
      setEmailCurrentPassword('');
      setBanner({
        type: 'success',
        message: `Alamat email Super Admin berhasil diperbarui menjadi "${data?.user?.email || cleanedEmail}"! Sesi login Anda sudah otomatis diperbarui.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal memperbarui alamat email.',
      });
    } finally {
      setSavingEmail(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwCurrentPassword) {
      setBanner({
        type: 'error',
        message: 'Kata sandi saat ini wajib diisi.',
      });
      return;
    }
    if (newPassword.length < 8) {
      setBanner({
        type: 'error',
        message: 'Kata sandi baru minimal harus 8 karakter.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setBanner({
        type: 'error',
        message: 'Konfirmasi kata sandi baru tidak cocok.',
      });
      return;
    }

    try {
      setSavingPassword(true);
      setBanner(null);

      const res = await fetch('/api/auth/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: pwCurrentPassword,
          newPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || 'Gagal memperbarui kata sandi.');
      }

      setPwCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setBanner({
        type: 'success',
        message:
          'Kata sandi Super Admin berhasil diperbarui dan langsung aktif untuk login berikutnya.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="acc-page">
        <div className="acc-card" style={{ textAlign: 'center', padding: '3rem' }}>
          Memuat Pengaturan Akun Super Admin…
        </div>
      </div>
    );
  }

  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="acc-page">
        <div className="acc-card" style={{ maxWidth: 520, margin: '2rem auto', textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>Akses Khusus Super Admin</h2>
          <p className="acc-card__desc">
            Halaman Pengaturan Akun Utama hanya dapat diakses oleh pengguna dengan peran <strong>SUPER_ADMIN</strong>.
          </p>
          <Link
            href="/dashboard"
            className="acc-btn"
            style={{ display: 'inline-block', width: 'auto', textDecoration: 'none' }}
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const initial = user.email ? user.email.trim().charAt(0).toUpperCase() : 'S';

  return (
    <div className="acc-page">
      <header className="acc-header">
        <h1 className="acc-header__title">Pengaturan Akun Super Admin</h1>
        <p className="acc-header__sub">
          Kelola alamat email login (Gmail) dan kata sandi akun utama Super Admin secara aman tanpa perlu mengubah database manual.
        </p>
      </header>

      {banner && (
        <div role="status" className={`acc-banner acc-banner--${banner.type}`}>
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              color: 'inherit',
            }}
          >
            ✕
          </button>
        </div>
      )}

      <div className="acc-profile-card">
        <div className="acc-profile-card__left">
          <div className="acc-avatar">{initial}</div>
          <div>
            <div className="acc-profile-email">{user.email}</div>
            <div className="acc-profile-meta">ID Akun: {user.id}</div>
          </div>
        </div>
        <span className="acc-role-badge">SUPER_ADMIN AKTIF</span>
      </div>

      <div className="acc-grid">
        {/* Card 1: Update Email */}
        <form className="acc-card" onSubmit={handleUpdateEmail}>
          <h2 className="acc-card__title">Ganti Email / Gmail Login</h2>
          <p className="acc-card__desc">
            Masukkan alamat Gmail/email baru Anda dan konfirmasi dengan kata sandi saat ini. Seluruh event, order, dan data tetap aman terhubung ke ID akun Anda.
          </p>

          <div className="acc-field">
            <label className="acc-label" htmlFor="acc-new-email">
              Alamat Email Baru
            </label>
            <input
              id="acc-new-email"
              type="email"
              required
              autoComplete="email"
              className="acc-input"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="irvite.id@gmail.com"
            />
            <span className="acc-hint">
              Otomatis disimpan dalam huruf kecil (lowercase).
            </span>
          </div>

          <div className="acc-field">
            <label className="acc-label" htmlFor="acc-email-pw">
              Konfirmasi Kata Sandi Saat Ini
            </label>
            <div className="acc-input-wrap">
              <input
                id="acc-email-pw"
                type={showEmailPw ? 'text' : 'password'}
                required
                autoComplete="current-password"
                className="acc-input acc-input--pw"
                value={emailCurrentPassword}
                onChange={(e) => setEmailCurrentPassword(e.target.value)}
                placeholder="Masukkan kata sandi saat ini"
              />
              <button
                type="button"
                className="acc-eye-btn"
                onClick={() => setShowEmailPw((v) => !v)}
              >
                {showEmailPw ? 'Tutup' : 'Lihat'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            id="save-superadmin-email-btn"
            className="acc-btn"
            disabled={savingEmail || savingPassword}
          >
            {savingEmail ? 'Menyimpan Email…' : 'Simpan Email Baru'}
          </button>
        </form>

        {/* Card 2: Update Password */}
        <form className="acc-card" onSubmit={handleUpdatePassword}>
          <h2 className="acc-card__title">Ganti Kata Sandi</h2>
          <p className="acc-card__desc">
            Perbarui kata sandi Super Admin secara berkala. Kata sandi baru wajib minimal 8 karakter dan dienkripsi dengan Argon2id.
          </p>

          <div className="acc-field">
            <label className="acc-label" htmlFor="acc-pw-current">
              Kata Sandi Saat Ini
            </label>
            <div className="acc-input-wrap">
              <input
                id="acc-pw-current"
                type={showPwCurrent ? 'text' : 'password'}
                required
                autoComplete="current-password"
                className="acc-input acc-input--pw"
                value={pwCurrentPassword}
                onChange={(e) => setPwCurrentPassword(e.target.value)}
                placeholder="Kata sandi lama"
              />
              <button
                type="button"
                className="acc-eye-btn"
                onClick={() => setShowPwCurrent((v) => !v)}
              >
                {showPwCurrent ? 'Tutup' : 'Lihat'}
              </button>
            </div>
          </div>

          <div className="acc-field">
            <label className="acc-label" htmlFor="acc-pw-new">
              Kata Sandi Baru (Min. 8 Karakter)
            </label>
            <div className="acc-input-wrap">
              <input
                id="acc-pw-new"
                type={showPwNew ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                className="acc-input acc-input--pw"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
              />
              <button
                type="button"
                className="acc-eye-btn"
                onClick={() => setShowPwNew((v) => !v)}
              >
                {showPwNew ? 'Tutup' : 'Lihat'}
              </button>
            </div>
          </div>

          <div className="acc-field">
            <label className="acc-label" htmlFor="acc-pw-confirm">
              Ulangi Kata Sandi Baru
            </label>
            <input
              id="acc-pw-confirm"
              type={showPwNew ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              className="acc-input"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Ketik ulang kata sandi baru"
            />
          </div>

          <button
            type="submit"
            id="save-superadmin-password-btn"
            className="acc-btn"
            disabled={savingPassword || savingEmail}
          >
            {savingPassword ? 'Memperbarui Sandi…' : 'Perbarui Kata Sandi'}
          </button>
        </form>
      </div>
    </div>
  );
}
