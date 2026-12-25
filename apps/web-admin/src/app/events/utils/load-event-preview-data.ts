import { blobRevision } from '../../templates/utils/preview-assets';

/** Same shape as PreviewEventData in web-invitation's preview-event-data.ts. */
export interface PreviewEventMedia {
  type: 'PHOTO' | 'VIDEO' | 'AUDIO';
  slot: string;
  order: number;
  blob: Blob;
  rev?: string;
}

export interface PreviewEventData {
  title: string;
  description: string | null;
  eventDate: string;
  locationDetails: string | null;
  content: Record<string, unknown>;
  media: PreviewEventMedia[];
}

/** The part of GET /events/:id the studio uses. */
export interface EventDetail {
  title: string;
  description?: string | null;
  eventDate: string;
  locationDetails?: string | null;
  templateId?: string | null;
  usesOwnDesign?: boolean;
  content?: Record<string, unknown> | null;
}

export type LoadedEventMedia = Omit<PreviewEventMedia, 'rev'>;

/** The fields of a studio invitation. The client portal key and other internals stay here. */
const CONTENT_FIELDS = [
  'partnerOneName',
  'partnerTwoName',
  'partnerOneFullName',
  'partnerTwoFullName',
  'partnerOneFamily',
  'partnerTwoFamily',
  'timeZone',
  'openingText',
  'statement',
  'prayer',
  'prayerSource',
  'closingMessage',
  'ceremonies',
  'story',
  'giftAccounts',
] as const;

export function buildPreviewEvent(event: EventDetail, media: readonly LoadedEventMedia[]): PreviewEventData {
  const content = event.content ?? {};
  return {
    title: event.title,
    description: event.description ?? null,
    eventDate: event.eventDate,
    locationDetails: event.locationDetails ?? null,
    content: Object.fromEntries(
      CONTENT_FIELDS.filter((key) => content[key] !== undefined).map((key) => [key, content[key]]),
    ),
    media: media.map((item) => ({ ...item, rev: blobRevision(item.blob) })),
  };
}

const PARALLEL_DOWNLOADS = 4;
const isShown = (type: string): type is PreviewEventMedia['type'] => ['PHOTO', 'VIDEO', 'AUDIO'].includes(type);

/**
 * The event's own photos, videos and song as files for the preview. A file already in `cache` is
 * not downloaded again; one that cannot be loaded is left out.
 */
export async function loadEventMedia(
  eventId: string,
  items: ReadonlyArray<{ id: string; type: string; slot: string; order: number }>,
  cache: Map<string, Blob>,
  fetchFn: (url: string, init?: RequestInit) => Promise<Response>,
  signal?: AbortSignal,
): Promise<LoadedEventMedia[]> {
  const waiting = items.filter((item) => isShown(item.type) && !cache.has(item.id));
  const worker = async () => {
    for (let item = waiting.shift(); item && !signal?.aborted; item = waiting.shift()) {
      try {
        const res = await fetchFn(`/api/events/${encodeURIComponent(eventId)}/media/${encodeURIComponent(item.id)}/file`, { signal });
        if (res.ok) cache.set(item.id, await res.blob());
      } catch {
        // Left out of the preview; the next reload tries again.
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));

  const listed = new Set(items.map((item) => item.id));
  for (const id of [...cache.keys()]) if (!listed.has(id)) cache.delete(id);
  return items.flatMap(({ id, type, slot, order }) => {
    const blob = cache.get(id);
    return blob && isShown(type) ? [{ type, slot, order, blob }] : [];
  });
}
