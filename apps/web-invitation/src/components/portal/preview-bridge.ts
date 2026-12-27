import type { PublicEventResponse } from '@/types/public-event';
import { groupBody, type FormValues } from './content-form';
import type { PortalEvent } from './portal-api';

export const PORTAL_PREVIEW_MESSAGE_TYPE = 'IRVITE_PORTAL_PREVIEW' as const;

/** Builds the preview iframe URL, passing templateId when trying an admin Studio template. */
export function resolvePortalPreviewSrc(
  baseSrc: string,
  version: number,
  tryTemplateId: string | null,
): string {
  const params = new URLSearchParams({ v: String(version) });
  if (tryTemplateId) params.set('templateId', tryTemplateId);
  return `${baseSrc}?${params.toString()}`;
}

export interface PortalPreviewMessage {
  type: typeof PORTAL_PREVIEW_MESSAGE_TYPE;
  themeCode?: string;
  contentPatch?: Record<string, unknown>;
  eventDate?: string;
  locationDetails?: string;
}

/**
 * Koreksi Tahap 1 #6: accept preview updates ONLY from the same origin AND
 * directly from window.parent, with the expected message type.
 */
export function isTrustedPreviewMessage(
  event: Pick<MessageEvent, 'origin' | 'source' | 'data'>,
  expectedOrigin: string,
  parentWindow: Window | null,
): event is MessageEvent<PortalPreviewMessage> {
  if (!parentWindow) return false;
  if (event.origin !== expectedOrigin) return false;
  if (event.source !== parentWindow) return false;
  const data = event.data as Record<string, unknown> | null | undefined;
  return Boolean(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      data.type === PORTAL_PREVIEW_MESSAGE_TYPE,
  );
}

/**
 * Builds the live preview patch using the exact same groupBody / toContentValues
 * normalization rules as saving to the API. Never persists anything.
 */
export function buildPreviewPayload(
  event: PortalEvent,
  drafts: Record<string, FormValues>,
  tryThemeCode: string | null,
): PortalPreviewMessage {
  const contentPatch: Record<string, unknown> = {};
  let eventDate: string | undefined;
  let locationDetails: string | undefined;

  for (const [groupKey, draftValues] of Object.entries(drafts)) {
    const group = event.groups.find((g) => g.key === groupKey);
    if (!group) continue;
    const body = groupBody(group, draftValues);
    Object.assign(contentPatch, body.values);
    if (body.eventDate !== undefined) eventDate = body.eventDate;
    if (body.locationDetails !== undefined) locationDetails = body.locationDetails;
  }

  return {
    type: PORTAL_PREVIEW_MESSAGE_TYPE,
    ...(tryThemeCode ? { themeCode: tryThemeCode } : {}),
    ...(Object.keys(contentPatch).length > 0 ? { contentPatch } : {}),
    ...(eventDate !== undefined ? { eventDate } : {}),
    ...(locationDetails !== undefined ? { locationDetails } : {}),
  };
}

/**
 * Routes client-authenticated media URLs returned by /client/events/:id/preview
 * (`/client/...`) through the Next.js rewrite (`/api-proxy/client/...`), matching
 * `eventMediaSrc`. Unlike the `/api/client` Route Handler, `/api-proxy` forwards
 * the `irvite_client_token` cookie and `Range` headers straight to NestJS
 * `ClientSessionGuard`, preserving production Vercel Blob `302` redirects and
 * `206 Partial Content` audio/video streaming without the 4.5 MB buffer limit.
 * Updates both `media` and `mediaBySlot` without mutating the input object.
 */
export function normalizePreviewMedia(data: PublicEventResponse): PublicEventResponse {
  const rewriteItem = <T extends { src: string }>(item: T): T =>
    typeof item.src === 'string' && item.src.startsWith('/client/')
      ? { ...item, src: `/api-proxy${item.src}` }
      : item;

  let mediaChanged = false;
  const nextMedia = Array.isArray(data.media)
    ? data.media.map((item) => {
        const next = rewriteItem(item);
        if (next !== item) mediaChanged = true;
        return next;
      })
    : data.media;

  let slotsChanged = false;
  let nextMediaBySlot = data.mediaBySlot;
  if (data.mediaBySlot && typeof data.mediaBySlot === 'object') {
    const entries: Array<[string, NonNullable<PublicEventResponse['mediaBySlot']>[string]]> = [];
    for (const [slot, items] of Object.entries(data.mediaBySlot)) {
      if (!Array.isArray(items)) {
        entries.push([slot, items]);
        continue;
      }
      let thisSlotChanged = false;
      const nextItems = items.map((item) => {
        const next = rewriteItem(item);
        if (next !== item) thisSlotChanged = true;
        return next;
      });
      if (thisSlotChanged) {
        slotsChanged = true;
        entries.push([slot, nextItems]);
      } else {
        entries.push([slot, items]);
      }
    }
    if (slotsChanged) {
      nextMediaBySlot = Object.fromEntries(entries);
    }
  }

  if (!mediaChanged && !slotsChanged) return data;
  return {
    ...data,
    ...(mediaChanged ? { media: nextMedia } : {}),
    ...(slotsChanged ? { mediaBySlot: nextMediaBySlot } : {}),
  };
}

/** Purely overlays preview changes onto the initial server payload without mutating it. */
export function applyPreviewPatch(
  initial: PublicEventResponse,
  message: PortalPreviewMessage,
): PublicEventResponse {
  const nextTemplate =
    message.themeCode && initial.template
      ? { ...initial.template, themeCode: message.themeCode }
      : initial.template;

  const baseContent =
    initial.event.content && typeof initial.event.content === 'object'
      ? initial.event.content
      : {};

  return normalizePreviewMedia({
    ...initial,
    template: nextTemplate,
    event: {
      ...initial.event,
      ...(message.eventDate !== undefined ? { eventDate: message.eventDate } : {}),
      ...(message.locationDetails !== undefined ? { locationDetails: message.locationDetails } : {}),
      content: message.contentPatch
        ? { ...baseContent, ...message.contentPatch }
        : { ...baseContent },
    },
  });
}

/** Pure helper: removes only the saved group's draft so concurrent saves preserve other groups. */
export function clearSavedDraft(
  drafts: Record<string, FormValues>,
  groupKey: string,
): Record<string, FormValues> {
  if (!(groupKey in drafts)) return drafts;
  const next = { ...drafts };
  delete next[groupKey];
  return next;
}
