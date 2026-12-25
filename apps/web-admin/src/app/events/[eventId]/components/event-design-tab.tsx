'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { getCanonicalInvitationOrigin } from '../../../../utils/url';
import { DraftPreviewFrame } from '../../../templates/components/studio/draft-preview-frame';
import { designSummary, eventDesignUrl, type EventDesignView } from '../../utils/event-design';
import { loadLiveDesign, type LiveDesign } from '../../utils/load-live-design';
import { useEventPreviewData } from '../design/use-event-preview-data';
import { EventDesignChange } from './event-design-change';
import { EventDesignHistory } from './event-design-history';

const LOAD_FAILED = 'Desain gagal dimuat. Muat ulang halaman.';

/**
 * The design of one event: what guests see now, whether a draft waits, and earlier versions.
 * `onChanged` runs when the draft got another design.
 */
export function EventDesignTab({ eventId, onChanged }: { eventId: string; onChanged?: () => void }) {
  const [view, setView] = useState<EventDesignView | null>(null);
  const [live, setLive] = useState<{ id: string | undefined; design: LiveDesign | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<'change' | 'history' | null>(null);
  const [round, setRound] = useState(0);
  const [frameReady, setFrameReady] = useState(false);
  const { previewEvent } = useEventPreviewData(eventId);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch(eventDesignUrl(eventId), { cache: 'no-store', signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`GET design answered ${res.status}`);
        const next = (await res.json()) as EventDesignView;
        if (signal.aborted) return;
        setView(next);
        const design = await loadLiveDesign(eventId, next, fetch.bind(window), signal);
        if (!signal.aborted) setLive({ id: next.published?.id, design });
      })
      .catch((cause: unknown) => {
        if (signal.aborted) return;
        console.error('[studio] event design not loaded', cause);
        setError(LOAD_FAILED);
      });
    return () => controller.abort();
  }, [eventId, round]);

  const showFrame = useCallback(() => setFrameReady(true), []);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const toggle = (panel: 'change' | 'history') => setOpen((current) => (current === panel ? null : panel));

  if (error) {
    return (
      <div className="card">
        <p className="card-body" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="card">
        <p className="card-body text-sm text-muted" style={{ margin: 0 }}>
          Memuat desain…
        </p>
      </div>
    );
  }

  const summary = designSummary(view);
  const design = live?.design;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 320px', minWidth: 0, display: 'grid', gap: '1.5rem' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-header__title">Desain undangan ini</h3>
          </div>
          <div className="card-body" style={{ display: 'grid', gap: '0.5rem' }}>
            <p className="text-sm" style={{ margin: 0 }}>{summary.origin}</p>
            <p className="text-sm" style={{ margin: 0 }}>{summary.live}</p>
            {summary.draft && (
              <p className="text-sm" style={{ margin: 0, fontWeight: 600, color: 'var(--status-warning)' }}>
                {summary.draft}
              </p>
            )}
            {summary.notice && <p className="text-sm text-muted" style={{ margin: 0 }}>{summary.notice}</p>}
            {summary.canEdit && (
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                Perubahan di sini hanya untuk acara ini. Template dan acara lain tidak ikut berubah.
              </p>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              {summary.canEdit && (
                <Link href={`/events/${encodeURIComponent(eventId)}/design`} className="btn btn-primary btn-sm">
                  Edit desain
                </Link>
              )}
              {summary.canChange && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-expanded={open === 'change'}
                  onClick={() => toggle('change')}
                >
                  Ganti desain
                </button>
              )}
              {(summary.canEdit || view.published) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-expanded={open === 'history'}
                  onClick={() => toggle('history')}
                >
                  Riwayat
                </button>
              )}
            </div>
          </div>
        </div>
        {open === 'change' && (
          <EventDesignChange
            eventId={eventId}
            view={view}
            onChanged={(ok) => {
              reload();
              if (ok) onChanged?.();
            }}
          />
        )}
        {open === 'history' && <EventDesignHistory eventId={eventId} view={view} onChanged={reload} />}
      </div>

      {(view.published || view.legacy) && (
        <div style={{ flex: '0 1 390px', minWidth: 0 }}>
          <p className="text-sm text-muted" style={{ margin: '0 0 0.5rem' }}>
            {live && !design
              ? 'Desain ini belum bisa dipratinjau.'
              : design?.failed
                ? 'Tampilan yang tayang sekarang. Sebagian berkas gagal dimuat, muat ulang halaman.'
                : 'Tampilan yang tayang sekarang'}
          </p>
          {!(live && !design) && (
            <div
              style={{
                width: '100%',
                height: 720,
                border: '1px solid var(--admin-border)',
                borderRadius: 24,
                overflow: 'hidden',
                background: '#ffffff',
              }}
            >
              {design && previewEvent && (
                <DraftPreviewFrame
                  key={live.id}
                  origin={getCanonicalInvitationOrigin()}
                  snapshot={design.snapshot}
                  assets={design.assets}
                  event={previewEvent}
                  title="Pratinjau desain yang tayang"
                  visible={frameReady}
                  onReady={showFrame}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
