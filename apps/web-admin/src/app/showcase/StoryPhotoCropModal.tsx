'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

interface StoryPhotoCropModalProps {
  file: File | null;
  title?: string;
  aspectRatio?: number;
  outputWidth?: number;
  outputHeight?: number;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function StoryPhotoCropModalInner({
  file,
  title = 'Atur & Crop Foto Kartu Testimoni (16:10)',
  aspectRatio = 16 / 10,
  outputWidth = 1280,
  outputHeight = 800,
  busy = false,
  onCancel,
  onConfirm,
}: Omit<StoryPhotoCropModalProps, 'file'> & { file: File }) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const objectUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 1600,
    h: 1000,
  });
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 440,
    h: Math.round(440 / aspectRatio),
  });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<boolean>(false);
  const [rendering, setRendering] = useState<boolean>(false);
  const dragOrigin = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cw = Math.max(1, stageSize.w);
  const ch = Math.max(1, stageSize.h);
  const iw = Math.max(1, naturalSize.w);
  const ih = Math.max(1, naturalSize.h);
  const baseScale = Math.max(cw / iw, ch / ih);
  const totalScale = baseScale * clamp(zoom, 1, 3.5);
  const dispW = iw * totalScale;
  const dispH = ih * totalScale;
  const maxX = Math.max(0, (dispW - cw) / 2);
  const maxY = Math.max(0, (dispH - ch) / 2);
  const clampedX = clamp(offset.x, -maxX, maxX);
  const clampedY = clamp(offset.y, -maxY, maxY);

  const imgLeft = (cw - dispW) / 2 + clampedX;
  const imgTop = (ch - dispH) / 2 + clampedY;
  const sx = clamp((0 - imgLeft) / totalScale, 0, iw);
  const sy = clamp((0 - imgTop) / totalScale, 0, ih);
  const sw = clamp(cw / totalScale, 1, iw - sx);
  const sh = clamp(ch / totalScale, 1, ih - sy);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (busy || rendering) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragOrigin.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: clampedX,
      startY: clampedY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.pointerX;
    const dy = e.clientY - dragOrigin.current.pointerY;
    setOffset({
      x: clamp(dragOrigin.current.startX + dx, -maxX, maxX),
      y: clamp(dragOrigin.current.startY + dy, -maxY, maxY),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  const handleConfirm = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || rendering || busy) return;
    setRendering(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak didukung.');

      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, outputWidth, outputHeight);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.88),
      );
      if (!blob) throw new Error('Gagal memproses hasil crop foto.');

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'story-photo';
      const croppedFile = new File([blob], `${baseName}-cropped.jpg`, {
        type: 'image/jpeg',
      });
      onConfirm(croppedFile);
    } finally {
      setRendering(false);
    }
  };

  const isDisabled = busy || rendering;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(15, 23, 20, 0.68)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={() => {
        if (!isDisabled) onCancel();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '540px',
          background: '#ffffff',
          color: '#0f172a',
          borderRadius: '16px',
          padding: '1.25rem',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <div>
            <strong style={{ display: 'block', fontSize: '0.98rem', color: '#17251e' }}>
              {title}
            </strong>
            <span style={{ fontSize: '0.78rem', color: '#5c6b64' }}>
              Geser atau perbesar foto untuk memilih bagian yang ditampilkan di kartu.
            </span>
          </div>
          <button
            type="button"
            className="sc-btn sc-btn--secondary"
            disabled={isDisabled}
            onClick={() => {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
          >
            Reset
          </button>
        </div>

        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: String(aspectRatio),
            overflow: 'hidden',
            borderRadius: '12px',
            background: '#0f1c16',
            border: '2px solid #1b4332',
            cursor: dragging ? 'grabbing' : 'grab',
            touchAction: 'none',
            userSelect: 'none',
          }}
        >
          {objectUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              ref={imgRef}
              src={objectUrl}
              alt="Preview area crop admin"
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                if (target.naturalWidth && target.naturalHeight) {
                  setNaturalSize({
                    w: target.naturalWidth,
                    h: target.naturalHeight,
                  });
                }
              }}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: `${dispW}px`,
                height: `${dispH}px`,
                maxWidth: 'none',
                maxHeight: 'none',
                transform: `translate(calc(-50% + ${clampedX}px), calc(-50% + ${clampedY}px))`,
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />
          )}

          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.16) 1px, transparent 1px)',
              backgroundSize: '33.333% 33.333%',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151' }}>
            Zoom
          </span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            disabled={isDisabled}
            onChange={(e) => setZoom(parseFloat(e.target.value))}
            aria-label="Zoom crop foto"
            style={{ flex: 1, accentColor: '#1b4332', cursor: 'pointer' }}
          />
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1b4332', minWidth: '40px', textAlign: 'right' }}>
            {zoom.toFixed(1)}x
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button
            type="button"
            className="sc-btn sc-btn--secondary"
            onClick={onCancel}
            disabled={isDisabled}
          >
            Batal
          </button>
          <button
            type="button"
            className="sc-btn sc-btn--primary"
            onClick={handleConfirm}
            disabled={isDisabled}
          >
            {busy ? 'Mengunggah…' : rendering ? 'Memproses…' : 'Pakai & Unggah Foto'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function StoryPhotoCropModal(props: StoryPhotoCropModalProps) {
  if (!props.file) return null;
  const fileKey = `${props.file.name}-${props.file.size}-${props.file.lastModified}`;
  return <StoryPhotoCropModalInner key={fileKey} {...props} file={props.file} />;
}
