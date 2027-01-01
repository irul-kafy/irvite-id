'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import GenericTheme from '../../../renderers/themes/generic';
import { normalizeConfig } from '../../../utils/config-normalizer';
import { buildPreviewData, PREVIEW_UNIQUE_CODE, sampleContent } from '../../../preview/preview-sample-data';
import {
  parsePreviewMessage,
  parseStudioHitTest,
  buildPreviewHitResult,
  buildPreviewElementRect,
  buildPreviewKeydown,
  previewKeyPreventsDefault,
  isTrustedPreviewOrigin,
  type PreviewAssetSlot,
} from '../../../preview/preview-protocol';
import { columnWidth, layoutScale } from '../../../renderers/blocks/block-layout';
import type {
  ElementTransformEntry,
  ElementTransformPatch,
  SelectLayerOptions,
} from '../../../renderers/blocks/BlocksRenderer';
import type { PublicInvitationResponse } from '../../../types/public-invitation';
import { reusePreviewAssetUrls, type PreviewAssetUrlCache, type PreviewAssetWithUrl } from '../../../preview/preview-asset-urls';
import { applyPreviewEvent, type PreviewEventData } from '../../../preview/preview-event-data';
import './preview.css';

// Trusted admin origin — resolved at build time from env, with safe production fallback.
const TRUSTED_ADMIN_ORIGIN =
  process.env.NEXT_PUBLIC_TRUSTED_ADMIN_ORIGIN?.trim() ||
  (process.env.NODE_ENV === 'production'
    ? 'https://irvite-admin.vercel.app'
    : 'http://localhost:3001');

type Status = 'waiting' | 'ready' | 'error';

/** Strictly the configured admin origin and this app's own origin (no wildcards). */
function allowedParentOrigins(): string[] {
  const list = [TRUSTED_ADMIN_ORIGIN];
  if (typeof window !== 'undefined' && window.location.origin) {
    if (!list.includes(window.location.origin)) list.push(window.location.origin);
  }
  return list.filter((origin) => Boolean(origin) && !origin.includes('*'));
}

function initialReadyTargets(allowed: readonly string[]): string[] {
  if (typeof document !== 'undefined' && document.referrer) {
    try {
      const refOrigin = new URL(document.referrer).origin;
      if (isTrustedPreviewOrigin(refOrigin, allowed)) return [refOrigin];
    } catch {
      // Fall back to posting to each explicitly allowed origin.
    }
  }
  return [...allowed];
}

function postToParent(message: object, targetOrigin?: string | null) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return;
  const allowed = allowedParentOrigins();
  const target =
    targetOrigin && isTrustedPreviewOrigin(targetOrigin, allowed)
      ? targetOrigin
      : null;
  const targets = target ? [target] : allowed;
  for (const origin of targets) {
    try {
      window.parent.postMessage(message, origin);
    } catch {
      // ignore
    }
  }
}

