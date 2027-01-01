'use client';

import React, { useEffect, useRef, useState, type RefObject } from 'react';
import { createBlankPress } from '../../utils/blank-stage';
import { clientToFramePoint } from '../../utils/stage-geometry';
import { STUDIO_FRAMES } from '../../utils/studio-layout';
import type { StudioBlock } from '../../utils/studio-blocks';
import { BlockListRail } from './block-list-rail';
import { useFitScale } from './use-fit-scale';
import type { PreviewStatus } from './use-preview-bridge';

const PHONE_BEZEL_PX = 9;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2;
const ZOOM_STEP = 0.1;

interface StudioStageProps {
  device: 'mobile' | 'desktop';
  iframeRef: RefObject<HTMLIFrameElement | null>;
  previewSrc: string;
  previewStatus: PreviewStatus;
  onIframeLoad: () => void;
  onIframeError: () => void;
  blocks: StudioBlock[];
  selectedBlockId: string | null;
  selectedBlockLabel: string | null;
  onSelectBlock: (blockId: string) => void;
  onAddBlock?: () => void;
  /** Click on the empty canvas around the phone. */
  onBlankClick?: () => void;
  /** True while a Tambah tile is dragged: a transparent overlay catches the drop. */
  dropActive?: boolean;
  /** Drop point in the iframe's own viewport (CSS px). */
  onDropAt?: (point: { x: number; y: number }, dataTransfer: DataTransfer) => void;
  /** Compact mobile layout (< 900px, Tahap 4c). */
  isMobile?: boolean;
  /** Optional non-interactive overlay drawn inside the device screen above the preview iframe (e.g. watermark). */
  previewOverlay?: React.ReactNode;
  /** Extra layer over the frame (e.g. the selection toolbar), positioned in stage px. */
  renderFrameOverlay?: (geo: { scale: number; offset: number; frame: { w: number; h: number } }) => React.ReactNode;
  /** Centered Figma-style floating preview popup when true (same live iframe, never reloaded). */
  tryMode?: boolean;
  focus?: 'cover' | 'page';
  onFocusChange?: (focus: 'cover' | 'page') => void;
  onDeviceChange?: (device: 'mobile' | 'desktop') => void;
  onReplay?: () => void;
  onExitTryMode?: () => void;
}

