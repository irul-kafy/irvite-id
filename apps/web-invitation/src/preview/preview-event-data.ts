import type { PublicInvitationResponse, PublicMediaDescriptor } from '../types/public-invitation';

/** The event whose design is open in the studio: its own texts, date and photos. */
export interface PreviewEventData {
  title: string;
  description: string | null;
  eventDate: string;
  locationDetails: string | null;
  content: Record<string, unknown>;
  media: PreviewEventMedia[];
}

export interface PreviewEventMedia {
  type: 'PHOTO' | 'VIDEO' | 'AUDIO';
  slot: string;
  order: number;
  blob: Blob;
  /** Changes when the file is replaced. */
  rev?: string;
}

const MB = 1024 * 1024;
const MAX_MEDIA = 60;

/** Same types and sizes as the API's event media. */
const MEDIA_RULES: Record<PreviewEventMedia['type'], { types: string[]; maxBytes: number }> = {
  PHOTO: { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 5 * MB },
  VIDEO: { types: ['video/mp4', 'video/webm'], maxBytes: 20 * MB },
  AUDIO: { types: ['audio/mpeg'], maxBytes: 10 * MB },
};

/** The fields of a studio invitation. Anything else in an event's content is internal. */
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';

function parseMedia(value: unknown): PreviewEventMedia | null {
  if (!isRecord(value) || !(value.blob instanceof Blob)) return null;
  const rule = Object.hasOwn(MEDIA_RULES, String(value.type))
    ? MEDIA_RULES[value.type as PreviewEventMedia['type']]
    : null;
  if (
    !rule ||
    typeof value.slot !== 'string' ||
    !value.slot ||
    !Number.isInteger(value.order) ||
    (value.order as number) < 0 ||
    !rule.types.includes(value.blob.type) ||
    value.blob.size > rule.maxBytes
  ) {
    return null;
  }
  return {
    type: value.type as PreviewEventMedia['type'],
    slot: value.slot,
    order: value.order as number,
    blob: value.blob,
    ...(typeof value.rev === 'string' && value.rev.length <= 64 ? { rev: value.rev } : {}),
  };
}

/** Null when the event itself is unusable; a single wrong file is only left out. */
export function parsePreviewEvent(value: unknown): PreviewEventData | null {
  if (
    !isRecord(value) ||
    typeof value.title !== 'string' ||
    typeof value.eventDate !== 'string' ||
    !Number.isFinite(Date.parse(value.eventDate)) ||
    !isTextOrNull(value.description) ||
    !isTextOrNull(value.locationDetails) ||
    !isRecord(value.content) ||
    !Array.isArray(value.media)
  ) {
    return null;
  }
  const source = value.content;
  return {
    title: value.title,
    description: value.description,
    eventDate: value.eventDate,
    locationDetails: value.locationDetails,
    content: Object.fromEntries(
      CONTENT_FIELDS.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]),
    ),
    media: value.media
      .slice(0, MAX_MEDIA)
      .map(parseMedia)
      .filter((item): item is PreviewEventMedia => item !== null),
  };
}

/** The sample invitation with the event's data in it. `mediaUrls` follows `event.media`. */
export function applyPreviewEvent(
  sample: PublicInvitationResponse,
  event: PreviewEventData,
  mediaUrls: readonly string[],
): PublicInvitationResponse {
  const media: PublicMediaDescriptor[] = event.media
    .map(({ type, slot, order }, index) => ({ type, slot, order, src: mediaUrls[index] }))
    .sort((a, b) => a.slot.localeCompare(b.slot) || a.order - b.order);
  const mediaBySlot: Record<string, PublicMediaDescriptor[]> = {};
  for (const item of media) (mediaBySlot[item.slot as string] ??= []).push(item);
  return {
    ...sample,
    event: {
      title: event.title,
      description: event.description,
      eventDate: event.eventDate,
      locationDetails: event.locationDetails,
      content: event.content,
    },
    media,
    mediaBySlot,
  };
}
