'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { buildPreviewMessage, type EditorSnapshot } from '../../utils/template-studio-model';
import { fontSizeRange } from '../../utils/text-style';
import type { AnchorY } from '../../utils/studio-blocks';
import { blobRevision } from '../../utils/preview-assets';
import type { ShortcutEvent } from '../../utils/studio-shortcuts';
import type { PreviewEventData } from '../../utils/preview-event-data';

export type PreviewAssetSlot = 'thumbnail' | 'background' | 'ornament' | 'image' | 'music' | 'video' | 'videoPoster';

export interface PreviewBridgeAsset {
  slot: PreviewAssetSlot;
  order: number;
  blob: Blob;
}

export interface ElementTransformPatch {
  x?: number;
  y?: number;
  width?: number;
  heightPx?: number;
  fontSizePx?: number;
  rotation?: number;
  anchorY?: AnchorY;
  /** Photo focal point, percent 0..100. */
  focalX?: number;
  focalY?: number;
  /** Inline canvas text edit (double-click / double-tap). */
  text?: string;
}

export interface PreviewBridgeOptions {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  /** Exact origin of the preview app; messages from any other origin are dropped. */
  origin: string;
  snapshot: EditorSnapshot;
  previewFocus: 'cover' | 'page';
  replayNonce: number;
  selectedBlockId: string | null;
  selectedElementId: string | null;
  selectedElementIds?: string[];
  layoutLocked?: boolean;
  /** Coba mode (Fase D1): the preview runs click actions and nothing is selectable or draggable. */
  interactionsLive?: boolean;
  scrollToBlockId: string | null;
  scrollToSectionId?: string | null;
  /** Panggung 3D: journey position the canvas shows for this block. */
  scenePoint?: { blockId: string; at: number } | null;
  assets: PreviewBridgeAsset[];
  /** The event whose design is shown; without it the preview shows the sample couple. */
  event?: PreviewEventData;
  onBlockSelected?: (blockId: string) => void;
  onElementTransform?: (blockId: string, elementId: string, patch: ElementTransformPatch) => void;
  onElementsTransform?: (
    blockId: string,
    transforms: Array<{ elementId: string; patch: ElementTransformPatch }>,
  ) => void;
  onLayerSelected?: (layerId: string | null, opts?: { shiftKey: boolean; memberOnly: boolean }) => void;
  onMultiSelect?: (blockId: string, elementIds: string[]) => void;
  /** Answer to `hitTest`: the block under the point (null = none) and y in design px. */
  onHitResult?: (blockId: string | null, yPx: number) => void;
  /**
   * Rect (iframe viewport px) of the selected element; null when it is not visible.
   * `heights`: rendered height (design px) of each selected element, when the preview measured it.
   */
  onElementRect?: (elementId: string, rect: PreviewElementRect | null, heights?: Record<string, number>) => void;
  /** A studio shortcut pressed while keyboard focus was inside the preview iframe. */
  onPreviewKeyDown?: (ev: ShortcutEvent & { altKey: boolean }) => void;
  /** Cover fallback opener clicked in edit mode: convert it into a real editable button element. */
  onMaterializeDefaultOpener?: () => void;
}

export interface PreviewElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PreviewStatus = 'loading' | 'ready' | 'error';

const ANCHORS: readonly AnchorY[] = ['top', 'center', 'bottom'];

function isId(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= 120;
}

function clampFontSizeByRevision(px: number, revision: 1 | 2): number {
  const { min, max } = fontSizeRange(revision);
  return Math.min(max, Math.max(min, px));
}

