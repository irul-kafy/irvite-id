'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import GenericTheme from '../../../renderers/themes/generic';
import { normalizeConfig } from '../../../utils/config-normalizer';
import { buildPreviewData, PREVIEW_UNIQUE_CODE } from '../../../preview/preview-sample-data';
import {
  parsePreviewMessage,
  isTrustedOrigin,
} from '../../../preview/preview-protocol';
import type { PublicInvitationResponse } from '../../../types/public-invitation';
import './preview.css';

// Trusted admin origin — resolved at build time from env, with safe production fallback.
const TRUSTED_ADMIN_ORIGIN =
  process.env.NEXT_PUBLIC_TRUSTED_ADMIN_ORIGIN?.trim() ||
  (process.env.NODE_ENV === 'production'
    ? 'https://irvite-admin.vercel.app'
    : 'http://localhost:3001');

type Status = 'waiting' | 'ready' | 'error';

export default function PreviewTemplatePage() {
  const [status, setStatus] = useState<Status>('waiting');

  // The preview renders from sample data + injected config
  const sampleData = buildPreviewData();
  const [previewData, setPreviewData] = useState<PublicInvitationResponse>(sampleData);
  const [previewFocus, setPreviewFocus] = useState<'cover' | 'page'>('page');
  const [replayNonce, setReplayNonce] = useState<number>(0);

  // Ref for source-window verification — iframe parent is window.parent
  const expectedSourceRef = useRef<WindowProxy | null>(null);
  const assetUrlsRef = useRef<string[]>([]);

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

      // 3. Parse and validate message structure
      const msg = parsePreviewMessage(event.data);
      if (!msg) {
        // Silently ignore malformed messages
        return;
      }

      // 4. normalizeConfig provides the safety layer — any malformed config
      //    degrades gracefully to defaults without throwing.
      const safeConfig = normalizeConfig(msg.payload.config);
      for (const url of assetUrlsRef.current) URL.revokeObjectURL(url);
      const assets = (msg.payload.assets ?? []).map((asset, index) => ({
        id: `preview-asset-${index}`,
        slot: asset.slot,
        order: asset.order,
        mimeType: asset.blob.type,
        src: URL.createObjectURL(asset.blob),
      }));
      assetUrlsRef.current = assets.map((asset) => asset.src);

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
      for (const url of assetUrlsRef.current) URL.revokeObjectURL(url);
    };
  }, [handleMessage]);

  if (status === 'error') {
    return (
      <div className="preview-state preview-state--error" role="alert">
        <p className="preview-state__text">Preview error</p>
      </div>
    );
  }

  return (
    <div className="preview-host">
      {status === 'waiting' && (
        <div className="preview-state preview-state--waiting" aria-live="polite">
          <div className="preview-state__spinner" aria-hidden="true" />
          <p className="preview-state__text">Waiting for preview data…</p>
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
          mode="PERSONAL"
        />
      </div>
    </div>
  );
}
