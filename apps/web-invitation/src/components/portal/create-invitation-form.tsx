'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClientAuthModal } from '../client-auth-modal';
import { createInvitation, invitationProblem } from './create-invitation';
import { portalHome } from './portal-menu';
import { TemplatePicker, useDesigns } from './template-picker';
import './portal.css';

export function CreateInvitationForm() {
  const router = useRouter();
  const designs = useDesigns();
  const [form, setForm] = useState({ partnerOneName: '', partnerTwoName: '', eventDate: '', themeCode: '' });
  const [phase, setPhase] = useState<'edit' | 'sending' | 'sign-in'>('edit');
  const [error, setError] = useState<string | null>(null);
  const change = (key: keyof typeof form) => (value: string) => setForm((now) => ({ ...now, [key]: value }));

  const send = async () => {
    const problem = invitationProblem(form);
    setError(problem);
    if (problem) return;
    setPhase('sending');
    const answer = await createInvitation(form);
    if (answer.ok) {
      router.push(portalHome(answer.data.id));
      return;
    }
    setPhase(answer.signedOut ? 'sign-in' : 'edit');
    if (!answer.signedOut) setError(answer.message);
  };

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
              <input type="date" value={form.eventDate} onChange={(event) => change('eventDate')(event.target.value)} />
            </label>
          </div>
        </section>
        <section className="ca-section">
          <h2>Desain</h2>
          <p>Desain bisa diganti kapan saja sebelum undangan aktif. Isi data Anda ikut pindah.</p>
          {designs === null ? (
            <p role="status">Memuat desain…</p>
          ) : designs === 'failed' ? (
            <p role="alert">Desain belum bisa dimuat. Periksa internet Anda, lalu muat ulang halaman ini.</p>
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
            {phase === 'sending' ? 'Membuat undangan…' : 'Buat undangan'}
          </button>
        </div>
      </form>
      {/* Outside the form: it holds a form of its own. */}
      <ClientAuthModal
        open={phase === 'sign-in'}
        reason="Masuk atau daftar gratis untuk menyimpan undangan. Isian Anda tetap ada."
        onClose={() => setPhase('edit')}
        onAuthenticated={() => void send()}
      />
    </>
  );
}
