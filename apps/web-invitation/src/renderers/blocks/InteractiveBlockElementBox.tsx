'use client';

import React, { useRef, useState } from 'react';
import { BLOCK_LIMITS } from '../../utils/config-normalizer';
import { autoDesignHeightPx } from './block-layout';
import type { ElementTransformPatch, FreeElementBoxProps } from './BlocksRenderer';
import { anchorAfterDrop, applyMove, applyResize, applyRotate } from './drag-math';

/** Height assumed for an element without `heightPx`; same value `block-layout` uses. */
const ESTIMATED_ELEMENT_HEIGHT_PX = 60;
/** Pointer travel (client px) below which a press counts as a click, not a drag. */
const DRAG_THRESHOLD_PX = 2;

type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type DragMode = 'move' | 'rotate' | HandleId;

const HANDLES: HandleId[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_CURSOR: Record<HandleId, string> = {
  nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize',
  se: 'nwse-resize', s: 'ns-resize', sw: 'nesw-resize', w: 'ew-resize',
};

type LiveRect = { x: number; y: number; width: number; rotation: number };

function designHeightOf(block: FreeElementBoxProps['block']): number {
  if (block.height.mode === 'screen') return BLOCK_LIMITS.refHeight;
  if (block.height.mode === 'fixed') return block.height.px ?? BLOCK_LIMITS.fixedHeightMin;
  return autoDesignHeightPx(block);
}

/**
 * Preview-only free element box: px based, scale aware. Emits `onTransformElement`
 * once, on pointer-up, with a patch in design px.
 */
export function InteractiveBlockElementBox({
  block,
  element,
  box,
  scale,
  isPreview,
  isSelected,
  onSelect,
  onTransformElement,
  children,
}: FreeElementBoxProps) {
  const [live, setLive] = useState<LiveRect | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const canEdit = isPreview && element.positionMode === 'free' && !element.locked;

  const startDrag = (e: React.PointerEvent<HTMLElement>, mode: DragMode) => {
    if (!isPreview) return;
    e.stopPropagation();
    onSelect?.(element.id);
    if (!canEdit || e.button > 0) return;
    e.preventDefault();

    const start = { clientX: e.clientX, clientY: e.clientY };
    const base = { x: element.x, y: element.y, width: element.width, rotation: element.rotation ?? 0 };
    const rect = rootRef.current?.getBoundingClientRect();
    const center = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: e.clientX, y: e.clientY };
    const heightPx = element.heightPx ?? ESTIMATED_ELEMENT_HEIGHT_PX;
    const rad = (-base.rotation * Math.PI) / 180;
    let latest: LiveRect | null = null;
    let moved = false;

    const compute = (ev: PointerEvent): LiveRect => {
      const dxC = ev.clientX - start.clientX;
      const dyC = ev.clientY - start.clientY;
      if (mode === 'move') {
        const p = applyMove({ x: base.x, y: base.y }, { dx: dxC, dy: dyC }, scale);
        return { ...base, x: p.x, y: p.y };
      }
      if (mode === 'rotate') {
        return { ...base, rotation: applyRotate(center, { x: ev.clientX, y: ev.clientY }) };
      }
      // Resize: project the pointer delta onto the element's own axes.
      const dx = dxC * Math.cos(rad) - dyC * Math.sin(rad);
      const dy = dxC * Math.sin(rad) + dyC * Math.cos(rad);
      const leftSide = mode === 'w' || mode === 'nw' || mode === 'sw';
      const growth = mode === 'n' ? -dy : mode === 's' ? dy : leftSide ? -dx : dx;
      const width = applyResize(base.width, growth, scale);
      // Left-side handles keep the right edge fixed.
      const x = leftSide ? base.x + (base.width - width) : base.x;
      return { ...base, x, width };
    };

    const handleMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.clientX, ev.clientY - start.clientY) < DRAG_THRESHOLD_PX) return;
      moved = true;
      latest = compute(ev);
      setLive(latest);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setLive(null);
      if (!moved || !latest || !onTransformElement) return;
      const patch: ElementTransformPatch = {};
      if (mode === 'move') {
        patch.x = latest.x;
        patch.y = latest.y;
        patch.anchorY = anchorAfterDrop(latest.y + heightPx / 2, designHeightOf(block));
      } else if (mode === 'rotate') {
        patch.rotation = latest.rotation;
      } else {
        patch.width = latest.width;
        if (latest.x !== base.x) patch.x = latest.x;
      }
      onTransformElement(block.id, element.id, patch);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const x = live?.x ?? element.x;
  const y = live?.y ?? element.y;
  const width = live?.width ?? element.width;
  const rotation = live?.rotation ?? element.rotation ?? 0;

  const transforms: string[] = [];
  if (rotation) transforms.push(`rotate(${rotation}deg)`);
  if (element.flipX) transforms.push('scaleX(-1)');
  if (element.flipY) transforms.push('scaleY(-1)');

  return (
    <div
      ref={rootRef}
      className={`gt-free-el gt-free-el--interactive${isSelected ? ' gt-free-el--selected' : ''}`}
      data-element-id={element.id}
      data-locked={element.locked ? 'true' : undefined}
      style={{
        position: 'absolute',
        left: `${box.left + (x - element.x) * scale}px`,
        top: `${box.top + (y - element.y) * scale}px`,
        width: `${width * scale}px`,
        height: element.heightPx !== undefined ? `${element.heightPx * scale}px` : undefined,
        zIndex: element.zIndex,
        opacity: element.opacity,
        transform: transforms.length ? transforms.join(' ') : undefined,
        cursor: isPreview ? (canEdit ? 'grab' : 'pointer') : undefined,
        touchAction: canEdit ? 'none' : undefined,
      }}
      onPointerDown={(e) => startDrag(e, 'move')}
      onClick={isPreview ? (e) => e.stopPropagation() : undefined}
    >
      <div className="gt-free-el__content" style={{ width: `${width}px`, zoom: scale }}>
        {children}
      </div>
      {isPreview && isSelected && canEdit && (
        <>
          {HANDLES.map((h) => (
            <span
              key={h}
              className={`gt-blk-handle gt-blk-handle--${h}`}
              style={{ cursor: HANDLE_CURSOR[h] }}
              onPointerDown={(e) => startDrag(e, h)}
            />
          ))}
          <span
            className="gt-blk-handle gt-blk-handle--rotate"
            title="Putar"
            onPointerDown={(e) => startDrag(e, 'rotate')}
          />
        </>
      )}
    </div>
  );
}
