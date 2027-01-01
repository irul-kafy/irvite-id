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

export function CreateInvitationForm({
  initialDesignSlug,
  initialTemplateId,
}: {
  initialDesignSlug?: string;
  initialTemplateId?: string;
} = {}) {
  const router = useRouter();
  const designs = useDesigns();
  const [authReady, setAuthReady] = useState(false);
  const [startMode, setStartMode] = useState<InvitationStartMode>('catalog');
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplateId ?? '');
  const [designQuery, setDesignQuery] = useState('');
  const [form, setForm] = useState({
    partnerOneName: '',
    partnerTwoName: '',
    eventDate: '',
    themeCode: '',
  });
  const [phase, setPhase] = useState<'edit' | 'sending' | 'sign-in'>('edit');
  const [error, setError] = useState<string | null>(null);

  const returnPath = initialTemplateId
    ? `/undangan-saya/baru?template=${encodeURIComponent(initialTemplateId)}`
    : initialDesignSlug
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

  const designList = Array.isArray(designs) ? designs : [];
  const showDesignSearch = designList.length > 8;
  const filteredDesignList = showDesignSearch
    ? designList.filter((d) => {
        const q = designQuery.trim().toLowerCase();
        if (!q) return true;
        return `${d.displayName} ${d.category}`.toLowerCase().includes(q);
      })
    : designList;
  const activeTemplateId =
    selectedTemplateId &&
    (designs === null ||
      designs === 'failed' ||
      designList.some((d) => d.templateId === selectedTemplateId))
      ? selectedTemplateId
      : '';

  useEffect(() => {
    if (!Array.isArray(designs) || designs.length === 0) return;
    if (activeTemplateId || form.themeCode) return;
    const first = designs[0];
    if (!first.templateId) {
      setForm((now) => ({ ...now, themeCode: now.themeCode || first.themeCode }));
    }
  }, [designs, form.themeCode, activeTemplateId]);

  const change = (key: keyof typeof form) => (value: string) =>
    setForm((now) => {
      const next = { ...now, [key]: value };
      saveCreateDraft(window.sessionStorage, next);
      return next;
    });

  const pickDesign = (design: { themeCode: string; templateId?: string }) => {
    if (design.templateId) {
      setSelectedTemplateId(design.templateId);
      setForm((now) => ({ ...now, themeCode: '' }));
    } else {
      setSelectedTemplateId('');
      change('themeCode')(design.themeCode);
    }
    setError(null);
  };

  const send = async () => {
    const resolvedTemplateId =
      activeTemplateId || (!form.themeCode ? designList[0]?.templateId ?? '' : '');
    const payload = {
      ...form,
      startMode,
      ...(startMode !== 'blank' && resolvedTemplateId
        ? { templateId: resolvedTemplateId, themeCode: '' }
        : {}),
    };
    const problem = invitationProblem(payload);
    setError(problem);
    if (problem) return;
    setPhase('sending');
    const answer = await createInvitation(payload);
    if (answer.ok) {
      clearCreateDraft(window.sessionStorage);
      router.push(
        startMode === 'blank' || Boolean(resolvedTemplateId)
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

  const selectedDesign =
    (activeTemplateId
      ? designList.find((d) => d.templateId === activeTemplateId)
      : designList.find((d) => !d.isStudio && d.themeCode === form.themeCode)) ??
    designList[0] ??
    null;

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
                <>
                  {showDesignSearch ? (
                    <div className="pub-search" style={{ marginBottom: '12px' }}>
                      <input
                        type="search"
                        value={designQuery}
                        onChange={(e) => setDesignQuery(e.target.value)}
                        placeholder="Cari nama atau gaya design…"
                        aria-label="Cari nama atau gaya design"
                      />
                      {designQuery ? (
                        <button
                          type="button"
                          className="pub-search__clear"
                          aria-label="Hapus pencarian design"
                          onClick={() => setDesignQuery('')}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {filteredDesignList.length === 0 ? (
                    <p className="pub-empty">Tidak ada design yang cocok dengan pencarian Anda.</p>
                  ) : (
                    <div className="pub-pil" role="radiogroup" aria-label="Pilih design">
                      {filteredDesignList.map((design) => {
                        const key = design.templateId ? `studio:${design.templateId}` : design.themeCode;
                        const selected = design.templateId
                          ? activeTemplateId === design.templateId ||
                            (!activeTemplateId && !form.themeCode && designList[0]?.templateId === design.templateId)
                          : !activeTemplateId && form.themeCode === design.themeCode;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={selected ? 'is-selected' : undefined}
                            onClick={() => pickDesign(design)}
                          >
                            {design.thumbnailPath ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={design.thumbnailPath} alt="" />
                            ) : (
                              <span className="pub-pil__empty" aria-hidden="true">
                                Studio
                              </span>
                            )}
                            <span>{design.displayName.replace(' Nocturne', '')}</span>
                            {design.isStudio ? (
                              <small className="pub-pil__tag">Bisa diedit di Studio</small>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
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
                : startMode === 'blank' ||
                    Boolean(activeTemplateId || (!form.themeCode && designList[0]?.templateId))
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
                <small>Bebas susun teks, foto, warna, &amp; gerak di HP atau laptop.</small>
              </div>
              <p>Studio IRVITE</p>
            </>
          ) : selectedDesign ? (
            <>
              {selectedDesign.thumbnailPath ? (
                <div className="pub-rak-phone pub-bua__phone">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedDesign.thumbnailPath}
                    alt={`Pratinjau ${selectedDesign.displayName}`}
                  />
                </div>
              ) : (
                <div className="pub-rak-phone pub-bua__phone pub-bua__phone--blank">
                  <span>{selectedDesign.displayName}</span>
                  <small>Template Studio · bebas diubah di HP atau laptop.</small>
                </div>
              )}
              <p>
                {selectedDesign.displayName}
                {selectedDesign.isStudio ? ' · Bisa diedit di Studio' : ''}
              </p>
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
