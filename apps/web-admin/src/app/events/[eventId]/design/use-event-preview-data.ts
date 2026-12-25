'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAllEventMedia } from '../components/media-manager';
import {
  buildPreviewEvent,
  loadEventMedia,
  type EventDetail,
  type LoadedEventMedia,
  type PreviewEventData,
} from '../../utils/load-event-preview-data';

const sameDetail = (a: EventDetail | null, b: EventDetail) => JSON.stringify(a) === JSON.stringify(b);
const sameMedia = (a: readonly LoadedEventMedia[], b: readonly LoadedEventMedia[]) =>
  a.length === b.length &&
  a.every(({ blob, type, slot, order }, i) => blob === b[i].blob && type === b[i].type && slot === b[i].slot && order === b[i].order);

/** The event's own data and photos for the studio, read again each time the user comes back to this tab. */
export function useEventPreviewData(eventId: string): {
  detail: EventDetail | null;
  previewEvent: PreviewEventData | undefined;
  /** The event itself could not be read (its photos alone never fail the page). */
  failed: boolean;
  /** The form just saved this content. */
  setContent(content: Record<string, unknown> | null): void;
} {
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [media, setMedia] = useState<LoadedEventMedia[]>([]);
  const cacheRef = useRef(new Map<string, Blob>());
  const requestRef = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const { signal } = controller;
    void fetch(`/api/events/${encodeURIComponent(eventId)}`, { signal, cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`GET event answered ${res.status}`);
        const next = (await res.json()) as EventDetail;
        if (signal.aborted) return;
        setDetail((current) => (sameDetail(current, next) ? current : next));
        setFailed(false);
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        console.error('[studio] event data not loaded', error);
        setFailed(true);
      });
    void fetchAllEventMedia(eventId)
      .then((items) => loadEventMedia(eventId, items, cacheRef.current, fetch.bind(window), signal))
      .then((next) => {
        if (!signal.aborted) setMedia((current) => (sameMedia(current, next) ? current : next));
      })
      .catch((error: unknown) => {
        if (!signal.aborted) console.error('[studio] event media not loaded', error);
      });
  }, [eventId]);

  useEffect(() => {
    reload();
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      requestRef.current?.abort();
    };
  }, [reload]);

  const setContent = useCallback(
    (content: Record<string, unknown> | null) => {
      setDetail((current) => (current ? { ...current, content } : current));
      // Also drops a read that started before this save and would bring the old data back.
      reload();
    },
    [reload],
  );

  const previewEvent = useMemo(() => (detail ? buildPreviewEvent(detail, media) : undefined), [detail, media]);
  return { detail, previewEvent, failed, setContent };
}
