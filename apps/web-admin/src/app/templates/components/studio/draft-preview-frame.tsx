'use client';

import React, { useEffect, useRef } from 'react';
import type { EditorSnapshot } from '../../utils/template-studio-model';
import type { PreviewEventData } from '../../../events/utils/load-event-preview-data';
import { usePreviewBridge, type PreviewBridgeAsset } from './use-preview-bridge';

const NO_SELECTION: string[] = [];

interface DraftPreviewFrameProps {
  origin: string;
  snapshot: EditorSnapshot;
  assets: PreviewBridgeAsset[];
  /** Without it the sample couple is shown. */
  event?: PreviewEventData;
  title: string;
  visible: boolean;
  onReady: () => void;
}

/**
 * A stored template as a guest would use it: the same preview page the studio shows, in its
 * "Coba" behaviour (buttons, menu and music work; nothing can be selected or saved).
 */
export function DraftPreviewFrame({ origin, snapshot, assets, event, title, visible, onReady }: DraftPreviewFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bridge = usePreviewBridge({
    iframeRef,
    origin,
    snapshot,
    previewFocus: 'cover',
    replayNonce: 0,
    selectedBlockId: null,
    selectedElementId: null,
    selectedElementIds: NO_SELECTION,
    interactionsLive: true,
    scrollToBlockId: null,
    assets,
    event,
  });

  useEffect(() => {
    if (bridge.status === 'ready') onReady();
  }, [bridge.status, onReady]);

  return (
    <iframe
      ref={iframeRef}
      src={`${origin}/preview/template`}
      title={title}
      onLoad={bridge.onIframeLoad}
      onError={bridge.onIframeError}
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
      allow="clipboard-write"
      style={{
        width: '100%',
        height: '100%',
        border: 'none',
        background: '#ffffff',
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.25s ease',
      }}
    />
  );
}
