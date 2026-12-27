'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getCatalogTemplates } from '@/catalog';
import { PreviewWatermark, shouldShowPreviewWatermark } from '../preview-watermark';
import { portalHome } from './portal-menu';
import { usePortal } from './portal-context';
import { buildPreviewPayload } from './preview-bridge';

const WIDE = '(min-width: 900px)';

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Right-hand phone/laptop preview matching contoh-desain-portal.html. */
export function PreviewPane() {
  const {
    event,
    previewVersion,
    drafts,
    tryThemeCode,
    previewOpen,
    setPreviewOpen,
    previewMode: mode,
    setPreviewMode: setMode,
    previewNote,
    previewWarn,
  } = usePortal();
  const isWide = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(mode === 'hp' ? 0.7 : 0.3);

  const shouldRender = (isWide || previewOpen) && Boolean(event.template);

  const postPreview = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const payload = buildPreviewPayload(event, drafts, tryThemeCode);
    win.postMessage(payload, window.location.origin);
  }, [event, drafts, tryThemeCode]);

  useEffect(() => {
    if (!shouldRender) return;
    const timer = window.setTimeout(postPreview, 90);
    return () => window.clearTimeout(timer);
  }, [shouldRender, postPreview]);

  useEffect(() => {
    if (!shouldRender) return;
    const el = frameBoxRef.current;
    if (!el) return;
    const baseWidth = mode === 'hp' ? 386 : 1440;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / baseWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shouldRender, mode, previewOpen]);

  if (!shouldRender) return null;

  const src = `${portalHome(event.id)}/pratinjau`;
  const activeDesignName = tryThemeCode
    ? (getCatalogTemplates().find((t) => t.themeCode === tryThemeCode)?.displayName ?? tryThemeCode)
    : (event.template?.name ?? null);
  const caption =
    previewNote ??
    (tryThemeCode && activeDesignName
      ? `${activeDesignName}, belum disimpan`
      : activeDesignName);

  const baseW = mode === 'hp' ? 386 : 1440;

  return (
    <aside
      className={`prt-pv${previewOpen ? ' prt-pv--open' : ''}`}
      aria-label="Pratinjau undangan"
    >
      {caption ? (
        <p className={`prt-ket${previewWarn ? ' prt-ket--w' : ''}`}>
          <b>{caption}</b>
        </p>
      ) : null}

      <div ref={frameBoxRef} className={mode === 'hp' ? 'prt-phone' : 'prt-lap'}>
        <div className="prt-scr">
          <iframe
            ref={iframeRef}
            key={previewVersion}
            src={`${src}?v=${previewVersion}`}
            title={`Pratinjau ${event.title}`}
            onLoad={postPreview}
            style={{
              width: `${baseW}px`,
              height: `${100 / scale}%`,
              transform: `scale(${scale})`,
            }}
          />
          <PreviewWatermark
            show={shouldShowPreviewWatermark({
              kind: 'owner-preview',
              isActivated: event.isActivated,
            })}
            dataPortalActive
          />
        </div>
      </div>

      {previewOpen ? (
        <div className="prt-pa">
          <div role="group" aria-label="Mode tampilan" className="prt-mode">
            <button
              type="button"
              aria-pressed={mode === 'hp'}
              aria-label="HP"
              onClick={() => setMode('hp')}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 3h10v18H7zM11 18h2" />
              </svg>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'laptop'}
              aria-label="Laptop"
              onClick={() => setMode('laptop')}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 5h14v10H5zM2 19h20" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            className="prt-btn"
            onClick={() => setPreviewOpen(false)}
          >
            Tutup
          </button>
        </div>
      ) : null}
    </aside>
  );
}