/** Block under a viewport point and the point's y inside it in design px. */
function hitTestBlock(clientX: number, clientY: number): { blockId: string | null; yPx: number } {
  const hit = document.elementFromPoint(clientX, clientY);
  const blockEl = hit instanceof Element ? hit.closest<HTMLElement>('[data-block-id]') : null;
  const blockId = blockEl?.dataset.blockId;
  if (!blockEl || !blockId) return { blockId: null, yPx: 0 };
  const scale = layoutScale(columnWidth(window.innerWidth));
  const yPx = (clientY - blockEl.getBoundingClientRect().top) / (scale > 0 ? scale : 1);
  return { blockId, yPx: Number.isFinite(yPx) ? Math.max(0, yPx) : 0 };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

function findElementNode(elementId: string): HTMLElement | null {
  const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(elementId) : elementId.replace(/["\\]/g, '');
  return document.querySelector<HTMLElement>(`[data-element-id="${escaped}"]`);
}

/** `sampleDay` comes from the server, so both sides render the same sample wedding. */
export function PreviewTemplate({ sampleDay }: { sampleDay: string }) {
  const [status, setStatus] = useState<Status>('waiting');

  // The preview renders from sample data + injected config
  const sampleData = buildPreviewData(sampleDay);
  const [previewData, setPreviewData] = useState<PublicInvitationResponse>(sampleData);
  /** The studio sent an event: its data is shown instead of the sample couple. */
  const [realData, setRealData] = useState<boolean>(false);
  const [previewFocus, setPreviewFocus] = useState<'cover' | 'page'>('cover');
  const [replayNonce, setReplayNonce] = useState<number>(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>([]);
  const [layoutLocked, setLayoutLocked] = useState<boolean>(false);
  const [interactionsLive, setInteractionsLive] = useState<boolean>(false);
  const [scrollToSectionId, setScrollToSectionId] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [scrollToBlockId, setScrollToBlockId] = useState<string | null>(null);
  const [scenePoint, setScenePoint] = useState<{ blockId: string; at: number } | null>(null);

  // Ref for source-window & matched parent origin verification — iframe parent is window.parent
  const expectedSourceRef = useRef<WindowProxy | null>(null);
  const parentOriginRef = useRef<string | null>(null);
  const assetUrlsRef = useRef<PreviewAssetUrlCache>(new Map());
  const eventUrlsRef = useRef<PreviewAssetUrlCache>(new Map());
  const lastAssetsRef = useRef<PreviewAssetWithUrl<PreviewAssetSlot>[]>([]);
  const lastEventMediaRef = useRef<string[]>([]);
  const lastPreviewEventRef = useRef<PreviewEventData | undefined>(undefined);
  const lastConfigRevRef = useRef<number | null>(null);

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      // 1. Origin check — exact match against admin origin or own origin
      if (!isTrustedPreviewOrigin(event.origin, allowedParentOrigins())) {
        // Silently ignore — don't log to avoid leaking info
        return;
      }

      // 2. Source check — must be our parent window
      if (event.source !== window.parent) {
        return;
      }

      parentOriginRef.current = event.origin;

      // 3a. Studio drop hit test: answer with the block under the point.
      const hitTest = parseStudioHitTest(event.data);
      if (hitTest) {
        const res = hitTestBlock(hitTest.clientX, hitTest.clientY);
        postToParent(buildPreviewHitResult(res.blockId, res.yPx), event.origin);
        return;
      }

      // 3. Parse and validate message structure
      const msg = parsePreviewMessage(event.data);
      if (!msg) {
        // Silently ignore malformed messages
        return;
      }

      // 4. Skip normalizeConfig + setPreviewData entirely on selection/focus-only delta updates.
      const assetsUnchanged = msg.payload.assetsUnchanged === true && msg.payload.assets === undefined;
      const eventUnchanged = msg.payload.eventUnchanged === true && msg.payload.event === undefined;
      const skipConfigUpdate =
        msg.payload.configRev !== undefined &&
        msg.payload.configRev === lastConfigRevRef.current &&
        assetsUnchanged &&
        eventUnchanged;

      if (!skipConfigUpdate) {
        const safeConfig = normalizeConfig(msg.payload.config);
        let assets = lastAssetsRef.current;
        if (!assetsUnchanged) {
          const nextAssets = reusePreviewAssetUrls(
            assetUrlsRef.current,
            msg.payload.assets ?? [],
            (blob) => URL.createObjectURL(blob),
            (url) => URL.revokeObjectURL(url),
          );
          assetUrlsRef.current = nextAssets.cache;
          assets = nextAssets.assets;
          lastAssetsRef.current = assets;
        }
        let previewEvent = lastPreviewEventRef.current;
        let eventMediaSrcs = lastEventMediaRef.current;
        if (!eventUnchanged) {
          previewEvent = msg.payload.event;
          const eventMedia = reusePreviewAssetUrls(
            eventUrlsRef.current,
            previewEvent?.media ?? [],
            (blob) => URL.createObjectURL(blob),
            (url) => URL.revokeObjectURL(url),
          );
          eventUrlsRef.current = eventMedia.cache;
          eventMediaSrcs = eventMedia.assets.map((asset) => asset.src);
          lastPreviewEventRef.current = previewEvent;
          lastEventMediaRef.current = eventMediaSrcs;
        }
        lastConfigRevRef.current = msg.payload.configRev ?? null;
        setRealData(Boolean(previewEvent));

        setPreviewData({
          ...(previewEvent
            ? applyPreviewEvent(sampleData, previewEvent, eventMediaSrcs)
            : { ...sampleData, event: { ...sampleData.event, content: sampleContent(safeConfig.sampleData, sampleDay) } }),
          template: {
            themeCode: 'GENERIC',
            config: safeConfig as unknown as Record<string, unknown>,
            assets,
          },
        });
      }
      if (msg.payload.previewFocus === 'cover' || msg.payload.previewFocus === 'page') {
        setPreviewFocus(msg.payload.previewFocus);
      }
      if (typeof msg.payload.replayNonce === 'number') {
        setReplayNonce(msg.payload.replayNonce);
      }
      if (msg.payload.selectedLayerId !== undefined) {
        setSelectedLayerId(msg.payload.selectedLayerId ?? null);
      }
      if (msg.payload.selectedLayerIds !== undefined) {
        setSelectedLayerIds(msg.payload.selectedLayerIds);
      } else if (msg.payload.selectedLayerId !== undefined) {
        setSelectedLayerIds(msg.payload.selectedLayerId ? [msg.payload.selectedLayerId] : []);
      }
      if (msg.payload.layoutLocked !== undefined) {
        setLayoutLocked(msg.payload.layoutLocked);
      }
      if (msg.payload.interactionsLive !== undefined) {
        setInteractionsLive(msg.payload.interactionsLive);
      }
      if (msg.payload.scrollToSectionId !== undefined) {
        setScrollToSectionId(msg.payload.scrollToSectionId ?? null);
      }
      if (msg.payload.selectedBlockId !== undefined) {
        setSelectedBlockId(msg.payload.selectedBlockId ?? null);
      }
      if (msg.payload.scrollToBlockId !== undefined) {
        setScrollToBlockId(msg.payload.scrollToBlockId ?? null);
      }
      if (msg.payload.scenePoint !== undefined) {
        setScenePoint(msg.payload.scenePoint);
      }

      setStatus('ready');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    // Store expected source for verification
    expectedSourceRef.current = window.parent !== window ? window.parent : null;

    window.addEventListener('message', handleMessage);

    // Signal to parent that the preview is ready to receive messages
    if (window.parent && window.parent !== window) {
      const allowed = allowedParentOrigins();
      for (const origin of initialReadyTargets(allowed)) {
        try {
          window.parent.postMessage({ type: 'PREVIEW_READY', version: 1, supportsDelta: true }, origin);
        } catch {
          // Best-effort; parent may not be listening yet
        }
      }
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      for (const url of assetUrlsRef.current.values()) URL.revokeObjectURL(url);
      assetUrlsRef.current = new Map();
      for (const url of eventUrlsRef.current.values()) URL.revokeObjectURL(url);
      eventUrlsRef.current = new Map();
    };
  }, [handleMessage]);

  // Selected element rect → studio (floating toolbar). Re-posted after renders, on
  // scroll/resize (rAF-throttled) and once more after enter animations settle.
  // While an element is being dragged the rect is posted as null to hide the toolbar.
  useEffect(() => {
    const activeIds =
      selectedLayerIds.length > 0 ? selectedLayerIds : selectedLayerId ? [selectedLayerId] : [];
    const primaryId = activeIds[0] ?? null;
    if (!primaryId || status !== 'ready') return;
    let frame = 0;
    let dragging = false;
    const post = () => {
      frame = 0;
      if (dragging) return;
      const scale = layoutScale(columnWidth(window.innerWidth));
      const heights: Record<string, number> = {};
      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      for (const id of activeIds) {
        const node = findElementNode(id);
        // Rendered height in design px (offsetHeight ignores rotation): text has no heightPx.
        if (node && node.offsetHeight > 0 && scale > 0) heights[id] = node.offsetHeight / scale;
        const r = node?.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          minL = Math.min(minL, r.left);
          minT = Math.min(minT, r.top);
          maxR = Math.max(maxR, r.right);
          maxB = Math.max(maxB, r.bottom);
        }
      }
      const rect =
        Number.isFinite(minL) && maxR > minL && maxB > minT
          ? { x: minL, y: minT, width: maxR - minL, height: maxB - minT }
          : null;
      postToParent(buildPreviewElementRect(primaryId, rect, heights), parentOriginRef.current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(post);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target.closest('[data-element-id]') : null;
      const hitId = target?.getAttribute('data-element-id');
      if (!hitId || !activeIds.includes(hitId)) return;
      dragging = true;
      postToParent(buildPreviewElementRect(primaryId, null), parentOriginRef.current);
    };
    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      schedule();
    };
    schedule();
    const settle = window.setTimeout(schedule, 900);
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
    };
  }, [selectedLayerId, selectedLayerIds, status, previewData, previewFocus, replayNonce, scenePoint]);

  // Studio shortcuts while focus is inside this iframe (after a canvas click): forward them.
  const hasSelection = selectedLayerIds.length > 0 || Boolean(selectedLayerId);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const msg = buildPreviewKeydown({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        targetIsEditable: isEditableTarget(e.target),
      });
      if (!msg) return;
      // Text the user selected in the preview keeps the browser's own copy.
      if (msg.key === 'c' && (window.getSelection()?.toString() ?? '') !== '') return;
      if (previewKeyPreventsDefault(msg, hasSelection)) e.preventDefault();
      postToParent(msg, parentOriginRef.current);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasSelection]);

  if (status === 'error') {
    return (
      <div className="preview-state preview-state--error" role="alert">
        <p className="preview-state__text">Preview error</p>
      </div>
    );
  }

      const handleSelectLayer = (layerId: string | null, opts?: SelectLayerOptions) => {
        if (!opts?.shiftKey) {
          setSelectedLayerId(layerId);
        }
        postToParent(
          {
            type: 'PREVIEW_LAYER_SELECTED',
            version: 1,
            layerId,
            shiftKey: Boolean(opts?.shiftKey),
            memberOnly: Boolean(opts?.memberOnly),
          },
          parentOriginRef.current,
        );
      };

      const handleMultiSelect = (blockId: string, elementIds: string[]) => {
        setSelectedBlockId(blockId);
        setSelectedLayerIds(elementIds);
        setSelectedLayerId(elementIds[0] ?? null);
        postToStudio({ type: 'PREVIEW_MULTI_SELECT', blockId, elementIds });
      };

      const handleTransformLayer = (
        layerId: string,
        patch: { x?: number; y?: number; width?: number; rotation?: number },
      ) => {
        postToParent(
          { type: 'PREVIEW_LAYER_TRANSFORM', version: 1, layerId, ...patch },
          parentOriginRef.current,
        );
      };

      const postToStudio = (message: Record<string, unknown>) => {
        postToParent({ ...message, version: 1 }, parentOriginRef.current);
      };

      const handleSelectBlock = (blockId: string) => {
        setSelectedBlockId(blockId);
        postToStudio({ type: 'PREVIEW_BLOCK_SELECTED', blockId });
      };

      const handleTransformElement = (
        blockId: string,
        elementId: string,
        patch: ElementTransformPatch,
      ) => {
        postToStudio({ type: 'PREVIEW_ELEMENT_TRANSFORM', blockId, elementId, patch });
      };

      const handleTransformElements = (
        blockId: string,
        transforms: ElementTransformEntry[],
      ) => {
        postToStudio({ type: 'PREVIEW_ELEMENTS_TRANSFORM', blockId, transforms });
      };

      const handleMaterializeDefaultOpener = () => {
        postToStudio({ type: 'PREVIEW_MATERIALIZE_DEFAULT_OPENER' });
      };

      return (
        <div className="preview-host">
          {status === 'waiting' && (
            <div className="preview-state preview-state--waiting" aria-live="polite">
              <div className="preview-state__spinner" aria-hidden="true" />
              <p className="preview-state__text">Menunggu data pratinjau…</p>
            </div>
          )}

          {/* GenericTheme is always rendered so the DOM is ready before the first message */}
          <div
            className="preview-renderer"
            style={{ opacity: status === 'ready' ? 1 : 0, transition: 'opacity 0.3s ease' }}
            aria-hidden={status !== 'ready'}
          >
            <GenericTheme
              key={`${previewFocus}-${replayNonce}`}
              data={previewData}
              uniqueCode={PREVIEW_UNIQUE_CODE}
              isPreview={true}
              realData={realData}
              previewFocus={previewFocus}
              selectedLayerId={selectedLayerId}
              selectedLayerIds={selectedLayerIds}
              layoutLocked={layoutLocked}
              interactionsLive={interactionsLive}
              scrollToSectionId={scrollToSectionId}
              onSelectLayer={handleSelectLayer}
              onMultiSelect={handleMultiSelect}
              onTransformLayer={handleTransformLayer}
              selectedBlockId={selectedBlockId}
              scrollToBlockId={scrollToBlockId}
              scenePoint={scenePoint}
              onSelectBlock={handleSelectBlock}
              onTransformElement={handleTransformElement}
              onTransformElements={handleTransformElements}
              onMaterializeDefaultOpener={handleMaterializeDefaultOpener}
              mode="PERSONAL"
            />
          </div>
        </div>
      );
}
