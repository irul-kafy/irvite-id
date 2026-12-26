'use client';

import React, { useEffect, useState } from 'react';
import { RenderTheme } from '@/renderers/registry';
import type { PublicEventResponse } from '@/types/public-event';
import { applyPreviewPatch, isTrustedPreviewMessage, normalizePreviewMedia } from './preview-bridge';

/**
 * Client wrapper used ONLY on the owner preview route (/undangan-saya/[id]/pratinjau).
 * Accepts same-origin postMessage updates from window.parent and never saves anything.
 */
export function LivePreviewFrame({ initialData }: { initialData: PublicEventResponse }) {
  const [data, setData] = useState<PublicEventResponse>(() => normalizePreviewMedia(initialData));

  useEffect(() => {
    setData(normalizePreviewMedia(initialData));
  }, [initialData]);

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
    <RenderTheme
      themeCode={data.template.themeCode}
      data={data}
      uniqueCode=""
      mode="PUBLIC"
      isPreview
    />
  );
}
