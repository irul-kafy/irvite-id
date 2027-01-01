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

import { parsePreviewEvent, type PreviewEventData } from './preview-event-data';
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
  selectedLayerIds?: string[];
  layoutLocked?: boolean;
  /** Studio "Coba" mode: element interactions run in the preview. Boolean only. */
  interactionsLive?: boolean;
  scrollToSectionId?: string | null;
  selectedBlockId?: string | null;
  scrollToBlockId?: string | null;
  /** Where the timeline of a Panggung 3D block stands (percent of the journey). */
  scenePoint?: { blockId: string; at: number } | null;
  /** `rev`: the studio's revision of the file; changes when the file is replaced. */
  assets?: Array<{ slot: PreviewAssetSlot; order: number; blob: Blob; rev?: string }>;
  /** Delta mode: reuse the previously sent asset blobs/URLs without re-transferring them. */
  assetsUnchanged?: boolean;
  /** The event whose design is open; without it the preview shows the sample couple. */
  event?: PreviewEventData;
  /** Delta mode: reuse the previously sent event data without re-transferring media blobs. */
  eventUnchanged?: boolean;
  /** Monotonic counter incremented when `config` changes (lets preview skip normalizeConfig on selection-only updates). */
  configRev?: number;
}

export type PreviewAssetSlot = 'thumbnail' | 'background' | 'ornament' | 'music' | 'image' | 'video' | 'videoPoster';

const MB = 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];

/** Mirrors the server's template asset limits (spec §15). */
export const PREVIEW_ASSET_RULES = {
  /** Every slot filled: thumbnail, background, music, 8 ornaments, 24 images, 3 videos, 3 posters. */
  maxAssets: 41,
  totalBytes: 150 * MB,
  imageBytes: 5 * MB,
  audioBytes: 10 * MB,
  videoBytes: 30 * MB,
  /** The legacy template-level `background` slot keeps its old video limit. */
  legacyBackgroundVideoBytes: 8 * MB,
} as const;

const MAX_ORDER: Record<PreviewAssetSlot, number> = {
  thumbnail: 0,
  background: 0,
  music: 0,
  ornament: 7,
  image: 23,
  video: 2,
  videoPoster: 2,
};

/** Allowed mime types and byte limit for one asset, or null when the slot is unknown. */
function assetRule(slot: string, type: string): { types: string[]; maxBytes: number } | null {
  switch (slot) {
    case 'music':
      return { types: ['audio/mpeg'], maxBytes: PREVIEW_ASSET_RULES.audioBytes };
    case 'background':
      return {
        types: [...IMAGE_TYPES, ...VIDEO_TYPES],
        maxBytes: type.startsWith('video/')
          ? PREVIEW_ASSET_RULES.legacyBackgroundVideoBytes
          : PREVIEW_ASSET_RULES.imageBytes,
      };
    case 'video':
      return { types: VIDEO_TYPES, maxBytes: PREVIEW_ASSET_RULES.videoBytes };
    case 'thumbnail':
    case 'ornament':
    case 'image':
    case 'videoPoster':
      return { types: IMAGE_TYPES, maxBytes: PREVIEW_ASSET_RULES.imageBytes };
    default:
      return null;
  }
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
    if (!Array.isArray(p.assets) || p.assets.length > PREVIEW_ASSET_RULES.maxAssets) return null;
    let bytes = 0;
    const positions = new Set<string>();
    for (const asset of p.assets) {
      if (!asset || typeof asset !== 'object') return null;
      const a = asset as Record<string, unknown>;
      if (typeof a.slot !== 'string' || !Number.isInteger(a.order) || (a.order as number) < 0 || !(a.blob instanceof Blob)) return null;
      if (a.rev !== undefined && (typeof a.rev !== 'string' || a.rev.length > 64)) return null;
      const rule = assetRule(a.slot, a.blob.type);
      if (!rule) return null;
      if ((a.order as number) > MAX_ORDER[a.slot as PreviewAssetSlot]) return null;
      const position = `${a.slot}:${a.order}`;
      if (positions.has(position)) return null;
      positions.add(position);
      if (!rule.types.includes(a.blob.type) || a.blob.size > rule.maxBytes) return null;
      bytes += a.blob.size;
    }
    if (bytes > PREVIEW_ASSET_RULES.totalBytes) return null;
  }

  const payloadOut: PreviewMessagePayload = {
    name: p.name as string,
    config: config as TemplateConfigV1,
    assets: p.assets as PreviewMessagePayload['assets'],
  };

  const event = p.event === undefined ? null : parsePreviewEvent(p.event);
  if (event) payloadOut.event = event;

  // Editor UI state: copy only well-formed values; anything else is ignored.
  if (p.previewFocus === 'cover' || p.previewFocus === 'page') {
    payloadOut.previewFocus = p.previewFocus;
  }
  if (typeof p.replayNonce === 'number' && Number.isFinite(p.replayNonce)) {
    payloadOut.replayNonce = p.replayNonce;
  }
  const selectedLayerId = parseOptionalId(p.selectedLayerId);
  if (selectedLayerId !== undefined) payloadOut.selectedLayerId = selectedLayerId;
  if (Array.isArray(p.selectedLayerIds)) {
    const ids: string[] = [];
    for (const rawId of p.selectedLayerIds) {
      if (typeof rawId === 'string' && rawId.length > 0 && rawId.length <= 120 && !ids.includes(rawId)) {
        ids.push(rawId);
      }
      if (ids.length >= 40) break;
    }
    payloadOut.selectedLayerIds = ids;
  }
  if (typeof p.layoutLocked === 'boolean') {
    payloadOut.layoutLocked = p.layoutLocked;
  }
  if (typeof p.interactionsLive === 'boolean') {
    payloadOut.interactionsLive = p.interactionsLive;
  }
  const scrollToSectionId = parseOptionalId(p.scrollToSectionId);
  if (scrollToSectionId !== undefined) payloadOut.scrollToSectionId = scrollToSectionId;
  const selectedBlockId = parseOptionalId(p.selectedBlockId);
  if (selectedBlockId !== undefined) payloadOut.selectedBlockId = selectedBlockId;
  const scrollToBlockId = parseOptionalId(p.scrollToBlockId);
  if (scrollToBlockId !== undefined) payloadOut.scrollToBlockId = scrollToBlockId;
  if (p.scenePoint === null) {
    payloadOut.scenePoint = null;
  } else if (p.scenePoint && typeof p.scenePoint === 'object') {
    const point = p.scenePoint as Record<string, unknown>;
    const blockId = parseOptionalId(point.blockId);
    if (blockId && typeof point.at === 'number' && Number.isFinite(point.at)) {
      payloadOut.scenePoint = { blockId, at: Math.min(100, Math.max(0, point.at)) };
    }
  }
  if (typeof p.assetsUnchanged === 'boolean') {
    payloadOut.assetsUnchanged = p.assetsUnchanged;
  }
  if (typeof p.eventUnchanged === 'boolean') {
    payloadOut.eventUnchanged = p.eventUnchanged;
  }
  if (typeof p.configRev === 'number' && Number.isInteger(p.configRev) && p.configRev >= 0) {
    payloadOut.configRev = p.configRev;
  }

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

