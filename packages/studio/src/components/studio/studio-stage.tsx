'use client';

import React, { useRef, useState, type RefObject } from 'react';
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
  /** True while a Tambah tile is dragged: a transparent overlay catches the drop. */
  dropActive?: boolean;
  /** Drop point in the iframe's own viewport (CSS px). */
  onDropAt?: (point: { x: number; y: number }, dataTransfer: DataTransfer) => void;
  /** Optional non-interactive overlay drawn inside the device screen above the preview iframe (e.g. watermark). */
  previewOverlay?: React.ReactNode;
  /** Extra layer over the frame (e.g. the selection toolbar), positioned in stage px. */
  renderFrameOverlay?: (geo: { scale: number; offset: number; frame: { w: number; h: number } }) => React.ReactNode;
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
  dropActive = false,
  onDropAt,
  previewOverlay,
  renderFrameOverlay,
}: StudioStageProps) {
  const stageRef = useRef<HTMLElement>(null);
  const fit = useFitScale(stageRef, device);
  const [zoom, setZoom] = useState(1);
  const scale = fit * zoom;
  const frame = STUDIO_FRAMES[device];
  const bezel = device === 'mobile' ? PHONE_BEZEL_PX : 1;
  const outerW = frame.w + bezel * 2;
  const outerH = frame.h + bezel * 2;
  const atFit = Math.abs(zoom - 1) < 1e-6;

  const changeZoom = (delta: number) =>
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z + delta) * 10) / 10)));

  return (
    <main className="sx-stage" ref={stageRef}>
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

      <div className="sx-stage__scroll">
        <div className="sx-phone-wrap">
          <div className="sx-frame-slot" style={{ width: Math.round(outerW * scale), height: Math.round(outerH * scale) }}>
            <div
              className={device === 'mobile' ? 'sx-phone' : 'sx-desktop'}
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
            {renderFrameOverlay?.({ scale, offset: bezel * scale, frame })}
          </div>
          {device === 'mobile' && (
            <BlockListRail
              blocks={blocks}
              selectedBlockId={selectedBlockId}
              onSelect={onSelectBlock}
              onAddBlock={onAddBlock}
            />
          )}
        </div>
      </div>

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
    </main>
  );
}
