'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ClientAreaShell } from '../client-area/client-area-shell';
import { ClientAuthModal } from '../client-auth-modal';
import type { FormValues } from './content-form';
import { sendToPortal, type PortalEvent } from './portal-api';
import { PortalContext } from './portal-context';

type Phase = 'loading' | 'ready' | 'signed-out' | 'missing' | 'failed';

export function PortalProvider({ eventId, children }: { eventId: string; children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [event, setEvent] = useState<PortalEvent | null>(null);
  const [version, setVersion] = useState(0);
  const [stale, setStale] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, FormValues>>({});
  const [tryThemeCode, setTryThemeCode] = useState<string | null>(null);
  const [tryTemplateId, setTryTemplateId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<'hp' | 'laptop'>('hp');
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [previewWarn, setPreviewWarn] = useState(false);
  const latest = useRef(0);
  const isOpen = useRef(false);

  const load = useCallback(async (): Promise<boolean> => {
    const turn = ++latest.current;
    const answer = await sendToPortal<PortalEvent>(encodeURIComponent(eventId));
    // A newer request is on its way: its answer counts.
    if (turn !== latest.current) return answer.ok;
    if (answer.ok) {
      setEvent(answer.data);
      setPhase('ready');
      isOpen.current = true;
      setStale(false);
      setVersion((now) => now + 1);
      return true;
    }
    if (answer.status === 404 || answer.status === 400) setPhase('missing');
    // An open page stays open: its text may not be saved yet.
    else if (isOpen.current) {
      if (answer.signedOut) setSigningIn(true);
      setStale(true);
    } else setPhase(answer.signedOut ? 'signed-out' : 'failed');
    return false;
  }, [eventId]);

  useEffect(() => {
    // The first state change comes after the answer of the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const setDraft = useCallback((group: string, values: FormValues | null) => {
    setDrafts((now) => {
      const next = { ...now };
      if (values) next[group] = values;
      else delete next[group];
      return next;
    });
  }, []);
  const isDirty = Object.keys(drafts).length > 0;
  useEffect(() => {
    if (!isDirty) return;
    // Closing or leaving the portal would lose what is typed.
    const ask = (leaving: BeforeUnloadEvent) => leaving.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [isDirty]);

  const askToSignIn = useCallback(() => setSigningIn(true), []);
  const portal = useMemo(
    () =>
      event
        ? {
            event,
            reload: load,
            askToSignIn,
            previewVersion: version,
            drafts,
            setDraft,
            tryThemeCode,
            setTryThemeCode,
            tryTemplateId,
            setTryTemplateId,
            previewOpen,
            setPreviewOpen,
            previewMode,
            setPreviewMode,
            previewNote,
            setPreviewNote,
            previewWarn,
            setPreviewWarn,
          }
        : null,
    [event, load, askToSignIn, version, drafts, setDraft, tryThemeCode, tryTemplateId, previewOpen, previewMode, previewNote, previewWarn],
  );

  const dialog = (
    <ClientAuthModal
      open={signingIn}
      reason={
        phase === 'ready' ? 'Sesi Anda sudah berakhir. Masuk lagi untuk melanjutkan; isian Anda tetap ada.' : undefined
      }
      onClose={() => setSigningIn(false)}
      onAuthenticated={() => {
        setSigningIn(false);
        void load();
      }}
    />
  );

  if (phase === 'ready' && event) {
    return (
      <PortalContext.Provider value={portal}>
        {stale ? (
          <p className="pt-stale" role="alert">
            Data terbaru belum bisa dimuat.{' '}
            <button type="button" onClick={() => void load()}>
              Coba lagi
            </button>
          </p>
        ) : null}
        {children}
        {dialog}
      </PortalContext.Provider>
    );
  }
  return (
    <ClientAreaShell title="Undangan" active="invitations">
      {phase === 'signed-out' ? (
        <section className="ca-panel">
          <h2>Masuk untuk membuka undangan ini</h2>
          <p>Undangan hanya bisa diatur oleh akun yang memilikinya.</p>
          <button type="button" className="ca-btn ca-btn--primary" onClick={askToSignIn}>
            Masuk / Daftar
          </button>
        </section>
      ) : phase === 'missing' ? (
        <section className="ca-panel">
          <h2>Undangan tidak ditemukan</h2>
          <p>Undangan ini tidak ada, atau dimiliki akun lain.</p>
          <Link href="/undangan-saya" className="ca-btn ca-btn--primary">
            Lihat Undangan Saya
          </Link>
        </section>
      ) : phase === 'failed' ? (
        <section className="ca-panel" role="alert">
          <h2>Undangan belum bisa dimuat</h2>
          <p>Periksa koneksi internet Anda, lalu coba lagi.</p>
          <button
            type="button"
            className="ca-btn ca-btn--primary"
            onClick={() => {
              setPhase('loading');
              void load();
            }}
          >
            Coba lagi
          </button>
        </section>
      ) : (
        <p className="ca-panel" role="status">
          Memuat undangan…
        </p>
      )}
      {dialog}
    </ClientAreaShell>
  );
}
