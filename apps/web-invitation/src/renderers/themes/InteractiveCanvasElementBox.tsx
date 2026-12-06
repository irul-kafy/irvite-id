'use client';

import React, { useRef, useState } from 'react';
import type { NormalizedCanvasElement } from '../../utils/config-normalizer';

interface InteractiveCanvasElementBoxProps {
  element: NormalizedCanvasElement;
  isPreview: boolean;
  isSelected: boolean;
  onSelect?: (id: string) => void;
  onTransform?: (
    id: string,
    patch: { x?: number; y?: number; width?: number },
  ) => void;
  children: React.ReactNode;
}

export function InteractiveCanvasElementBox({
  element,
  isPreview,
  isSelected,
  onSelect,
  onTransform,
  children,
}: InteractiveCanvasElementBoxProps) {
  const [liveRect, setLiveRect] = useState<{
    x?: number;
    y?: number;
    width?: number;
  } | null>(null);
  const liveRectRef = useRef<{ x?: number; y?: number; width?: number } | null>(null);
  const dragStartRef = useRef<{
    mode: 'move' | 'resize';
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
    startWidth: number;
    parentW: number;
    parentH: number;
  } | null>(null);

  const isFree = element.positionMode !== 'flow';

  const handlePointerDown = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'resize',
  ) => {
    if (!isPreview) return;
    e.stopPropagation();
    onSelect?.(element.id);
    if (element.locked) return;
    if (mode === 'move' && !isFree) return;
    e.preventDefault();

    const parent = e.currentTarget.offsetParent as HTMLElement | null;
    const rect = parent?.getBoundingClientRect() ?? { width: 390, height: 780 };
    dragStartRef.current = {
      mode,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: element.x,
      startY: element.y,
      startWidth: element.width,
      parentW: Math.max(100, rect.width),
      parentH: Math.max(100, rect.height),
    };

    const handleMove = (ev: PointerEvent) => {
      const st = dragStartRef.current;
      if (!st) return;
      const dx = ev.clientX - st.clientX;
      const dy = ev.clientY - st.clientY;
      if (st.mode === 'move') {
        const nextX = Math.min(115, Math.max(-15, Math.round(st.startX + (dx / st.parentW) * 100)));
        const nextY = Math.min(115, Math.max(-15, Math.round(st.startY + (dy / st.parentH) * 100)));
        const patch = { x: nextX, y: nextY };
        liveRectRef.current = patch;
        setLiveRect(patch);
      } else {
        const nextW = Math.min(100, Math.max(8, Math.round(st.startWidth + (dx / st.parentW) * 100)));
        const patch = { width: nextW };
        liveRectRef.current = patch;
        setLiveRect(patch);
      }
    };

    const handleUp = () => {
      dragStartRef.current = null;
      const finalPatch = liveRectRef.current;
      liveRectRef.current = null;
      setLiveRect(null);
      if (finalPatch) {
        onTransform?.(element.id, finalPatch);
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const scaleX = element.flipX ? -1 : 1;
  const scaleY = element.flipY ? -1 : 1;
  const animClass =
    element.animation && element.animation !== 'none'
      ? `gt-anim-layer--${element.animation}`
      : '';

  return (
    <div
      className={`gt-canvas-el ${isFree ? 'gt-canvas-el--free' : 'gt-canvas-el--flow'} ${animClass} ${
        isSelected && isPreview ? 'gt-canvas-el--selected' : ''
      }`}
      data-frame-shape={element.frameShape}
      data-shadow={element.shadow}
      data-text-effect={element.textEffect}
      style={{
        ...(isFree
          ? {
              left: `${liveRect?.x ?? element.x}%`,
              top: `${liveRect?.y ?? element.y}%`,
              transform: `translate(-50%, -50%) rotate(${element.rotation || 0}deg) scale(${scaleX}, ${scaleY})`,
            }
          : {
              transform: `rotate(${element.rotation || 0}deg) scale(${scaleX}, ${scaleY})`,
            }),
        width: `${liveRect?.width ?? element.width}%`,
        zIndex: element.zIndex,
        opacity: element.opacity,
        animationDuration: `${element.durationSec || 6}s`,
        pointerEvents: isPreview ? 'auto' : undefined,
        cursor: isPreview ? (element.locked ? 'pointer' : isFree ? 'grab' : 'pointer') : undefined,
      }}
      onPointerDown={(e) => handlePointerDown(e, 'move')}
    >
      {children}
      {isPreview && isSelected && !element.locked && (
        <>
          <span className="gt-layer-handle gt-layer-handle--tl" />
          <span className="gt-layer-handle gt-layer-handle--tr" />
          <span className="gt-layer-handle gt-layer-handle--bl" />
          <span
            className="gt-layer-handle gt-layer-handle--br"
            title="Tarik untuk ubah ukuran"
            onPointerDown={(e) => handlePointerDown(e, 'resize')}
          />
        </>
      )}
    </div>
  );
}
