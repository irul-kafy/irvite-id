'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { clampValue, computeCropLayout } from './photo-cropper-math';

interface PhotoCropperProps {
  file: File;
  title?: string;
  aspectRatio?: number;
  outputWidth?: number;
  outputHeight?: number;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

export function PhotoCropper({
  file,
  title = 'Atur & Crop Posisi Foto (16:10)',
  aspectRatio = 16 / 10,
  outputWidth = 1280,
  outputHeight = 800,
  busy = false,
  onCancel,
  onConfirm,
}: PhotoCropperProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const objectUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 1600,
    h: 1000,
  });
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 400,
    h: Math.round(400 / aspectRatio),
  });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<boolean>(false);
  const [rendering, setRendering] = useState<boolean>(false);
  const [unreadable, setUnreadable] = useState<File | null>(null);
  const dragOrigin = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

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

  const layout = computeCropLayout({
    containerWidth: stageSize.w,
    containerHeight: stageSize.h,
    imageWidth: naturalSize.w,
    imageHeight: naturalSize.h,
    zoom,
    offsetX: offset.x,
    offsetY: offset.y,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (busy || rendering) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragOrigin.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: layout.clampedX,
      startY: layout.clampedY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.pointerX;
    const dy = e.clientY - dragOrigin.current.pointerY;
    setOffset({
      x: clampValue(
        dragOrigin.current.startX + dx,
        -layout.maxOffsetX,
        layout.maxOffsetX,
      ),
      y: clampValue(
        dragOrigin.current.startY + dy,
        -layout.maxOffsetY,
        layout.maxOffsetY,
      ),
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

      ctx.drawImage(
        imgEl,
        layout.sx,
        layout.sy,
        layout.sw,
        layout.sh,
        0,
        0,
        outputWidth,
        outputHeight,
      );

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
        border: '1px solid #d7e0da',
        borderRadius: '12px',
        padding: '0.85rem',
        background: '#f7faf8',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <strong style={{ display: 'block', fontSize: '0.82rem', color: '#17251e' }}>
            {title}
          </strong>
          <span style={{ fontSize: '0.74rem', color: '#51635a' }}>
            Geser foto atau atur zoom agar objek utama pas di bingkai kartu.
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setOffset({ x: 0, y: 0 });
          }}
          disabled={isDisabled}
          style={{
            border: '1px solid #cbd5cf',
            background: '#ffffff',
            color: '#2c3e35',
            borderRadius: '999px',
            padding: '0.28rem 0.65rem',
            fontSize: '0.72rem',
            fontWeight: 600,
            cursor: 'pointer',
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
            alt="Preview area crop"
            draggable={false}
            onLoad={(e) => {
              const target = e.currentTarget;
              // Not in an effect cleanup: React runs that before the first load too.
              URL.revokeObjectURL(objectUrl);
              if (target.naturalWidth && target.naturalHeight) {
                setNaturalSize({
                  w: target.naturalWidth,
                  h: target.naturalHeight,
                });
              }
            }}
            onError={() => {
              URL.revokeObjectURL(objectUrl);
              setUnreadable(file);
            }}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: `${layout.displayWidth}px`,
              height: `${layout.displayHeight}px`,
              maxWidth: 'none',
              maxHeight: 'none',
              transform: `translate(calc(-50% + ${layout.clampedX}px), calc(-50% + ${layout.clampedY}px))`,
              pointerEvents: 'none',
              userSelect: 'none',
            }}
          />
        )}

        {/* Subtle rule-of-thirds + dark scrim preview line */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.28)',
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.16) 1px, transparent 1px)',
            backgroundSize: '33.333% 33.333%',
          }}
        />
      </div>

      {/* Zoom Control */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
        }}
      >
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#374151', minWidth: '42px' }}>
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
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1b4332', minWidth: '38px', textAlign: 'right' }}>
          {zoom.toFixed(1)}x
        </span>
      </div>

      {unreadable === file ? (
        <p role="alert" style={{ margin: 0, fontSize: '0.8rem', color: '#b42318' }}>
          Foto ini tidak bisa dibaca. Pakai JPG atau PNG.
        </p>
      ) : null}

      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={onCancel}
          disabled={isDisabled}
          style={{
            border: '1px solid #d1d5db',
            background: '#ffffff',
            color: '#374151',
            borderRadius: '8px',
            padding: '0.45rem 0.85rem',
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Batal
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isDisabled || unreadable === file}
          style={{
            border: 'none',
            background: '#1b4332',
            color: '#ffffff',
            borderRadius: '8px',
            padding: '0.45rem 0.95rem',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: isDisabled ? 'wait' : 'pointer',
          }}
        >
          {busy ? 'Mengunggah...' : rendering ? 'Memproses...' : 'Pakai Hasil Crop'}
        </button>
      </div>
    </div>
  );
}