/** Exact whitelist match against explicitly configured preview parent origins (no wildcard). */
export function isTrustedPreviewOrigin(
  eventOrigin: string,
  allowedOrigins: readonly string[],
): boolean {
  if (!eventOrigin || eventOrigin.includes('*')) return false;
  return allowedOrigins.some(
    (allowed) => Boolean(allowed) && !allowed.includes('*') && eventOrigin === allowed,
  );
}

// ── Studio ↔ preview interaction messages (blocks studio) ──────────────────────

export interface StudioHitTestMessage {
  type: 'STUDIO_HIT_TEST';
  version: typeof PREVIEW_PROTOCOL_VERSION;
  /** Point in the iframe's own viewport (CSS px). */
  clientX: number;
  clientY: number;
}

export interface PreviewHitResultMessage {
  type: 'PREVIEW_HIT_RESULT';
  version: typeof PREVIEW_PROTOCOL_VERSION;
  /** Block under the point, or null when none. */
  blockId: string | null;
  /** Y within that block, in design px (390-wide frame). */
  yPx: number;
}

export interface PreviewElementRectValue {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PreviewElementRectMessage {
  type: 'PREVIEW_ELEMENT_RECT';
  version: typeof PREVIEW_PROTOCOL_VERSION;
  elementId: string;
  /** Rect in iframe viewport px; null when the element is not visible (or being dragged). */
  rect: PreviewElementRectValue | null;
  /** Rendered height (design px) of each selected element, for align/distribute of auto-height text. */
  heights?: Record<string, number>;
}

/** Most elements in one selection, and the largest element height the API accepts. */
const MAX_REPORTED_HEIGHTS = 40;
const MAX_ELEMENT_HEIGHT_PX = 2400;

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isShortId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 120;

function header(data: unknown, type: string): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null;
  const msg = data as Record<string, unknown>;
  if (msg.type !== type || msg.version !== PREVIEW_PROTOCOL_VERSION) return null;
  return msg;
}

export function parseStudioHitTest(data: unknown): StudioHitTestMessage | null {
  const msg = header(data, 'STUDIO_HIT_TEST');
  if (!msg || !isFiniteNumber(msg.clientX) || !isFiniteNumber(msg.clientY)) return null;
  return { type: 'STUDIO_HIT_TEST', version: PREVIEW_PROTOCOL_VERSION, clientX: msg.clientX, clientY: msg.clientY };
}