/** Keep only finite numeric fields and a known anchor; null when nothing usable. */
export function sanitizeTransformPatch(raw: unknown, revision: 1 | 2 = 2): ElementTransformPatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: ElementTransformPatch = {};
  for (const key of ['width', 'rotation'] as const) {
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
  }
  // x/y stay inside the API range (-200..2600) so a save never returns 400.
  for (const key of ['x', 'y'] as const) {
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(2600, Math.max(-200, v));
  }
  if (typeof r.heightPx === 'number' && Number.isFinite(r.heightPx)) out.heightPx = Math.min(2400, Math.max(8, r.heightPx));
  if (typeof r.fontSizePx === 'number' && Number.isFinite(r.fontSizePx)) out.fontSizePx = clampFontSizeByRevision(r.fontSizePx, revision);
  for (const key of ['focalX', 'focalY'] as const) {
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(100, Math.max(0, v));
  }
  if (typeof r.anchorY === 'string' && (ANCHORS as readonly string[]).includes(r.anchorY)) {
    out.anchorY = r.anchorY as AnchorY;
  }
  if (typeof r.text === 'string') {
    out.text = r.text.slice(0, 500);
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function sanitizeHitResult(raw: unknown): { blockId: string | null; yPx: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.blockId !== null && !isId(r.blockId)) return null;
  if (typeof r.yPx !== 'number' || !Number.isFinite(r.yPx)) return null;
  return { blockId: r.blockId as string | null, yPx: r.yPx };
}

/** Measured element heights: short ids, finite 0 < h <= 2400, at most 40; null when none usable. */
function sanitizeHeights(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, number> = {};
  let n = 0;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 40) break;
    if (!isId(id) || typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 2400) continue;
    out[id] = v;
    n += 1;
  }
  return n > 0 ? out : null;
}

export function sanitizeElementRect(
  raw: unknown,
): { elementId: string; rect: PreviewElementRect | null; heights?: Record<string, number> } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isId(r.elementId)) return null;
  const heights = sanitizeHeights(r.heights);
  if (r.rect === null) return heights ? { elementId: r.elementId, rect: null, heights } : { elementId: r.elementId, rect: null };
  if (!r.rect || typeof r.rect !== 'object') return null;
  const rect = r.rect as Record<string, unknown>;
  const out: Partial<PreviewElementRect> = {};
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    const v = rect[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    out[key] = v;
  }
  if ((out.width as number) < 0 || (out.height as number) < 0) return null;
  const res: { elementId: string; rect: PreviewElementRect; heights?: Record<string, number> } = {
    elementId: r.elementId,
    rect: out as PreviewElementRect,
  };
  if (heights) res.heights = heights;
  return res;
}

const PREVIEW_MOD_LETTERS = new Set(['c', 'v', 'd', 'g', 'z', 'y']);
const PREVIEW_PLAIN_KEYS = new Set(['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape']);

/**
 * PREVIEW_KEYDOWN: only the studio's shortcut keys (Ctrl/Cmd + c/v/d/g/z/y, Delete,
 * Backspace, arrows, Escape) with strict boolean modifiers. The preview already skips
 * keys typed into its own editable fields, so `targetIsInput` is always false.
 */
export function sanitizePreviewKeydown(raw: unknown): (ShortcutEvent & { altKey: boolean }) | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.key !== 'string' || r.key.length === 0 || r.key.length > 16) return null;
  const ctrlKey = r.ctrlKey === true;
  const metaKey = r.metaKey === true;
  const key = r.key.length === 1 ? r.key.toLowerCase() : r.key;
  const allowed = key.length === 1 ? (ctrlKey || metaKey) && PREVIEW_MOD_LETTERS.has(key) : PREVIEW_PLAIN_KEYS.has(key);
  if (!allowed) return null;
  return { key, ctrlKey, metaKey, shiftKey: r.shiftKey === true, altKey: r.altKey === true, targetIsInput: false };
}

export function sanitizeMultiSelect(raw: unknown): { blockId: string; elementIds: string[] } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isId(r.blockId) || !Array.isArray(r.elementIds)) return null;
  const ids: string[] = [];
  for (const item of r.elementIds) {
    if (isId(item) && !ids.includes(item)) ids.push(item);
    if (ids.length >= 40) break;
  }
  return { blockId: r.blockId, elementIds: ids };
}

