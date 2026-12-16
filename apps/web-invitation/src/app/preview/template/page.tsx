'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import GenericTheme from '../../../renderers/themes/generic';
import { normalizeConfig } from '../../../utils/config-normalizer';
import { buildPreviewData, PREVIEW_UNIQUE_CODE } from '../../../preview/preview-sample-data';
import {
  parsePreviewMessage,
  parseStudioHitTest,
  buildPreviewHitResult,
  buildPreviewElementRect,
  isTrustedOrigin,
} from '../../../preview/preview-protocol';
import { columnWidth, layoutScale } from '../../../renderers/blocks/block-layout';
import type { ElementTransformPatch } from '../../../renderers/blocks/BlocksRenderer';
import type { PublicInvitationResponse } from '../../../types/public-invitation';
import { reusePreviewAssetUrls, type PreviewAssetUrlCache } from '../../../preview/preview-asset-urls';
import './preview.css';

// Trusted admin origin — resolved at build time from env, with safe production fallback.
const TRUSTED_ADMIN_ORIGIN =
  process.env.NEXT_PUBLIC_TRUSTED_ADMIN_ORIGIN?.trim() ||
  (process.env.NODE_ENV === 'production'
    ? 'https://irvite-admin.vercel.app'
    : 'http://localhost:3001');

type Status = 'waiting' | 'ready' | 'error';