export function parsePreviewHitResult(data: unknown): PreviewHitResultMessage | null {
  const msg = header(data, 'PREVIEW_HIT_RESULT');
  if (!msg) return null;
  if (msg.blockId !== null && !isShortId(msg.blockId)) return null;
  if (!isFiniteNumber(msg.yPx)) return null;
  return { type: 'PREVIEW_HIT_RESULT', version: PREVIEW_PROTOCOL_VERSION, blockId: msg.blockId as string | null, yPx: msg.yPx };
}

function parseRect(raw: unknown): PreviewElementRectValue | null | undefined {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (!isFiniteNumber(r.x) || !isFiniteNumber(r.y) || !isFiniteNumber(r.width) || !isFiniteNumber(r.height)) {
    return undefined;
  }
  if (r.width < 0 || r.height < 0) return undefined;
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** Keep short ids with finite heights in 0..2400; null when nothing usable. */
function parseHeights(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, number> = {};
  let n = 0;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_REPORTED_HEIGHTS) break;
    if (!isShortId(id) || !isFiniteNumber(v) || v <= 0 || v > MAX_ELEMENT_HEIGHT_PX) continue;
    out[id] = v;
    n += 1;
  }
  return n > 0 ? out : null;
}

export function parsePreviewElementRect(data: unknown): PreviewElementRectMessage | null {
  const msg = header(data, 'PREVIEW_ELEMENT_RECT');
  if (!msg || !isShortId(msg.elementId)) return null;
  const rect = parseRect(msg.rect);
  if (rect === undefined) return null;
  const out: PreviewElementRectMessage = { type: 'PREVIEW_ELEMENT_RECT', version: PREVIEW_PROTOCOL_VERSION, elementId: msg.elementId, rect };
  const heights = parseHeights(msg.heights);
  if (heights) out.heights = heights;
  return out;
}

export function buildPreviewHitResult(blockId: string | null, yPx: number): PreviewHitResultMessage {
  return { type: 'PREVIEW_HIT_RESULT', version: PREVIEW_PROTOCOL_VERSION, blockId, yPx };
}

export function buildPreviewElementRect(
  elementId: string,
  rect: PreviewElementRectValue | null,
  heights?: Record<string, number>,
): PreviewElementRectMessage {
  const msg: PreviewElementRectMessage = { type: 'PREVIEW_ELEMENT_RECT', version: PREVIEW_PROTOCOL_VERSION, elementId, rect };
  if (heights && Object.keys(heights).length > 0) msg.heights = heights;
  return msg;
}

// ── Keyboard forwarding (Fase C1) ─────────────────────────────────────────────
// A click in the cross-origin preview moves keyboard focus into this iframe, so the
// studio's own keydown listener never sees its shortcuts. The preview forwards them.

export interface PreviewKeydownMessage {
  type: 'PREVIEW_KEYDOWN';
  version: typeof PREVIEW_PROTOCOL_VERSION;
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Ctrl/Cmd letters the studio handles: copy, paste, duplicate, group, undo, redo. */
const FORWARDED_MOD_LETTERS = new Set(['c', 'v', 'd', 'g', 'z', 'y']);
/** Plain keys the studio handles: delete, nudge, clear selection. */
const FORWARDED_PLAIN_KEYS = new Set(['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape']);

export interface PreviewKeyInput {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  /** Focus is in an input, textarea, select or contenteditable inside the preview. */
  targetIsEditable: boolean;
}

/** The message to forward for a keydown in the preview, or null when the studio does not use the key. */
export function buildPreviewKeydown(ev: PreviewKeyInput): PreviewKeydownMessage | null {
  if (ev.targetIsEditable || typeof ev.key !== 'string') return null;
  const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  const mod = ev.ctrlKey || ev.metaKey;
  const forwarded = key.length === 1 ? mod && FORWARDED_MOD_LETTERS.has(key) : FORWARDED_PLAIN_KEYS.has(key);
  if (!forwarded) return null;
  return {
    type: 'PREVIEW_KEYDOWN',
    version: PREVIEW_PROTOCOL_VERSION,
    key,
    ctrlKey: Boolean(ev.ctrlKey),
    metaKey: Boolean(ev.metaKey),
    shiftKey: Boolean(ev.shiftKey),
    altKey: Boolean(ev.altKey),
  };
}

/**
 * Whether the preview should cancel the browser default for a forwarded key:
 * Ctrl+G / Ctrl+D (find next, bookmark) always; arrows and Delete/Backspace only
 * while something is selected (otherwise arrows keep scrolling the preview).
 */
export function previewKeyPreventsDefault(msg: PreviewKeydownMessage, hasSelection: boolean): boolean {
  if (msg.key === 'g' || msg.key === 'd') return true;
  if (msg.key.length === 1) return false;
  if (msg.key === 'Escape') return false;
  return hasSelection;
}
