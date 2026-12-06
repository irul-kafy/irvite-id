'use client';

import React, { useRef, useState } from 'react';
import type { NormalizedAnimatedLayerConfig } from '../../utils/config-normalizer';

interface InteractiveLayerBoxProps {
  layer: NormalizedAnimatedLayerConfig;
  src: string;
  isPreview: boolean;
  isSelected: boolean;
  onSelect?: (id: string) => void;
  onTransform?: (
    id: string,
    patch: { x?: number; y?: number; width?: number; rotation?: number },
  ) => void;
}

export function InteractiveLayerBox({
  layer,
  src,
  isPreview,
  isSelected,
  onSelect,
  onTransform,
}: InteractiveLayerBoxProps) {
  const [liveRect, setLiveRect] = useState<{ x?: number; y?: number; width?: number } | null>(null);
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

  const handlePointerDown = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'resize',
  ) => {
    if (!isPreview || layer.locked) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect?.(layer.id);

    const parent = e.currentTarget.offsetParent as HTMLElement | null;
    const rect = parent?.getBoundingClientRect() ?? { width: 390, height: 780 };
    dragStartRef.current = {
      mode,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: layer.x,
      startY: layer.y,
      startWidth: layer.width,
      parentW: Math.max(100, rect.width),
      parentH: Math.max(100, rect.height),
    };

    const handleMove = (ev: PointerEvent) => {
      const st = dragStartRef.current;
      if (!st) return;
      const dx = ev.clientX - st.clientX;
      const dy = ev.clientY - st.clientY;
      if (st.mode === 'move') {
        const nextX = Math.min(100, Math.max(0, Math.round(st.startX + (dx / st.parentW) * 100)));
        const nextY = Math.min(100, Math.max(0, Math.round(st.startY + (dy / st.parentH) * 100)));
        const patch = { x: nextX, y: nextY };
        liveRectRef.current = patch;
        setLiveRect(patch);
      } else {
        const nextW = Math.min(100, Math.max(5, Math.round(st.startWidth + (dx / st.parentW) * 100)));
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
        onTransform?.(layer.id, finalPatch);
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const scaleX = layer.flipX ? -1 : 1;
  const scaleY = layer.flipY ? -1 : 1;
  const animClass = layer.infiniteAnimation !== false ? `gt-anim-layer--${layer.animation}` : '';

  return (
    <div
      className={`gt-anim-layer-wrap ${animClass} ${isSelected && isPreview ? 'gt-anim-layer-wrap--selected' : ''}`}
      data-frame-shape={layer.frameShape}
      data-shadow={layer.shadow}
      style={{
        left: `${liveRect?.x ?? layer.x}%`,
        top: `${liveRect?.y ?? layer.y}%`,
        width: `${liveRect?.width ?? layer.width}%`,
        zIndex: layer.zIndex,
        opacity: layer.opacity,
        animationDuration: `${layer.durationSec}s`,
        pointerEvents: isPreview && !layer.locked ? 'auto' : 'none',
        cursor: isPreview && !layer.locked ? 'grab' : 'default',
      }}
      onPointerDown={(e) => handlePointerDown(e, 'move')}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="gt-anim-layer__img"
        style={{
          transform: `rotate(${layer.rotation || 0}deg) scale(${scaleX}, ${scaleY})`,
        }}
      />
      {isPreview && isSelected && !layer.locked && (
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