function postToParent(message: object) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return;
  try {
    window.parent.postMessage(message, TRUSTED_ADMIN_ORIGIN);
  } catch {
    // ignore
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

function findElementNode(elementId: string): HTMLElement | null {
  const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(elementId) : elementId.replace(/["\\]/g, '');
  return document.querySelector<HTMLElement>(`[data-element-id="${escaped}"]`);
}

export default function PreviewTemplatePage() {
  const [status, setStatus] = useState<Status>('waiting');

  // The preview renders from sample data + injected config
  const sampleData = buildPreviewData();
  const [previewData, setPreviewData] = useState<PublicInvitationResponse>(sampleData);
  const [previewFocus, setPreviewFocus] = useState<'cover' | 'page'>('cover');
  const [replayNonce, setReplayNonce] = useState<number>(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [scrollToSectionId, setScrollToSectionId] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [scrollToBlockId, setScrollToBlockId] = useState<string | null>(null);

  // Ref for source-window verification — iframe parent is window.parent
  const expectedSourceRef = useRef<WindowProxy | null>(null);
  const assetUrlsRef = useRef<PreviewAssetUrlCache>(new Map());

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      // 1. Origin check — must be exact trusted admin origin
      if (!isTrustedOrigin(event.origin, TRUSTED_ADMIN_ORIGIN)) {
        // Silently ignore — don't log to avoid leaking info
        return;
      }

      // 2. Source check — must be our parent window
      if (event.source !== window.parent) {
        return;
      }

      // 3a. Studio drop hit test: answer with the block under the point.
      const hitTest = parseStudioHitTest(event.data);
      if (hitTest) {
        const res = hitTestBlock(hitTest.clientX, hitTest.clientY);
        postToParent(buildPreviewHitResult(res.blockId, res.yPx));
        return;
      }

      // 3. Parse and validate message structure
      const msg = parsePreviewMessage(event.data);
      if (!msg) {
        // Silently ignore malformed messages
        return;
      }

      // 4. normalizeConfig provides the safety layer — any malformed config
      //    degrades gracefully to defaults without throwing.
      const safeConfig = normalizeConfig(msg.payload.config);
      // Unchanged assets keep their object URL, so a playing video isn't reloaded on every edit.
      const { assets, cache } = reusePreviewAssetUrls(
        assetUrlsRef.current,
        msg.payload.assets ?? [],
        (blob) => URL.createObjectURL(blob),
        (url) => URL.revokeObjectURL(url),
      );
      assetUrlsRef.current = cache;

      setPreviewData({
        ...sampleData,
        template: {
          themeCode: 'GENERIC',
          config: safeConfig as unknown as Record<string, unknown>,
          assets,
        },
      });
      if (msg.payload.previewFocus === 'cover' || msg.payload.previewFocus === 'page') {
        setPreviewFocus(msg.payload.previewFocus);
      }
      if (typeof msg.payload.replayNonce === 'number') {
        setReplayNonce(msg.payload.replayNonce);
      }
      if (msg.payload.selectedLayerId !== undefined) {
        setSelectedLayerId(msg.payload.selectedLayerId ?? null);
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
    if (window.parent && window.parent !== window && TRUSTED_ADMIN_ORIGIN) {
      try {
        window.parent.postMessage({ type: 'PREVIEW_READY', version: 1 }, TRUSTED_ADMIN_ORIGIN);
      } catch {
        // Best-effort; parent may not be listening yet
      }
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      for (const url of assetUrlsRef.current.values()) URL.revokeObjectURL(url);
      assetUrlsRef.current = new Map();
    };
  }, [handleMessage]);

  // Selected element rect → studio (floating toolbar). Re-posted after renders, on
  // scroll/resize (rAF-throttled) and once more after enter animations settle.
  // While an element is being dragged the rect is posted as null to hide the toolbar.
  useEffect(() => {
    const elementId = selectedLayerId;
    if (!elementId || status !== 'ready') return;
    let frame = 0;
    let dragging = false;
    const post = () => {
      frame = 0;
      if (dragging) return;
      const node = findElementNode(elementId);
      const r = node?.getBoundingClientRect();
      const rect = r && r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
      postToParent(buildPreviewElementRect(elementId, rect));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(post);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target.closest('[data-element-id]') : null;
      if (!target || target.getAttribute('data-element-id') !== elementId) return;
      dragging = true;
      postToParent(buildPreviewElementRect(elementId, null));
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
  }, [selectedLayerId, status, previewData, previewFocus, replayNonce]);

  if (status === 'error') {
    return (
      <div className="preview-state preview-state--error" role="alert">
        <p className="preview-state__text">Preview error</p>
      </div>
    );
  }

      const handleSelectLayer = (layerId: string | null) => {
        setSelectedLayerId(layerId);
        if (window.parent && window.parent !== window && TRUSTED_ADMIN_ORIGIN) {
          try {
            window.parent.postMessage(
              { type: 'PREVIEW_LAYER_SELECTED', version: 1, layerId },
              TRUSTED_ADMIN_ORIGIN,
            );
          } catch {
            // ignore
          }
        }
      };

      const handleTransformLayer = (
        layerId: string,
        patch: { x?: number; y?: number; width?: number; rotation?: number },
      ) => {
        if (window.parent && window.parent !== window && TRUSTED_ADMIN_ORIGIN) {
          try {
            window.parent.postMessage(
              { type: 'PREVIEW_LAYER_TRANSFORM', version: 1, layerId, ...patch },
              TRUSTED_ADMIN_ORIGIN,
            );
          } catch {
            // ignore
          }
        }
      };

      const postToStudio = (message: Record<string, unknown>) => {
        if (window.parent && window.parent !== window && TRUSTED_ADMIN_ORIGIN) {
          try {
            window.parent.postMessage({ ...message, version: 1 }, TRUSTED_ADMIN_ORIGIN);
          } catch {
            // ignore
          }
        }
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
              previewFocus={previewFocus}
              selectedLayerId={selectedLayerId}
              scrollToSectionId={scrollToSectionId}
              onSelectLayer={handleSelectLayer}
              onTransformLayer={handleTransformLayer}
              selectedBlockId={selectedBlockId}
              scrollToBlockId={scrollToBlockId}
              onSelectBlock={handleSelectBlock}
              onTransformElement={handleTransformElement}
              mode="PERSONAL"
            />
          </div>
        </div>
      );
}
