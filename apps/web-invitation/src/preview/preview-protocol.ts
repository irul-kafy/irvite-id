/**
 * postMessage protocol for Template Studio ↔ Preview communication.
 *
 * Security contract:
 * - Only TEMPLATE_PREVIEW_UPDATE messages at version 1 are accepted.
 * - event.origin must match the exact trusted admin origin.
 * - event.source must be the iframe's contentWindow.
 * - The payload config is passed through normalizeConfig before rendering
 *   so any malformed config degrades gracefully to defaults.
 *
 * The message may NOT contain:
 * - Arbitrary HTML/CSS/JS strings
 * - Remote image/font URLs
 * - JWT tokens or credentials
 */

import type { TemplateConfigV1 } from './preview-types';

/** The only accepted message type. */
export const PREVIEW_MESSAGE_TYPE = 'TEMPLATE_PREVIEW_UPDATE' as const;

/** The only accepted protocol version. */
export const PREVIEW_PROTOCOL_VERSION = 1 as const;

export interface PreviewMessagePayload {
  /** Serialised TemplateConfigV1 — validated before use. */
  config: TemplateConfigV1;
  /** Display name for context only. */
  name: string;
  previewFocus?: 'cover' | 'page';
  replayNonce?: number;
  selectedLayerId?: string | null;
  scrollToSectionId?: string | null;
  selectedBlockId?: string | null;
  scrollToBlockId?: string | null;
  assets?: Array<{ slot: 'thumbnail' | 'background' | 'ornament' | 'music' | 'image'; order: number; blob: Blob }>;
}

export interface PreviewMessage {
  type: typeof PREVIEW_MESSAGE_TYPE;
  version: typeof PREVIEW_PROTOCOL_VERSION;
  payload: PreviewMessagePayload;
}

/**
 * Runtime type-guard for the incoming postMessage data.
 *
 * Returns the validated PreviewMessage or null if the shape is wrong.
 * No exceptions are thrown — callers should silently drop invalid messages.
 */
export function parsePreviewMessage(data: unknown): PreviewMessage | null {
  if (!data || typeof data !== 'object') return null;

  const msg = data as Record<string, unknown>;

  if (msg.type !== PREVIEW_MESSAGE_TYPE) return null;
  if (msg.version !== PREVIEW_PROTOCOL_VERSION) return null;

  const payload = msg.payload;
  if (!payload || typeof payload !== 'object') return null;

  const p = payload as Record<string, unknown>;

  // name: must be a non-empty string (or at least a string)
  if (typeof p.name !== 'string') return null;

  // config: structural check — must be an object with version:1
  const config = p.config;
  if (!config || typeof config !== 'object') return null;

  const c = config as Record<string, unknown>;
  if (c.version !== 1) return null;

  // theme: object with four string colour fields
  if (!c.theme || typeof c.theme !== 'object') return null;
  const theme = c.theme as Record<string, unknown>;
  if (
    typeof theme.primaryColor !== 'string' ||
    typeof theme.secondaryColor !== 'string' ||
    typeof theme.backgroundColor !== 'string' ||
    typeof theme.textColor !== 'string'
  ) {
    return null;
  }

  // typography: object with headingFont + bodyFont strings
  if (!c.typography || typeof c.typography !== 'object') return null;
  const typo = c.typography as Record<string, unknown>;
  if (typeof typo.headingFont !== 'string' || typeof typo.bodyFont !== 'string') {
    return null;
  }

  // sections: array
  if (!Array.isArray(c.sections)) return null;

  if (p.assets !== undefined) {
    if (!Array.isArray(p.assets) || p.assets.length > 36) return null;
    let bytes = 0;
    const positions = new Set<string>();
    for (const asset of p.assets) {
      if (!asset || typeof asset !== 'object') return null;
      const a = asset as Record<string, unknown>;
      if (!['thumbnail', 'background', 'ornament', 'music', 'image'].includes(a.slot as string) || !Number.isInteger(a.order) || (a.order as number) < 0 || !(a.blob instanceof Blob)) return null;
      const maxOrder = a.slot === 'image' ? 23 : a.slot === 'ornament' ? 7 : 0;
      if ((a.order as number) > maxOrder) return null;
      const position = `${a.slot}:${a.order}`;
      if (positions.has(position)) return null;
      positions.add(position);
      const allowed =
        a.slot === 'music'
          ? ['audio/mpeg']
          : a.slot === 'background'
            ? ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm']
            : ['image/png', 'image/jpeg', 'image/webp'];
      const maxSize =
        a.slot === 'music'
          ? 10 * 1024 * 1024
          : a.blob.type.startsWith('video/')
            ? 8 * 1024 * 1024
            : 5 * 1024 * 1024;
      if (!allowed.includes(a.blob.type) || a.blob.size > maxSize) return null;
      bytes += a.blob.size;
    }
    if (bytes > 30 * 1024 * 1024) return null;
  }

  const payloadOut: PreviewMessagePayload = {
    name: p.name as string,
    config: config as TemplateConfigV1,
    assets: p.assets as PreviewMessagePayload['assets'],
  };

  // Editor UI state: copy only well-formed values; anything else is ignored.
  if (p.previewFocus === 'cover' || p.previewFocus === 'page') {
    payloadOut.previewFocus = p.previewFocus;
  }
  if (typeof p.replayNonce === 'number' && Number.isFinite(p.replayNonce)) {
    payloadOut.replayNonce = p.replayNonce;
  }
  const selectedLayerId = parseOptionalId(p.selectedLayerId);
  if (selectedLayerId !== undefined) payloadOut.selectedLayerId = selectedLayerId;
  const scrollToSectionId = parseOptionalId(p.scrollToSectionId);
  if (scrollToSectionId !== undefined) payloadOut.scrollToSectionId = scrollToSectionId;
  const selectedBlockId = parseOptionalId(p.selectedBlockId);
  if (selectedBlockId !== undefined) payloadOut.selectedBlockId = selectedBlockId;
  const scrollToBlockId = parseOptionalId(p.scrollToBlockId);
  if (scrollToBlockId !== undefined) payloadOut.scrollToBlockId = scrollToBlockId;

  return {
    type: PREVIEW_MESSAGE_TYPE,
    version: PREVIEW_PROTOCOL_VERSION,
    payload: payloadOut,
  };
}

/** null clears the value; a short id string is kept; anything else is ignored. */
function parseOptionalId(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string' && value.length > 0 && value.length <= 120) return value;
  return undefined;
}

/**
 * Validate the event.origin against the configured trusted admin origin.
 *
 * The trustedOrigin MUST be supplied from a server-side environment variable
 * (NEXT_PUBLIC_TRUSTED_ADMIN_ORIGIN) baked in at build time.
 * It is never derived from request headers.
 */
export function isTrustedOrigin(
  eventOrigin: string,
  trustedOrigin: string,
): boolean {
  if (!trustedOrigin) return false;
  // Exact string match — no wildcard, no prefix
  return eventOrigin === trustedOrigin;
}