export function StudioStage({
  device,
  iframeRef,
  previewSrc,
  previewStatus,
  onIframeLoad,
  onIframeError,
  blocks,
  selectedBlockId,
  selectedBlockLabel,
  onSelectBlock,
  onAddBlock,
  onBlankClick,
  dropActive = false,
  onDropAt,
  isMobile = false,
  previewOverlay,
  renderFrameOverlay,
  tryMode = false,
  focus = 'cover',
  onFocusChange,
  onDeviceChange,
  onReplay,
  onExitTryMode,
}: StudioStageProps) {
  const stageRef = useRef<HTMLElement>(null);
  const fit = useFitScale(stageRef, device, isMobile, tryMode);
  const [zoom, setZoom] = useState(1);
  const [blankPress] = useState(createBlankPress);
  const blankClick = tryMode ? undefined : onBlankClick;
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const pinchRafRef = useRef(0);
  const pinchPendingZoomRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (pinchRafRef.current) cancelAnimationFrame(pinchRafRef.current);
    };
  }, []);
  const scale = tryMode ? fit : fit * zoom;
  const frame = STUDIO_FRAMES[device];
  const bezel = tryMode || isMobile ? 0 : device === 'mobile' ? PHONE_BEZEL_PX : 1;
  const outerW = frame.w + bezel * 2;
  const outerH = frame.h + bezel * 2;
  const atFit = Math.abs(zoom - 1) < 1e-6;

  const changeZoom = (delta: number) =>
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z + delta) * 10) / 10)));

  const onPinchDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMobile || e.pointerType !== 'touch') return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchStartRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const onPinchMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMobile || !pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && pinchStartRef.current && pinchStartRef.current.dist > 10) {
      const [a, b] = [...pointersRef.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist)));
      pinchPendingZoomRef.current = Math.round(next * 100) / 100;
      if (!pinchRafRef.current) {
        pinchRafRef.current = requestAnimationFrame(() => {
          pinchRafRef.current = 0;
          if (pinchPendingZoomRef.current !== null) {
            const z = pinchPendingZoomRef.current;
            pinchPendingZoomRef.current = null;
            setZoom((prev) => (prev === z ? prev : z));
          }
        });
      }
    }
  };
  const onPinchUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
      if (pinchRafRef.current) {
        cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = 0;
      }
      if (pinchPendingZoomRef.current !== null) {
        const z = pinchPendingZoomRef.current;
        pinchPendingZoomRef.current = null;
        setZoom((prev) => (prev === z ? prev : z));
      }
    }
  };

  return (
    <main
      className={`sx-stage${isMobile ? ' sx-stage--mobile' : ''}${tryMode ? ' sx-stage--try' : ''}`}
      ref={stageRef}
      role={tryMode ? 'dialog' : undefined}
      aria-modal={tryMode ? true : undefined}
      aria-label={tryMode ? 'Mode coba undangan' : undefined}
      onPointerDown={blankClick && ((e) => blankPress.down(e.target as Element))}
      onPointerUp={blankClick && ((e) => blankPress.up(e.target as Element))}
      onClick={blankClick && ((e) => { if (blankPress.click(e.target as Element)) blankClick(); })}
    >
      {!isMobile && !tryMode && (
        <div className="sx-stage__info">
          <div className="sx-chip">
            <b>{device === 'mobile' ? 'HP' : 'Desktop'}</b> {frame.w} × {frame.h}
          </div>
          {selectedBlockLabel && (
            <div className="sx-chip">
              Bagian: <b>{selectedBlockLabel}</b>
            </div>
          )}
        </div>
      )}

      <div
        className={tryMode ? 'sx-try-backdrop' : 'sx-stage__scroll'}
        onClick={
          tryMode
            ? (e) => {
                if (e.target === e.currentTarget) onExitTryMode?.();
              }
            : undefined
        }
        onPointerDown={tryMode ? undefined : onPinchDown}
        onPointerMove={tryMode ? undefined : onPinchMove}
        onPointerUp={tryMode ? undefined : onPinchUp}
        onPointerCancel={tryMode ? undefined : onPinchUp}
      >
        <div className={tryMode ? 'sx-try-modal' : 'sx-phone-wrap'}>
          {tryMode && (
            <div className="sx-try-bar">
              <div className="sx-try-bar__group">
                <button
                  type="button"
                  className="sx-try-bar__btn"
                  title="Putar ulang dari sampul"
                  aria-label="Putar ulang dari sampul"
                  onClick={onReplay}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                </button>
                <div className="sx-try-bar__seg" role="group" aria-label="Bagian pratinjau">
                  <button
                    type="button"
                    className={focus === 'cover' ? 'on' : undefined}
                    aria-pressed={focus === 'cover'}
                    onClick={() => onFocusChange?.('cover')}
                  >
                    Sampul
                  </button>
                  <button
                    type="button"
                    className={focus === 'page' ? 'on' : undefined}
                    aria-pressed={focus === 'page'}
                    onClick={() => onFocusChange?.('page')}
                  >
                    Isi
                  </button>
                </div>
              </div>
              <div className="sx-try-bar__group">
                {!isMobile && (
                  <div className="sx-try-bar__seg" role="group" aria-label="Ukuran layar">
                    <button
                      type="button"
                      className={device === 'mobile' ? 'on' : undefined}
                      aria-pressed={device === 'mobile'}
                      aria-label="Tampilan HP"
                      title="Tampilan HP"
                      onClick={() => onDeviceChange?.('mobile')}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <rect x="6" y="2" width="12" height="20" rx="2" />
                        <path d="M11 18h2" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className={device === 'desktop' ? 'on' : undefined}
                      aria-pressed={device === 'desktop'}
                      aria-label="Tampilan laptop"
                      title="Tampilan laptop"
                      onClick={() => onDeviceChange?.('desktop')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <rect x="2" y="4" width="20" height="13" rx="2" />
                        <path d="M2 20h20" />
                      </svg>
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="sx-try-bar__btn sx-try-bar__close"
                  title="Tutup mode coba (Esc)"
                  aria-label="Tutup mode coba"
                  onClick={onExitTryMode}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          )}
          <div className="sx-frame-slot" style={{ width: Math.round(outerW * scale), height: Math.round(outerH * scale) }}>
            <div
              className={tryMode ? 'sx-try-frame' : isMobile ? 'sx-frame-bare' : device === 'mobile' ? 'sx-phone' : 'sx-desktop'}
              style={{ width: outerW, height: outerH, transform: `scale(${scale})` }}
            >
              <div className="sx-screen">
                {previewStatus !== 'ready' && (
                  <div className="sx-screen__overlay" role="status">
                    {previewStatus === 'error' ? (
                      <span>Pratinjau gagal dimuat.</span>
                    ) : (
                      <>
                        <span className="sx-spinner" aria-hidden="true" />
                        <span>Memuat pratinjau langsung…</span>
                      </>
                    )}
                  </div>
                )}
                {dropActive && (
                  <div
                    className="sx-drop-overlay"
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const rect = iframeRef.current?.getBoundingClientRect();
                      if (!rect || !onDropAt) return;
                      const point = clientToFramePoint({ x: e.clientX, y: e.clientY }, rect, scale);
                      if (point) onDropAt(point, e.dataTransfer);
                    }}
                  >
                    <span>Lepas untuk menaruh di sini</span>
                  </div>
                )}
                <iframe
                  ref={iframeRef}
                  src={previewSrc}
                  title="Pratinjau undangan IRVITE"
                  className="sx-iframe"
                  style={{ width: frame.w, height: frame.h }}
                  onLoad={onIframeLoad}
                  onError={onIframeError}
                  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
                  allow="clipboard-write"
                />
                {previewOverlay}
              </div>
            </div>
            {!tryMode && renderFrameOverlay?.({ scale, offset: bezel * scale, frame })}
          </div>
          {!isMobile && !tryMode && device === 'mobile' && (
            <BlockListRail
              blocks={blocks}
              selectedBlockId={selectedBlockId}
              onSelect={onSelectBlock}
              onAddBlock={onAddBlock}
            />
          )}
        </div>
      </div>

      {!tryMode && (isMobile ? (
        !atFit && (
          <button
            type="button"
            className="sx-mzoom-reset"
            onClick={() => setZoom(1)}
            aria-label="Reset zoom ke pas layar"
          >
            {Math.round(scale * 100)}% · Reset
          </button>
        )
      ) : (
        <div className="sx-zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => changeZoom(-ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="Perkecil">
            −
          </button>
          <button type="button" className="sx-zoom__v" onClick={() => setZoom(1)} title="Pas layar">
            {atFit ? 'Pas layar' : `${Math.round(scale * 100)}%`}
          </button>
          <button type="button" onClick={() => changeZoom(ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="Perbesar">
            +
          </button>
          <span className="sx-sep" />
          <button
            type="button"
            title="Pintasan: Ctrl+Z urungkan · Ctrl+Shift+Z ulangi · Ctrl+D duplikat · Delete hapus · panah geser (Shift = 10 px) · Esc batal pilih"
            aria-label="Bantuan pintasan"
          >
            ⌘
          </button>
        </div>
      ))}
    </main>
  );
}
