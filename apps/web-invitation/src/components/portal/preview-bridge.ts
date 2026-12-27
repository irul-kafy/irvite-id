import type { PublicEventResponse } from '@/types/public-event';
import { groupBody, type FormValues } from './content-form';
import type { PortalEvent } from './portal-api';

export const PORTAL_PREVIEW_MESSAGE_TYPE = 'IRVITE_PORTAL_PREVIEW' as const;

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
 * Ensures client-authenticated media URLs returned by /client/events/:id/preview
 * (`/client/...`) go through the Next.js proxy (`/api/client/...`) inside the iframe.
 */
export function normalizePreviewMedia(data: PublicEventResponse): PublicEventResponse {
  if (!Array.isArray(data.media) || data.media.length === 0) return data;
  let changed = false;
  const media = data.media.map((item) => {
    if (typeof item.src === 'string' && item.src.startsWith('/client/')) {
      changed = true;
      return { ...item, src: `/api${item.src}` };
    }
    return item;
  });
  return changed ? { ...data, media } : data;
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
