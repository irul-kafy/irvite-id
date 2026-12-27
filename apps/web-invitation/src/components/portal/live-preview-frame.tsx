'use client';

import React, { useEffect, useState } from 'react';
import { RenderTheme } from '@/renderers/registry';
import type { PublicEventResponse } from '@/types/public-event';
import { PreviewWatermark } from '../preview-watermark';
import { applyPreviewPatch, isTrustedPreviewMessage, normalizePreviewMedia } from './preview-bridge';

/**
 * Client wrapper used ONLY on the owner preview route (/undangan-saya/[id]/pratinjau).
 * Accepts same-origin postMessage updates from window.parent and never saves anything.
 */
export function LivePreviewFrame({
  initialData,
  showWatermark = false,
}: {
  initialData: PublicEventResponse;
  showWatermark?: boolean;
}) {
  const [data, setData] = useState<PublicEventResponse>(() => normalizePreviewMedia(initialData));
  const [delegatedToParent, setDelegatedToParent] = useState(false);

  useEffect(() => {
    setData(normalizePreviewMedia(initialData));
  }, [initialData]);

  useEffect(() => {
    if (!showWatermark) {
      setDelegatedToParent(false);
      return;
    }
    try {
      const parentActive =
        window.self !== window.top &&
        Boolean(window.parent?.document?.querySelector('[data-portal-watermark="active"]'));
      setDelegatedToParent(parentActive);
    } catch {
      setDelegatedToParent(false);
    }
  }, [showWatermark]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedPreviewMessage(event, window.location.origin, window.parent)) return;
      setData(applyPreviewPatch(initialData, event.data));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [initialData]);

  if (!data.template) return null;
  return (
    <>
      <RenderTheme
        themeCode={data.template.themeCode}
        data={data}
        uniqueCode=""
        mode="PUBLIC"
        isPreview
      />
      <PreviewWatermark show={showWatermark && !delegatedToParent} variant="fixed" />
    </>
  );
}