export function sanitizeElementsTransform(
  raw: unknown,
  revision: 1 | 2 = 2,
): { blockId: string; transforms: Array<{ elementId: string; patch: ElementTransformPatch }> } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isId(r.blockId) || !Array.isArray(r.transforms)) return null;
  const transforms: Array<{ elementId: string; patch: ElementTransformPatch }> = [];
  for (const entry of r.transforms) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (!isId(rec.elementId)) continue;
    const patch = sanitizeTransformPatch(rec.patch, revision);
    if (patch) transforms.push({ elementId: rec.elementId, patch });
    if (transforms.length >= 40) break;
  }
  return transforms.length > 0 ? { blockId: r.blockId, transforms } : null;
}

export function sanitizeLayerSelected(
  raw: unknown,
): { layerId: string | null; shiftKey: boolean; memberOnly: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const payload = data.payload as Record<string, unknown> | undefined;
  const rawId = data.layerId !== undefined ? data.layerId : payload?.layerId;
  const shiftKey = Boolean(data.shiftKey);
  const memberOnly = Boolean(data.memberOnly);
  if (rawId === null || rawId === undefined) {
    return { layerId: null, shiftKey, memberOnly };
  }
  if (!isId(rawId)) return null;
  return { layerId: rawId, shiftKey, memberOnly };
}

