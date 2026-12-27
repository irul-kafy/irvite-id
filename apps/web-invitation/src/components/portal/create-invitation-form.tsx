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
import { createInvitation, invitationProblem, type InvitationStartMode } from './create-invitation';
import { portalHome } from './portal-menu';
import { useDesigns } from './template-picker';

export function CreateInvitationForm({ initialDesignSlug }: { initialDesignSlug?: string } = {}) {
  const router = useRouter();
  const designs = useDesigns();
  const [authReady, setAuthReady] = useState(false);
  const [startMode, setStartMode] = useState<InvitationStartMode>('catalog');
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

  useEffect(() => {
    if (Array.isArray(designs) && designs.length > 0 && !form.themeCode) {
      setForm((now) => ({ ...now, themeCode: now.themeCode || designs[0].themeCode }));
    }
  }, [designs, form.themeCode]);

  const change = (key: keyof typeof form) => (value: string) =>
    setForm((now) => {
      const next = { ...now, [key]: value };
      saveCreateDraft(window.sessionStorage, next);
      return next;
    });

  const send = async () => {
    const payload = { ...form, startMode };
    const problem = invitationProblem(payload);
    setError(problem);
    if (problem) return;
    setPhase('sending');
    const answer = await createInvitation(payload);
    if (answer.ok) {
      clearCreateDraft(window.sessionStorage);
      router.push(
        startMode === 'blank'
          ? `${portalHome(answer.data.id)}/studio`
          : portalHome(answer.data.id),
      );
      return;
    }
    setPhase(answer.signedOut ? 'sign-in' : 'edit');
    if (!answer.signedOut) setError(answer.message);
  };

  if (!authReady) {
    return (
      <div className="pub-page-hero">
        <h1>Buat undangan</h1>
        <p role="status">Memeriksa akun…</p>
      </div>
    );
  }

  const designList = Array.isArray(designs) ? designs : [];
  const selectedDesign =
    designList.find((d) => d.themeCode === form.themeCode) ?? designList[0] ?? null;

  return (
    <>
      <div className="pub-bua">
        <div className="pub-page-hero">
          <h1>Buat undangan</h1>
          <p>Nama dan tanggal boleh perkiraan dulu. Semuanya bisa diubah nanti.</p>
        </div>

        <form
          className="pub-bua__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <fieldset className="pub-fb1">
            <legend>Tentang acara</legend>
            <label className="pub-fd">
              <span>Mempelai wanita</span>
              <input
                value={form.partnerOneName}
                maxLength={60}
                autoComplete="off"
                placeholder="Nama panggilan"
                onChange={(event) => change('partnerOneName')(event.target.value)}
              />
            </label>
            <label className="pub-fd">
              <span>Mempelai pria</span>
              <input
                value={form.partnerTwoName}
                maxLength={60}
                autoComplete="off"
                placeholder="Nama panggilan"
                onChange={(event) => change('partnerTwoName')(event.target.value)}
              />
            </label>
            <label className="pub-fd">
              <span>Tanggal acara</span>
              <input
                type="date"
                value={form.eventDate}
                onChange={(event) => change('eventDate')(event.target.value)}
              />
            </label>
          </fieldset>

          <fieldset className="pub-bua__design">
            <legend>Mau mulai dari mana?</legend>
            <div className="pub-fb2">
              <label className="pub-mli">
                <input
                  type="radio"
                  name="startMode"
                  checked={startMode === 'catalog'}
                  onChange={() => {
                    setStartMode('catalog');
                    setError(null);
                  }}
                />
                <span>
                  <b>Design jadi</b>
                  <span>Tinggal ganti nama, foto, dan acaranya.</span>
                </span>
              </label>
              <label className="pub-mli">
                <input
                  type="radio"
                  name="startMode"
                  checked={startMode === 'blank'}
                  onChange={() => {
                    setStartMode('blank');
                    setError(null);
                  }}
                />
                <span>
                  <b>Dari kosong di Studio</b>
                  <span>Susun sendiri teks, foto, warna, dan geraknya.</span>
                </span>
              </label>
            </div>
          </fieldset>

          {startMode === 'catalog' ? (
            <fieldset className="pub-bua__design">
              <legend>Pilih design</legend>
              {designs === null ? (
                <p role="status" className="pub-empty">Memuat design…</p>
              ) : designs === 'failed' ? (
                <p role="alert" className="pub-empty">
                  Design belum bisa dimuat. Periksa internet Anda, lalu muat ulang halaman ini.
                </p>
              ) : (
                <div className="pub-pil" role="radiogroup" aria-label="Pilih design">
                  {designs.map((design) => {
                    const selected = form.themeCode === design.themeCode;
                    return (
                      <button
                        key={design.themeCode}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={selected ? 'is-selected' : undefined}
                        onClick={() => change('themeCode')(design.themeCode)}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={design.thumbnailPath} alt="" />
                        <span>{design.displayName.replace(' Nocturne', '')}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
          ) : null}

          {error ? (
            <p role="alert" className="pub-form-error">
              {error}
            </p>
          ) : null}

          <div className="pub-bua__actions">
            <button type="submit" className="pub-btn pub-btn--primary" disabled={phase === 'sending'}>
              {phase === 'sending'
                ? 'Membuat undangan…'
                : startMode === 'blank'
                  ? 'Buka Studio'
                  : 'Lanjut isi undangan'}
            </button>
            <span className="pub-bua__note">
              Tersimpan di akun sebagai undangan yang belum aktif.
            </span>
          </div>
        </form>

        <aside className="pub-bua__preview" aria-label="Pratinjau design terpilih">
          {startMode === 'blank' ? (
            <>
              <div className="pub-rak-phone pub-bua__phone pub-bua__phone--blank">
                <span>Kanvas kosong Studio</span>
                <small>Bebas susun teks, foto, warna, &amp; gerak di laptop.</small>
              </div>
              <p>Studio IRVITE</p>
            </>
          ) : selectedDesign ? (
            <>
              <div className="pub-rak-phone pub-bua__phone">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedDesign.thumbnailPath}
                  alt={`Pratinjau ${selectedDesign.displayName}`}
                />
              </div>
              <p>{selectedDesign.displayName}</p>
            </>
          ) : null}
        </aside>
      </div>
      <ClientAuthModal
        open={phase === 'sign-in'}
        reason="Masuk atau daftar gratis untuk menyimpan undangan. Isian Anda tetap ada."
        onClose={() => setPhase('edit')}
        onAuthenticated={() => void send()}
      />
    </>
  );
}
