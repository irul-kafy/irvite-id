'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClientAuthModal } from '../client-auth-modal';
import { getCatalogTemplateBySlug } from '../../catalog/template-catalog.registry';
import {
  clearCreateDraft,
  loadCreateDraft,
  saveCreateDraft,
} from '../../utils/safe-return-path';
import { createInvitation, invitationProblem } from './create-invitation';
import { portalHome } from './portal-menu';
import { TemplatePicker, useDesigns } from './template-picker';
import './portal.css';

export function CreateInvitationForm({ initialDesignSlug }: { initialDesignSlug?: string } = {}) {
  const router = useRouter();
  const designs = useDesigns();
  const [authReady, setAuthReady] = useState(false);
  const [form, setForm] = useState({
    partnerOneName: '',
    partnerTwoName: '',
    eventDate: '',
    themeCode: '',
  });
  const [phase, setPhase] = useState<'edit' | 'sending' | 'sign-in'>('edit');
  const [error, setError] = useState<string | null>(null);

  const returnPath = initialDesignSlug
    ? `/undangan-saya/baru?design=${encodeURIComponent(initialDesignSlug)}`
    : '/undangan-saya/baru';

  useEffect(() => {
    const saved = loadCreateDraft(window.sessionStorage);
    const fromSlug = initialDesignSlug
      ? getCatalogTemplateBySlug(initialDesignSlug)?.themeCode || ''
      : '';
    if (saved || fromSlug) {
      setForm((now) => ({
        partnerOneName: saved?.partnerOneName || now.partnerOneName,
        partnerTwoName: saved?.partnerTwoName || now.partnerTwoName,
        eventDate: saved?.eventDate || now.eventDate,
        themeCode: fromSlug || saved?.themeCode || now.themeCode,
      }));
    }

    let active = true;
    fetch('/api/client-auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        const data = await res.json().catch(() => null);
        if (res.status === 401 || (res.ok && !data?.client)) {
          router.replace(`/masuk?kembali=${encodeURIComponent(returnPath)}`);
          return;
        }
        setAuthReady(true);
      })
      .catch(() => {
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
    };
  }, [initialDesignSlug, returnPath, router]);

  const change = (key: keyof typeof form) => (value: string) =>
    setForm((now) => {
      const next = { ...now, [key]: value };
      saveCreateDraft(window.sessionStorage, next);
      return next;
    });

  const send = async () => {
    const problem = invitationProblem(form);
    setError(problem);
    if (problem) return;
    setPhase('sending');
    const answer = await createInvitation(form);
    if (answer.ok) {
      clearCreateDraft(window.sessionStorage);
      router.push(portalHome(answer.data.id));
      return;
    }
    setPhase(answer.signedOut ? 'sign-in' : 'edit');
    if (!answer.signedOut) setError(answer.message);
  };

  if (!authReady) {
    return (
      <section className="ca-section">
        <p role="status">Memeriksa akun…</p>
      </section>
    );
  }

  const text = (key: 'partnerOneName' | 'partnerTwoName', label: string) => (
    <label className="ca-field">
      <span>{label}</span>
      <input
        value={form[key]}
        maxLength={60}
        autoComplete="off"
        placeholder="Nama panggilan"
        onChange={(event) => change(key)(event.target.value)}
      />
    </label>
  );

  return (
    <>
      <form
        className="pt-create"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <section className="ca-section">
          <h2>Tentang acara</h2>
          <p>Boleh perkiraan dulu. Semuanya bisa diubah nanti.</p>
          <div className="pt-fields">
            {text('partnerOneName', 'Mempelai wanita')}
            {text('partnerTwoName', 'Mempelai pria')}
            <label className="ca-field">
              <span>Tanggal acara</span>
              <input
                type="date"
                value={form.eventDate}
                onChange={(event) => change('eventDate')(event.target.value)}
              />
            </label>
          </div>
        </section>
        <section className="ca-section">
          <h2>Design</h2>
          <p>Design bisa diganti kapan saja sebelum undangan aktif. Isi data Anda ikut pindah.</p>
          {designs === null ? (
            <p role="status">Memuat design…</p>
          ) : designs === 'failed' ? (
            <p role="alert">Design belum bisa dimuat. Periksa internet Anda, lalu muat ulang halaman ini.</p>
          ) : (
            <TemplatePicker designs={designs} value={form.themeCode} onChange={change('themeCode')} />
          )}
        </section>
        <div className="pt-save">
          {error ? (
            <p role="alert" className="ca-error">
              {error}
            </p>
          ) : null}
          <button type="submit" className="ca-btn ca-btn--primary" disabled={phase === 'sending'}>
            {phase === 'sending' ? 'Membuat undangan…' : 'Lanjut isi undangan'}
          </button>
        </div>
      </form>
      <ClientAuthModal
        open={phase === 'sign-in'}
        reason="Masuk atau daftar gratis untuk menyimpan undangan. Isian Anda tetap ada."
        onClose={() => setPhase('edit')}
        onAuthenticated={() => void send()}
      />
    </>
  );
}
