'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { RenderTheme } from '@/renderers/registry';
import type { PublicEventResponse } from '@/types/public-event';
import { PreviewWatermark } from '../preview-watermark';
import { applyPreviewPatch, isTrustedPreviewMessage, normalizePreviewMedia } from './preview-bridge';

const noopSubscribe = () => () => {};

function hasParentPortalWatermark(): boolean {
  try {
    return (
      window.self !== window.top &&
      Boolean(window.parent?.document?.querySelector('[data-portal-watermark="active"]'))
    );
  } catch {
    return false;
  }
}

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
  const [patched, setPatched] = useState<{
    base: PublicEventResponse;
    value: PublicEventResponse;
  } | null>(null);
  const delegatedToParent = useSyncExternalStore(
    noopSubscribe,
    hasParentPortalWatermark,
    () => false,
  );

  const data = useMemo(
    () => (patched?.base === initialData ? patched.value : normalizePreviewMedia(initialData)),
    [initialData, patched],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedPreviewMessage(event, window.location.origin, window.parent)) return;
      setPatched({
        base: initialData,
        value: applyPreviewPatch(initialData, event.data),
      });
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