/** True when two preview rects are equal within 0.5 px (prevents scroll-driven parent re-renders). */
export function samePreviewRect(a: PreviewElementRect | null, b: PreviewElementRect | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return (
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
}

/** Merges measured element heights, returning `prev` unchanged when every value is within 0.5 px. */
export function mergeMeasuredHeights(
  prev: ReadonlyMap<string, number>,
  heights: Record<string, number>,
): ReadonlyMap<string, number> {
  let changed = false;
  for (const [id, h] of Object.entries(heights)) {
    const cur = prev.get(id);
    if (cur === undefined || Math.abs(cur - h) >= 0.5) {
      changed = true;
      break;
    }
  }
  if (!changed) return prev;
  const next = new Map(prev);
  for (const [id, h] of Object.entries(heights)) next.set(id, h);
  return next;
}

export interface BridgeMessageInput {
  snapshot: EditorSnapshot;
  previewFocus: 'cover' | 'page';
  replayNonce: number;
  selectedBlockId: string | null;
  selectedElementId: string | null;
  selectedElementIds: string[];
  layoutLocked: boolean;
  interactionsLive: boolean;
  scrollToBlockId: string | null;
  scrollToSectionId: string | null;
  scenePoint?: { blockId: string; at: number } | null;
  assets: PreviewBridgeAsset[];
  event?: PreviewEventData;
  /** Delta mode: skip re-sending unchanged asset blobs. */
  omitAssets?: boolean;
  /** Delta mode: skip re-sending unchanged event payload/media blobs. */
  omitEvent?: boolean;
  /** Monotonic counter for snapshot/config identity. */
  configRev?: number;
}

/**
 * The TEMPLATE_PREVIEW_UPDATE message posted to the preview. `interactionsLive` is always sent
 * as a boolean: the preview keeps its last value when the field is missing.
 */
export function buildBridgeMessage(input: BridgeMessageInput) {
  const base = buildPreviewMessage(input.snapshot);
  const payload: typeof base.payload & {
    previewFocus: 'cover' | 'page';
    replayNonce: number;
    selectedLayerId: string | null;
    selectedLayerIds: string[];
    layoutLocked: boolean;
    interactionsLive: boolean;
    scrollToSectionId: string | null;
    selectedBlockId: string | null;
    scrollToBlockId: string | null;
    scenePoint: { blockId: string; at: number } | null;
    assets?: Array<{ slot: PreviewAssetSlot; order: number; blob: Blob; rev: string }>;
    assetsUnchanged?: boolean;
    event?: PreviewEventData;
    eventUnchanged?: boolean;
    configRev?: number;
  } = {
    ...base.payload,
    previewFocus: input.previewFocus,
    replayNonce: input.replayNonce,
    selectedLayerId: input.selectedElementId,
    selectedLayerIds: input.selectedElementIds,
    layoutLocked: input.layoutLocked,
    interactionsLive: input.interactionsLive,
    scrollToSectionId: input.scrollToSectionId,
    selectedBlockId: input.selectedBlockId,
    scrollToBlockId: input.scrollToBlockId,
    scenePoint: input.scenePoint ?? null,
  };
  if (input.omitAssets) {
    payload.assetsUnchanged = true;
  } else {
    payload.assets = input.assets.map(({ slot, order, blob }) => ({ slot, order, blob, rev: blobRevision(blob) }));
  }
  if (input.omitEvent) {
    payload.eventUnchanged = true;
  } else if (input.event) {
    payload.event = input.event;
  }
  if (input.configRev !== undefined) {
    payload.configRev = input.configRev;
  }
  return {
    ...base,
    payload,
  };
}

/**
 * Studio ↔ preview iframe bridge.
 * The iframe counts as 'ready' only after it posts PREVIEW_READY; every READY bumps a
 * nonce so the current snapshot is re-sent (the preview may hydrate after onLoad).
 */
export function usePreviewBridge(opts: PreviewBridgeOptions) {
  const {
    iframeRef,
    origin,
    snapshot,
    previewFocus,
    replayNonce,
    selectedBlockId,
    selectedElementId,
    selectedElementIds = [],
    layoutLocked = false,
    interactionsLive = false,
    scrollToBlockId,
    scrollToSectionId = null,
    scenePoint = null,
    assets,
    event,
  } = opts;

  // Plain values: a new object on every render must not send a new message.
  const sceneBlockId = scenePoint?.blockId ?? null;
  const sceneAt = scenePoint?.at ?? 0;

  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [handshakeNonce, setHandshakeNonce] = useState(0);
  const supportsDeltaRef = useRef(false);
  const configRevRef = useRef(0);
  const prevSnapshotRef = useRef<EditorSnapshot | null>(null);
  const lastSentRef = useRef<{
    handshakeNonce: number;
    assets: PreviewBridgeAsset[] | null;
    event: PreviewEventData | undefined | symbol;
  }>({ handshakeNonce: -1, assets: null, event: Symbol('unset') });

  // Callbacks live in a ref so the message listener is attached once.
  const handlersRef = useRef(opts);
  useEffect(() => {
    handlersRef.current = opts;
  });

  const send = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !origin) return;
    if (prevSnapshotRef.current !== snapshot) {
      prevSnapshotRef.current = snapshot;
      configRevRef.current += 1;
    }
    const canDelta = supportsDeltaRef.current && lastSentRef.current.handshakeNonce === handshakeNonce;
    const omitAssets = canDelta && lastSentRef.current.assets === assets;
    const omitEvent = canDelta && lastSentRef.current.event === event;
    try {
      win.postMessage(
        buildBridgeMessage({
          snapshot,
          previewFocus,
          replayNonce,
          selectedBlockId,
          selectedElementId,
          selectedElementIds,
          layoutLocked,
          interactionsLive,
          scrollToBlockId,
          scrollToSectionId,
          scenePoint: sceneBlockId === null ? null : { blockId: sceneBlockId, at: sceneAt },
          assets,
          event,
          omitAssets,
          omitEvent,
          configRev: supportsDeltaRef.current ? configRevRef.current : undefined,
        }),
        origin,
      );
      lastSentRef.current = { handshakeNonce, assets, event };
    } catch {
      // Ignore cross-origin postMessage failure
    }
  }, [
    iframeRef,
    origin,
    snapshot,
    previewFocus,
    replayNonce,
    selectedElementId,
    selectedElementIds,
    layoutLocked,
    interactionsLive,
    scrollToSectionId,
    selectedBlockId,
    scrollToBlockId,
    sceneBlockId,
    sceneAt,
    assets,
    event,
    handshakeNonce,
  ]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;
      const h = handlersRef.current;
      const previewRevision = (): 1 | 2 => (h.snapshot.config.renderRevision === 2 ? 2 : 1);

      switch (data.type) {
        case 'PREVIEW_READY':
          supportsDeltaRef.current = data.supportsDelta === true;
          lastSentRef.current = { handshakeNonce: -1, assets: null, event: Symbol('unset') };
          setStatus('ready');
          setHandshakeNonce((n) => n + 1);
          break;
        case 'PREVIEW_BLOCK_SELECTED':
          if (isId(data.blockId)) h.onBlockSelected?.(data.blockId);
          break;
        case 'PREVIEW_MATERIALIZE_DEFAULT_OPENER':
          h.onMaterializeDefaultOpener?.();
          break;
        case 'PREVIEW_ELEMENT_TRANSFORM': {
          if (!isId(data.blockId) || !isId(data.elementId)) return;
          const patch = sanitizeTransformPatch(data.patch, previewRevision());
          if (patch) h.onElementTransform?.(data.blockId, data.elementId, patch);
          break;
        }
        case 'PREVIEW_ELEMENTS_TRANSFORM': {
          const res = sanitizeElementsTransform(data, previewRevision());
          if (res) h.onElementsTransform?.(res.blockId, res.transforms);
          break;
        }
        case 'PREVIEW_MULTI_SELECT': {
          const res = sanitizeMultiSelect(data);
          if (res) h.onMultiSelect?.(res.blockId, res.elementIds);
          break;
        }
        case 'PREVIEW_LAYER_SELECTED': {
          const res = sanitizeLayerSelected(data);
          if (res) {
            h.onLayerSelected?.(res.layerId, { shiftKey: res.shiftKey, memberOnly: res.memberOnly });
          }
          break;
        }
        case 'PREVIEW_HIT_RESULT': {
          const hit = sanitizeHitResult(data);
          if (hit) h.onHitResult?.(hit.blockId, hit.yPx);
          break;
        }
        case 'PREVIEW_ELEMENT_RECT': {
          const res = sanitizeElementRect(data);
          if (res) h.onElementRect?.(res.elementId, res.rect, res.heights);
          break;
        }
        case 'PREVIEW_KEYDOWN': {
          const key = sanitizePreviewKeydown(data);
          if (key) h.onPreviewKeyDown?.(key);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [origin, iframeRef]);

  // Send whenever anything relevant changes, once the preview said READY.
  useEffect(() => {
    if (status === 'ready') send();
  }, [status, send, handshakeNonce]);

  // Retry the initial send briefly in case the iframe hydrates after onLoad.
  useEffect(() => {
    if (status !== 'loading') return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      send();
      if (attempts >= 8) clearInterval(timer);
    }, 600);
    return () => clearInterval(timer);
  }, [status, send]);

  const onIframeLoad = useCallback(() => {
    // Do not mark ready here: wait for PREVIEW_READY from the hydrated preview.
    supportsDeltaRef.current = false;
    lastSentRef.current = { handshakeNonce: -1, assets: null, event: Symbol('unset') };
    send();
  }, [send]);

  const onIframeError = useCallback(() => setStatus('error'), []);

  /** Ask the preview which block is under a point of its own viewport (answer: onHitResult). */
  const hitTest = useCallback(
    (clientX: number, clientY: number) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || !origin || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
      try {
        win.postMessage({ type: 'STUDIO_HIT_TEST', version: 1, clientX, clientY }, origin);
        return true;
      } catch {
        return false;
      }
    },
    [iframeRef, origin],
  );

  return { status, onIframeLoad, onIframeError, hitTest };
}
