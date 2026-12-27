'use client';

import React, { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { StudioShell } from 'studio';
import { getCanonicalInvitationOrigin } from '@/utils/url';
import { ADMIN_FONT_MAP } from '../../../templates/utils/admin-fonts';
import '../../../templates/template-studio.css';
import { openEventDesign, type OpenedDesign } from '../../utils/open-event-design';
import { useUnsavedWarning } from 'studio/components/studio/use-studio-notices';
import { EventDataPanel } from './event-data-panel';
import { useEventDesignPersistence } from './use-event-design-persistence';
import { useEventPreviewData } from './use-event-preview-data';

export default function EventDesignPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const router = useRouter();
  const [design, setDesign] = useState<OpenedDesign | null>(null);
  const [dataDirty, setDataDirty] = useState(false);
  useUnsavedWarning(dataDirty);
  const { detail, previewEvent, failed, setContent } = useEventPreviewData(eventId);

  useEffect(() => {
    let left = false;
    openEventDesign(eventId, fetch.bind(window)).then((opened) => {
      if (left) return;
      if (opened.status === 'unauthorized') router.push('/login');
      else setDesign(opened);
    });
    return () => {
      left = true;
    };
  }, [eventId, router]);

  const title = detail?.title;
  const event = useMemo(
    () => (title === undefined ? null : { id: eventId, title, usePersistence: useEventDesignPersistence }),
    [eventId, title],
  );

  const problem =
    design?.status === 'refused' ? design.message : failed && !detail ? 'Data acara gagal dimuat. Muat ulang halaman.' : null;
  if (problem) {
    return (
      <div className="studio-page studio-error-page">
        <h1 className="studio-error-page__title">Desain tidak bisa dibuka</h1>
        <p className="studio-error-page__text">{problem}</p>
        <button
          type="button"
          className="studio-btn studio-btn--secondary"
          onClick={() => router.push(`/events/${encodeURIComponent(eventId)}?tab=design`)}
        >
          ← Kembali ke acara
        </button>
      </div>
    );
  }

  if (design?.status !== 'ok' || !event || !detail) {
    return <div className="studio-page studio-loading">Memuat desain undangan…</div>;
  }

  return (
    <StudioShell
      mode="edit"
      previewOrigin={getCanonicalInvitationOrigin()}
      fontMap={ADMIN_FONT_MAP}
      event={event}
      previewEvent={previewEvent}
      dataPanel={<EventDataPanel eventId={eventId} detail={detail} onSaved={setContent} onDirtyChange={setDataDirty} />}
      dataDirty={dataDirty}
      initialData={design.initialData}
    />
  );
}
