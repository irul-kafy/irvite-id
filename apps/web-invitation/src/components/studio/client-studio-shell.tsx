'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { StudioShell, type StudioEvent } from 'studio';
import { PreviewWatermark } from '../preview-watermark';
import { sendToPortal, type PortalEvent } from '../portal/portal-api';
import { CLIENT_STUDIO_FONT_MAP } from './client-studio-fonts';
import { openClientDesign, type OpenedClientDesign } from './open-client-design';
import { useClientDesignPersistence } from './use-client-design-persistence';
import './client-studio.css';

const MOBILE_QUERY = '(max-width: 899px)';

function subscribeMobile(cb: () => void) {
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}

function getMobileSnapshot() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

export function ClientStudioShell({ eventId }: { eventId: string }) {
  const router = useRouter();
  const isMobile = useSyncExternalStore(subscribeMobile, getMobileSnapshot, () => false);
  const [portalEvent, setPortalEvent] = useState<PortalEvent | null>(null);
  const [design, setDesign] = useState<OpenedClientDesign | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);

  const loginUrl = `/masuk?kembali=${encodeURIComponent(`/undangan-saya/${eventId}/studio`)}`;

  useEffect(() => {
    let left = false;
    void Promise.all([
      sendToPortal<PortalEvent>(eventId),
      openClientDesign(eventId, fetch.bind(window)),
    ]).then(([portalAnswer, opened]) => {
      if (left) return;
      if ((!portalAnswer.ok && portalAnswer.signedOut) || opened.status === 'unauthorized') {
        router.replace(loginUrl);
        return;
      }
      if (!portalAnswer.ok) {
        setPortalError(portalAnswer.message);
        return;
      }
      setPortalEvent(portalAnswer.data);
      setDesign(opened);
    });
    return () => {
      left = true;
    };
  }, [eventId, loginUrl, router]);

  const title = portalEvent?.title;
  const studioEvent = useMemo<StudioEvent | null>(
    () =>
      title === undefined
        ? null
        : {
            id: eventId,
            title,
            apiPrefix: '/api/client/events',
            usePersistence: useClientDesignPersistence,
          },
    [eventId, title],
  );

  if (isMobile) {
    return (
      <main className="cli-studio-state">
        <div className="cli-studio-card">
          <h1>Buka Studio di laptop</h1>
          <p>
            Untuk saat ini Studio desain baru tersedia di layar laptop atau komputer (lebar minimal 900 px).
            Isi nama, acara, foto, dan lagu tetap bisa lewat HP kapan saja.
          </p>
          <div className="cli-studio-card__actions">
            <Link href={`/undangan-saya/${encodeURIComponent(eventId)}/data`} className="cli-studio-btn cli-studio-btn--primary">
              Isi data undangan
            </Link>
            <Link href={`/undangan-saya/${encodeURIComponent(eventId)}`} className="cli-studio-btn">
              Kembali ke Dasbor
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const problem =
    portalError ??
    (design?.status === 'refused' ? design.message : null);
  if (problem) {
    return (
      <main className="cli-studio-state">
        <div className="cli-studio-card">
          <h1>Studio belum bisa dibuka</h1>
          <p>{problem}</p>
          <div className="cli-studio-card__actions">
            <Link href={`/undangan-saya/${encodeURIComponent(eventId)}`} className="cli-studio-btn cli-studio-btn--primary">
              Kembali ke Dasbor
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (design?.status !== 'ok' || !studioEvent || !portalEvent) {
    return (
      <main className="cli-studio-state">
        <div className="cli-studio-card" role="status">
          <p>Memuat Studio undangan…</p>
        </div>
      </main>
    );
  }

  return (
    <StudioShell
      mode="edit"
      previewOrigin={typeof window !== 'undefined' ? window.location.origin : ''}
      fontMap={CLIENT_STUDIO_FONT_MAP}
      previewOverlay={!portalEvent.isActivated ? <PreviewWatermark show variant="absolute" /> : undefined}
      event={studioEvent}
      onUnauthorized={() => router.push(loginUrl)}
      onBack={() => router.push(`/undangan-saya/${encodeURIComponent(eventId)}`)}
      initialData={design.initialData}
    />
  );
}
