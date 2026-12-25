'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UnauthorizedError } from '../../../templates/components/studio/use-draft-autosave';
import { callApi } from '../../../templates/components/studio/use-studio-persistence';
import { userFacingError } from '../../../templates/utils/user-facing-error';
import {
  eventDesignUrl,
  formatDateTime,
  restoreDesignVersion,
  type DesignHistoryItem,
  type EventDesignView,
} from '../../utils/event-design';

interface EventDesignHistoryProps {
  eventId: string;
  view: EventDesignView;
  /** The draft changed, here or somewhere else: read the design again. */
  onChanged: () => void;
}

/** The published versions of an event's design. Restoring one only fills the draft. */
export function EventDesignHistory({ eventId, view, onChanged }: EventDesignHistoryProps) {
  const router = useRouter();
  const [versions, setVersions] = useState<DesignHistoryItem[] | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const liveId = view.published?.id;

  const load = useCallback(
    (signal: AbortSignal) =>
      fetch(eventDesignUrl(eventId, '/versions'), { cache: 'no-store', signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`GET design versions answered ${res.status}`);
          const next = (await res.json()) as DesignHistoryItem[];
          if (!signal.aborted) setVersions(next);
        })
        .catch((error: unknown) => {
          if (signal.aborted) return;
          console.error('[studio] design history not loaded', error);
          setMessage({ ok: false, text: 'Riwayat gagal dimuat. Muat ulang halaman.' });
        }),
    [eventId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, liveId]);

  const restore = async (version: DesignHistoryItem) => {
    if (
      view.draft?.changed &&
      !window.confirm(`Draf berisi perubahan yang belum ditayangkan. Ganti isinya dengan versi ${version.versionNo}?`)
    ) {
      return;
    }
    setRestoringId(version.id);
    setMessage(null);
    try {
      const result = await restoreDesignVersion(eventId, version, view.draft, callApi);
      setMessage({ ok: result.ok, text: result.message });
      onChanged();
    } catch (error) {
      if (error instanceof UnauthorizedError) router.push('/login');
      else setMessage({ ok: false, text: userFacingError(error, 'Versi ini gagal dikembalikan. Coba lagi.') });
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-header__title">Riwayat desain</h3>
      </div>
      <div className="card-body" style={{ display: 'grid', gap: '0.75rem' }}>
        {message && (
          <p
            role={message.ok ? 'status' : 'alert'}
            className="text-sm"
            style={{ margin: 0, color: message.ok ? 'var(--status-success)' : 'var(--status-danger)' }}
          >
            {message.text}
          </p>
        )}
        {versions === null && !message && <p className="text-sm text-muted" style={{ margin: 0 }}>Memuat riwayat…</p>}
        {versions?.length === 0 && (
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            Belum ada versi yang ditayangkan dari studio.
          </p>
        )}
        {versions?.map((version) => {
          const live = version.id === liveId;
          return (
            <div key={version.id} className="flex-between" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div>
                <strong className="text-sm">Versi {version.versionNo}</strong>
                {live && (
                  <span className="badge badge--success" style={{ marginLeft: '0.5rem' }}>
                    Sedang tayang
                  </span>
                )}
                <div className="text-xs text-muted">
                  {version.publishedAt ? formatDateTime(version.publishedAt) : 'Tanggal tidak tercatat'}
                </div>
              </div>
              {view.lock === null && (!live || view.draft?.changed) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-label={`Kembalikan versi ${version.versionNo}`}
                  disabled={restoringId !== null}
                  onClick={() => void restore(version)}
                >
                  {restoringId === version.id ? 'Menyalin…' : 'Kembalikan'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
