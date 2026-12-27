'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { getCatalogTemplates } from '@/catalog';
import { PreviewWatermark, shouldShowPreviewWatermark } from '../preview-watermark';
import { portalHome } from './portal-menu';
import { usePortal } from './portal-context';
import { buildPreviewPayload, resolvePortalPreviewSrc } from './preview-bridge';

const WIDE = '(min-width: 900px)';

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Right-hand phone/laptop preview overlapping the scenic header with vertical side controls. */
export function PreviewPane({
  shareHref,
  onShareClick,
}: {
  shareHref?: string;
  onShareClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
} = {}) {
  const {
    event,
    previewVersion,
    drafts,
    tryThemeCode,
    tryTemplateId,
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

  const shouldRender =
    (isWide || previewOpen) &&
    Boolean(event.template || event.designLive || event.hasDesignDraft || tryTemplateId);

  const postPreview = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const payload = buildPreviewPayload(event, drafts, tryTemplateId ? null : tryThemeCode);
    win.postMessage(payload, window.location.origin);
  }, [event, drafts, tryThemeCode, tryTemplateId]);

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

  const home = portalHome(event.id);
  const src = `${home}/pratinjau`;
  const activeDesignName = tryTemplateId
    ? null
    : tryThemeCode
      ? (getCatalogTemplates().find((t) => t.themeCode === tryThemeCode)?.displayName ?? tryThemeCode)
      : (event.template?.name ?? null);
  // Only show unsaved / warning notes near the phone so saved state keeps the overlap clean.
  const statusCaption =
    previewNote ??
    (tryThemeCode && activeDesignName
      ? `${activeDesignName}, belum disimpan`
      : event.hasDesignDraft && !event.designLive
        ? 'Draf Studio · belum ditayangkan'
        : null);

  const baseW = mode === 'hp' ? 386 : 1440;
  const iframeSrc = resolvePortalPreviewSrc(src, previewVersion, tryTemplateId);
  const iframeKey = `${previewVersion}:${tryTemplateId ?? ''}`;

  return (
    <aside
      className={`prt-pv${previewOpen ? ' prt-pv--open' : ''}${
        mode === 'laptop' && !previewOpen ? ' prt-pv--lap' : ''
      }`}
      aria-label="Pratinjau undangan"
    >
      <div className="prt-pv-stage">
        {statusCaption ? (
          <p
            className={`prt-ket${previewWarn ? ' prt-ket--w' : ''}`}
            role={previewWarn ? 'alert' : 'status'}
          >
            <b>{statusCaption}</b>
          </p>
        ) : null}

        <div ref={frameBoxRef} className={mode === 'hp' ? 'prt-phone' : 'prt-lap'}>
          <div className="prt-scr">
            <iframe
              ref={iframeRef}
              key={iframeKey}
              src={iframeSrc}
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
      </div>

      {!previewOpen ? (
        <div className="prt-sisi">
          <Link
            href={shareHref ?? `${home}#bagikan`}
            className="prt-btn prt-sisi__share"
            aria-label="Bagikan undangan"
            onClick={onShareClick}
          >
            <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12l16-7-6 15-3-6z" />
            </svg>
            <span>Bagikan</span>
          </Link>

          <div className="prt-tegak" role="group" aria-label="Kontrol pratinjau">
            <button
              type="button"
              aria-pressed={mode === 'hp'}
              aria-label="Tampilan HP"
              title="Tampilan HP"
              onClick={() => setMode('hp')}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 3h10v18H7zM11 18h2" />
              </svg>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'laptop'}
              aria-label="Tampilan laptop"
              title="Tampilan laptop"
              onClick={() => setMode('laptop')}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 5h14v10H5zM2 19h20" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Pratinjau layar penuh"
              title="Pratinjau layar penuh"
              onClick={() => setPreviewOpen(true)}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            </button>
          </div>
        </div>
      ) : (
        <div className="prt-pa">
          <div role="group" aria-label="Mode tampilan" className="prt-mode">
            <button
              type="button"
              aria-pressed={mode === 'hp'}
              aria-label="Tampilan HP"
              onClick={() => setMode('hp')}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 3h10v18H7zM11 18h2" />
              </svg>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'laptop'}
              aria-label="Tampilan laptop"
              onClick={() => setMode('laptop')}
            >
              <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 5h14v10H5zM2 19h20" />
              </svg>
            </button>
          </div>
          <a href={src} target="_blank" rel="noopener" className="prt-btn">
            Buka di tab baru
          </a>
          <button
            type="button"
            className="prt-btn"
            onClick={() => setPreviewOpen(false)}
          >
            Tutup
          </button>
        </div>
      )}
    </aside>
  );
}
