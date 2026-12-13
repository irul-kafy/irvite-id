'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BLOCK_LIMITS } from '../../utils/config-normalizer';
import { autoDesignHeightPx } from './block-layout';
import type { ElementTransformPatch, FreeElementBoxProps } from './BlocksRenderer';
import { FocalOverrideContext, type FocalOverride } from './PhotoFrame';
import { focalAfterDrag, focalSettled, nextCropMode, panAxes, pointerActionFor, roundFocal } from './photo-focal';
import {
  anchorAfterDrop,
  applyMove,
  applyResizeBox,
  applyRotate,
  clampIntoFrame,
  handlesFor,
  resizeModeOf,
  textScaleFactor,
  visualHandle,
  type HandleId,
  type Rect,
} from './drag-math';

/** Height assumed when an element has no `heightPx` and cannot be measured; same value `block-layout` uses. */
const ESTIMATED_ELEMENT_HEIGHT_PX = 60;
/** Frame width in design px (see `BLOCK_LIMITS.refWidth`). */
const FRAME_WIDTH_PX = BLOCK_LIMITS.refWidth;
const MIN_FONT_SIZE_PX = 10;
const MAX_FONT_SIZE_PX = 72;
/** Pointer travel (client px) below which a press counts as a click, not a drag. */
const DRAG_THRESHOLD_PX = 2;

type DragMode = 'move' | 'rotate' | HandleId;

const HANDLE_CURSOR: Record<HandleId, string> = {
  nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize',
  se: 'nwse-resize', s: 'ns-resize', sw: 'nesw-resize', w: 'ew-resize',
};

type LiveRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** Text corner drag: proportional factor applied to the content (live preview and fontSizePx on commit). */
  textFactor?: number;
};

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
  const [cropMode, setCropMode] = useState(false);
  const [liveFocal, setLiveFocal] = useState<FocalOverride | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const canEdit = isPreview && element.positionMode === 'free' && !element.locked;
  const cropActive = cropMode && canEdit && isSelected;
  const cropCtx = (canPan = true) => ({
    canEdit,
    isSelected,
    isPhoto: element.kind === 'photoFrame',
    hasImage: Boolean(rootRef.current?.querySelector('img')),
    canPan,
  });
  const [settling, setSettling] = useState(false);

  // Crop mode never outlives the selection (studio Escape / chrome clicks do not reach this iframe).
  useEffect(() => {
    setCropMode((cur) => nextCropMode(cur, cropCtx(), 'sync'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, isSelected]);

  // Keep the live focal after pointer-up until the committed value round-trips back (or 1 s).
  useEffect(() => {
    if (!settling) return;
    if (!liveFocal || focalSettled(liveFocal, element)) {
      setLiveFocal(null);
      setSettling(false);
      return;
    }
    const t = window.setTimeout(() => {
      setLiveFocal(null);
      setSettling(false);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [settling, liveFocal, element.focalX, element.focalY]);

  // Crop mode ends on Escape or a pointer-down outside the element.
  useEffect(() => {
    if (!cropActive) return;
    const exit = (event: 'escape' | 'outside' | 'blur') =>
      setCropMode((cur) => nextCropMode(cur, cropCtx(), event));
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') exit('escape');
    };
    const onDown = (ev: PointerEvent) => {
      if (ev.target instanceof Node && rootRef.current?.contains(ev.target)) return;
      exit('outside');
    };
    const onBlur = () => exit('blur');
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [cropActive]);

  const startPan = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    onSelect?.(element.id);
    if (e.button > 0) return;
    e.preventDefault();
    setSettling(false);
    const img = rootRef.current?.querySelector('img');
    const start = { clientX: e.clientX, clientY: e.clientY };
    const baseFocal = { focalX: element.focalX ?? 50, focalY: element.focalY ?? 50 };
    const boxW = element.width;
    const boxH = element.heightPx !== undefined && element.heightPx > 0 ? element.heightPx : element.width;
    const naturalW = img?.naturalWidth ?? 0;
    const naturalH = img?.naturalHeight ?? 0;
    const fit = element.fit ?? 'cover';
    const s = scale > 0 ? scale : 1;
    // Screen travel -> the element's own (unrotated, unflipped) axes, in design px.
    const rad = ((element.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let latest: FocalOverride | null = null;
    let moved = false;

    const handleMove = (ev: PointerEvent) => {
      const dxC = ev.clientX - start.clientX;
      const dyC = ev.clientY - start.clientY;
      if (!moved && Math.hypot(dxC, dyC) < DRAG_THRESHOLD_PX) return;
      moved = true;
      const lx = (dxC * cos + dyC * sin) / s;
      const ly = (-dxC * sin + dyC * cos) / s;
      const raw = focalAfterDrag({
        ...baseFocal,
        dxPx: element.flipX ? -lx : lx,
        dyPx: element.flipY ? -ly : ly,
        boxW, boxH, naturalW, naturalH, fit,
      });
      latest = { focalX: roundFocal(raw.focalX), focalY: roundFocal(raw.focalY) };
      setLiveFocal(latest);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (!moved || !latest || !onTransformElement || (latest.focalX === baseFocal.focalX && latest.focalY === baseFocal.focalY)) {
        setLiveFocal(null);
        return;
      }
      setSettling(true);
      onTransformElement(block.id, element.id, { focalX: latest.focalX, focalY: latest.focalY });
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const onDoubleClick = () => {
    const img = rootRef.current?.querySelector('img');
    const axes = panAxes({
      boxW: element.width,
      boxH: element.heightPx !== undefined && element.heightPx > 0 ? element.heightPx : element.width,
      naturalW: img?.naturalWidth ?? 0,
      naturalH: img?.naturalHeight ?? 0,
      fit: element.fit ?? 'cover',
    });
    setCropMode((cur) => nextCropMode(cur, cropCtx(axes.x || axes.y), 'dblclick'));
  };

  const startDrag = (e: React.PointerEvent<HTMLElement>, mode: DragMode) => {
    if (!isPreview) return;
    e.stopPropagation();
    onSelect?.(element.id);
    if (!canEdit || e.button > 0) return;
    e.preventDefault();

    const start = { clientX: e.clientX, clientY: e.clientY };
    const resizeMode = resizeModeOf(element.kind);
    const isText = resizeMode === 'text';
    const measured = rootRef.current && scale > 0 ? rootRef.current.offsetHeight / scale : 0;
    const baseHeight =
      element.heightPx !== undefined && element.heightPx > 0
        ? element.heightPx
        : measured > 0
          ? measured
          : ESTIMATED_ELEMENT_HEIGHT_PX;
    const base: Rect = {
      x: element.x,
      y: element.y,
      width: element.width,
      height: baseHeight,
      rotation: element.rotation ?? 0,
    };
    const baseFont = element.fontSizePx > 0 ? element.fontSizePx : 16;
    const designHeight = designHeightOf(block);
    // Auto blocks grow with content: no block-derived upper bound for y.
    const clampHeight = block.height.mode === 'auto' ? null : designHeight;
    const rect = rootRef.current?.getBoundingClientRect();
    const center = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: e.clientX, y: e.clientY };
    let latest: LiveRect | null = null;
    let moved = false;

    const compute = (ev: PointerEvent): LiveRect => {
      const dxC = ev.clientX - start.clientX;
      const dyC = ev.clientY - start.clientY;
      if (mode === 'move') {
        const p = applyMove({ x: base.x, y: base.y }, { dx: dxC, dy: dyC }, scale);
        const c = clampIntoFrame({ ...p, width: base.width, height: base.height }, FRAME_WIDTH_PX, clampHeight);
        return { ...base, x: c.x, y: c.y };
      }
      if (mode === 'rotate') {
        return { ...base, rotation: applyRotate(center, { x: ev.clientX, y: ev.clientY }) };
      }
      // The box is mirrored on screen when flipped; resolve the side that was really grabbed.
      const handle = visualHandle(mode, Boolean(element.flipX), Boolean(element.flipY));
      const isCorner = handle.length === 2;
      const keepRatio = isText ? true : resizeMode === 'box' ? !ev.shiftKey : false;
      let next = applyResizeBox(base, handle, { dx: dxC, dy: dyC }, scale, { keepRatio });
      let textFactor: number | undefined;
      if (isText && isCorner) {
        const raw = textScaleFactor(base, next);
        const fontSize = Math.min(MAX_FONT_SIZE_PX, Math.max(MIN_FONT_SIZE_PX, Math.round(baseFont * raw)));
        textFactor = fontSize / baseFont;
        if (Math.abs(textFactor - raw) > 1e-6) {
          // Clamped: the box follows the clamped factor instead of the pointer.
          const w = Math.max(1, Math.round(base.width * textFactor));
          next = applyResizeBox(base, handle, { dx: dxC, dy: dyC }, scale, { keepRatio, minW: w, maxW: w });
        }
      }
      const c = clampIntoFrame(next, FRAME_WIDTH_PX, clampHeight);
      return { x: c.x, y: c.y, width: next.width, height: next.height, rotation: base.rotation, textFactor };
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
        patch.anchorY = anchorAfterDrop(latest.y + base.height / 2, designHeight);
      } else if (mode === 'rotate') {
        patch.rotation = latest.rotation;
      } else {
        patch.width = latest.width;
        if (latest.x !== base.x) patch.x = latest.x;
        if (latest.y !== base.y) patch.y = latest.y;
        if (resizeMode === 'box' && latest.height !== base.height) patch.heightPx = latest.height;
        if (latest.textFactor !== undefined) {
          patch.fontSizePx = Math.min(MAX_FONT_SIZE_PX, Math.max(MIN_FONT_SIZE_PX, Math.round(baseFont * latest.textFactor)));
        }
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
  const liveHeight = live && resizeModeOf(element.kind) === 'box' ? live.height : undefined;
  const textFactor = live?.textFactor;
  const rotation = live?.rotation ?? element.rotation ?? 0;

  const transforms: string[] = [];
  if (rotation) transforms.push(`rotate(${rotation}deg)`);
  if (element.flipX) transforms.push('scaleX(-1)');
  if (element.flipY) transforms.push('scaleY(-1)');

  return (
    <div
      ref={rootRef}
      className={`gt-free-el gt-free-el--interactive${isSelected ? ' gt-free-el--selected' : ''}${cropActive ? ' gt-free-el--crop' : ''}`}
      data-element-id={element.id}
      data-locked={element.locked ? 'true' : undefined}
      style={{
        position: 'absolute',
        left: `${box.left + (x - element.x) * scale}px`,
        top: `${box.top + (y - element.y) * scale}px`,
        width: `${width * scale}px`,
        height:
          liveHeight !== undefined
            ? `${liveHeight * scale}px`
            : element.heightPx !== undefined
              ? `${element.heightPx * scale}px`
              : undefined,
        zIndex: element.zIndex,
        opacity: element.opacity,
        transform: transforms.length ? transforms.join(' ') : undefined,
        cursor: isPreview ? (cropActive ? 'move' : canEdit ? 'grab' : 'pointer') : undefined,
        touchAction: canEdit ? 'none' : undefined,
      }}
      onPointerDown={(e) => (pointerActionFor(cropActive) === 'pan' ? startPan(e) : startDrag(e, 'move'))}
      onDoubleClick={isPreview ? onDoubleClick : undefined}
      onClick={isPreview ? (e) => e.stopPropagation() : undefined}
    >
      <div
        className="gt-free-el__content"
        // Live box resize (preview only): lets the photo frame follow the dragged height.
        data-live-height={liveHeight !== undefined ? 'true' : undefined}
        style={{
          ...(liveHeight !== undefined ? ({ '--gt-live-height': `${liveHeight}px` } as React.CSSProperties) : null),
          // Text corner drag: keep the wrapping width and scale the glyphs live.
          width: `${textFactor !== undefined ? element.width : width}px`,
          zoom: textFactor !== undefined ? scale * textFactor : scale,
        }}
      >
        <FocalOverrideContext.Provider value={liveFocal}>{children}</FocalOverrideContext.Provider>
      </div>
      {isPreview && isSelected && canEdit && !cropActive && (
        <>
          {handlesFor(resizeModeOf(element.kind)).map((h) => (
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
