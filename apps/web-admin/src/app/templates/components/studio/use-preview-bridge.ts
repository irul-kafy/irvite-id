'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { buildPreviewMessage, type EditorSnapshot } from '../../utils/template-studio-model';
import type { AnchorY } from '../../utils/studio-blocks';
import { blobRevision } from '../../utils/preview-assets';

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
  scrollToBlockId: string | null;
  scrollToSectionId?: string | null;
  assets: PreviewBridgeAsset[];
  onBlockSelected?: (blockId: string) => void;
  onElementTransform?: (blockId: string, elementId: string, patch: ElementTransformPatch) => void;
  onLayerSelected?: (layerId: string | null) => void;
  /** Answer to `hitTest`: the block under the point (null = none) and y in design px. */
  onHitResult?: (blockId: string | null, yPx: number) => void;
  /** Rect (iframe viewport px) of the selected element; null when it is not visible. */
  onElementRect?: (elementId: string, rect: PreviewElementRect | null) => void;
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

/** Keep only finite numeric fields and a known anchor; null when nothing usable. */
export function sanitizeTransformPatch(raw: unknown): ElementTransformPatch | null {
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
  if (typeof r.fontSizePx === 'number' && Number.isFinite(r.fontSizePx)) out.fontSizePx = Math.min(72, Math.max(10, r.fontSizePx));
  for (const key of ['focalX', 'focalY'] as const) {
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(100, Math.max(0, v));
  }
  if (typeof r.anchorY === 'string' && (ANCHORS as readonly string[]).includes(r.anchorY)) {
    out.anchorY = r.anchorY as AnchorY;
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

export function sanitizeElementRect(raw: unknown): { elementId: string; rect: PreviewElementRect | null } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isId(r.elementId)) return null;
  if (r.rect === null) return { elementId: r.elementId, rect: null };
  if (!r.rect || typeof r.rect !== 'object') return null;
  const rect = r.rect as Record<string, unknown>;
  const out: Partial<PreviewElementRect> = {};
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    const v = rect[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    out[key] = v;
  }
  if ((out.width as number) < 0 || (out.height as number) < 0) return null;
  return { elementId: r.elementId, rect: out as PreviewElementRect };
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
    scrollToBlockId,
    scrollToSectionId = null,
    assets,
  } = opts;

  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [handshakeNonce, setHandshakeNonce] = useState(0);

  // Callbacks live in a ref so the message listener is attached once.
  const handlersRef = useRef(opts);
  useEffect(() => {
    handlersRef.current = opts;
  });

  const send = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !origin) return;
    try {
      const base = buildPreviewMessage(snapshot);
      win.postMessage(
        {
          ...base,
          payload: {
            ...base.payload,
            previewFocus,
            replayNonce,
            selectedLayerId: selectedElementId,
            scrollToSectionId,
            selectedBlockId,
            scrollToBlockId,
            assets: assets.map(({ slot, order, blob }) => ({ slot, order, blob, rev: blobRevision(blob) })),
          },
        },
        origin,
      );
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
    scrollToSectionId,
    selectedBlockId,
    scrollToBlockId,
    assets,
  ]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;
      const h = handlersRef.current;

      switch (data.type) {
        case 'PREVIEW_READY':
          setStatus('ready');
          setHandshakeNonce((n) => n + 1);
          break;
        case 'PREVIEW_BLOCK_SELECTED':
          if (isId(data.blockId)) h.onBlockSelected?.(data.blockId);
          break;
        case 'PREVIEW_ELEMENT_TRANSFORM': {
          if (!isId(data.blockId) || !isId(data.elementId)) return;
          const patch = sanitizeTransformPatch(data.patch);
          if (patch) h.onElementTransform?.(data.blockId, data.elementId, patch);
          break;
        }
        case 'PREVIEW_LAYER_SELECTED': {
          // The preview posts layerId at the top level; older builds nested it in payload.
          const payload = data.payload as Record<string, unknown> | undefined;
          const raw = data.layerId !== undefined ? data.layerId : payload?.layerId;
          if (raw === null || raw === undefined) h.onLayerSelected?.(null);
          else if (isId(raw)) h.onLayerSelected?.(raw);
          break;
        }
        case 'PREVIEW_HIT_RESULT': {
          const hit = sanitizeHitResult(data);
          if (hit) h.onHitResult?.(hit.blockId, hit.yPx);
          break;
        }
        case 'PREVIEW_ELEMENT_RECT': {
          const res = sanitizeElementRect(data);
          if (res) h.onElementRect?.(res.elementId, res.rect);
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
