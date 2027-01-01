'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BLOCK_LIMITS } from '../../utils/config-normalizer';
import { autoDesignHeightPx } from './block-layout';
import { isFixedLayerElement } from './nav-model';
import { StartHiddenBadge } from './BlocksRenderer';
import { clampFontSize } from './text-style';
import type { ElementTransformEntry, ElementTransformPatch, FreeElementBoxProps } from './BlocksRenderer';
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
  widthLimitsOf,
  type HandleId,
  type Rect,
} from './drag-math';
import { isOutOfBounds, snapMoveRect, snapResizeRect, type BoxRect } from './snap-math';
import {
  clampGroupDelta,
  elementHeightPx,
  groupDropTransforms,
  measureElementHeights,
  resolveMovingElements,
} from './group-drag';
import { swallowNextClick } from './swallow-next-click';
import {
  elementTouchAction,
  isSmallElementForHandles,
  isTapMovement,
  shouldDragOnPointerDown,
} from './touch-rules';
import {
  MAX_INLINE_TEXT_LENGTH,
  canStartInlineTextEdit,
  isDoubleTap,
  normalizeInlineTextCommit,
} from './inline-text-edit';
/** Frame width in design px (see `BLOCK_LIMITS.refWidth`). */
const FRAME_WIDTH_PX = BLOCK_LIMITS.refWidth;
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

/** How much the camera enlarges the layer this element is on; 1 outside a Panggung 3D. */
function layerZoomOf(node: HTMLElement | null): number {
  const k = Number(node?.closest('[data-scene-k]')?.getAttribute('data-scene-k'));
  return k > 0 ? k : 1;
}

function designHeightOf(block: FreeElementBoxProps['block']): number {
  if (block.height.mode === 'screen') return BLOCK_LIMITS.refHeight;
  if (block.height.mode === 'fixed') return block.height.px ?? BLOCK_LIMITS.fixedHeightMin;
  return autoDesignHeightPx(block);
}

/**
 * Preview-only free element box: px based, scale aware. Emits `onTransformElement`
 * (or `onTransformElements` for multi-selection) once, on pointer-up, with design-px patches.
 */
export function InteractiveBlockElementBox({
  block,
  element,
  box,
  scale,
  isPreview,
  isSelected,
  selectedIds,
  layoutLocked,
  multiDragDelta,
  onSelect,
  onGuidesChange,
  onMultiDragDelta,
  onTransformElement,
  onTransformElements,
  startHiddenBadge = false,
  revision = 1,
  children,
}: FreeElementBoxProps) {
  const [live, setLive] = useState<LiveRect | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [liveFocal, setLiveFocal] = useState<FocalOverride | null>(null);
  const [textEditing, setTextEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [editStyle, setEditStyle] = useState<React.CSSProperties | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draftTextRef = useRef('');
  const textEditingRef = useRef(false);
  const lastTapRef = useRef(0);

  const inlineEditable = canStartInlineTextEdit({
    isPreview,
    locked: Boolean(element.locked),
    layoutLocked,
    selectedCount: selectedIds.length,
    element,
  });

  const enterInlineTextEdit = () => {
    if (!inlineEditable) return;
    const target = contentRef.current?.firstElementChild as HTMLElement | null;
    if (target && typeof window !== 'undefined') {
      const cs = window.getComputedStyle(target);
      setEditStyle({
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        fontStyle: cs.fontStyle,
        lineHeight: cs.lineHeight,
        letterSpacing: cs.letterSpacing,
        textAlign: cs.textAlign as React.CSSProperties['textAlign'],
        color: cs.color,
        textTransform: cs.textTransform as React.CSSProperties['textTransform'],
        backgroundColor: element.kind === 'button' ? cs.backgroundColor : 'transparent',
        borderRadius: element.kind === 'button' ? cs.borderRadius : undefined,
        padding: element.kind === 'button' ? cs.padding : '0',
      });
    } else {
      setEditStyle(null);
    }
    const initial = element.text ?? '';
    draftTextRef.current = initial;
    setDraftText(initial);
    textEditingRef.current = true;
    setTextEditing(true);
    window.requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.style.height = 'auto';
      ta.style.height = `${Math.max(ta.scrollHeight, 24)}px`;
      ta.focus();
      ta.select();
    });
  };

  const commitInlineTextEdit = (raw: string) => {
    if (!textEditingRef.current) return;
    textEditingRef.current = false;
    setTextEditing(false);
    setEditStyle(null);
    const kind = element.kind === 'button' ? 'button' : 'text';
    const committed = normalizeInlineTextCommit(raw, element.text, kind);
    if (committed !== null) {
      onTransformElement?.(block.id, element.id, { text: committed });
    }
  };

  useEffect(() => {
    if (textEditing && (!isSelected || !inlineEditable)) {
      commitInlineTextEdit(draftTextRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textEditing, isSelected, inlineEditable]);

  const canEdit = isPreview && element.positionMode === 'free' && !element.locked && !layoutLocked;
  const cropActive = cropMode && canEdit && isSelected && selectedIds.length <= 1;
  const cropCtx = (canPan = true) => ({
    canEdit,
    isSelected: isSelected && selectedIds.length <= 1,
    isPhoto: element.kind === 'photoFrame',
    hasImage: Boolean(rootRef.current?.querySelector('img')),
    canPan,
  });
  const [settling, setSettling] = useState(false);
  // Rendered height (design px) of an auto-height element, for the out-of-bounds badge.
  const [measuredHeight, setMeasuredHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const node = rootRef.current;
    if (!isPreview || !isSelected || !node || !(scale > 0) || typeof ResizeObserver === 'undefined') return;
    // Fires once on observe and again whenever the rendered box changes size.
    const observer = new ResizeObserver(() => {
      const next = node.offsetHeight / scale;
      if (next > 0) setMeasuredHeight((cur) => (cur !== undefined && Math.abs(cur - next) <= 0.5 ? cur : next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [isPreview, isSelected, scale]);

  // Crop mode never outlives the selection (studio Escape / chrome clicks do not reach this iframe).
  useEffect(() => {
    setCropMode((cur) => nextCropMode(cur, cropCtx(), 'sync'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, isSelected, selectedIds.length]);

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
      if (ev.key !== 'Escape') return;
      // Escape only leaves crop mode: keep it from reaching the studio (which would clear the selection).
      ev.stopPropagation();
      exit('escape');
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
    onSelect?.(element.id, { shiftKey: e.shiftKey });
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
    const s = (scale > 0 ? scale : 1) * layerZoomOf(rootRef.current);
    // Screen travel -> the element's own (unrotated, unflipped) axes, in design px.
    const rad = ((element.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let latest: FocalOverride | null = null;
    let moved = false;
    let rafId = 0;
    let pendingEvent: PointerEvent | null = null;

    const applyPan = (ev: PointerEvent) => {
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

    const handleMove = (ev: PointerEvent) => {
      pendingEvent = ev;
      if (!moved && Math.hypot(ev.clientX - start.clientX, ev.clientY - start.clientY) < DRAG_THRESHOLD_PX) return;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const nextEv = pendingEvent;
        pendingEvent = null;
        if (nextEv) applyPan(nextEv);
      });
    };

    const handleUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pendingEvent) {
        const finalEv = pendingEvent;
        pendingEvent = null;
        applyPan(finalEv);
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (moved) swallowNextClick(window);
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

  const onDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    // Fase C1.4: double-clicking a grouped element while the whole group is selected enters the group.
    if (element.groupId && selectedIds.length > 1) {
      onSelect?.(element.id, { memberOnly: true });
      return;
    }
    if (inlineEditable) {
      enterInlineTextEdit();
      return;
    }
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

    // Tahap 4c ("pilih dulu baru geser"): touch on an unselected element scrolls naturally;
    // only a clean tap (< 8px travel) selects it on pointerup.
    if (e.pointerType === 'touch' && mode === 'move' && !isSelected) {
      const startX = e.clientX;
      const startY = e.clientY;
      let cancelled = false;
      const onMove = (ev: PointerEvent) => {
        if (!isTapMovement(ev.clientX - startX, ev.clientY - startY, 'touch')) {
          cancelled = true;
        }
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };
      const onCancel = () => {
        cancelled = true;
        cleanup();
      };
      const onUp = (ev: PointerEvent) => {
        cleanup();
        if (!cancelled && isTapMovement(ev.clientX - startX, ev.clientY - startY, 'touch')) {
          onSelect?.(element.id, { shiftKey: false });
          swallowNextClick(window);
        }
      };
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onUp, { passive: true });
      window.addEventListener('pointercancel', onCancel, { passive: true });
      return;
    }

    const keepMultiOnDown = mode === 'move' && !e.shiftKey && isSelected && selectedIds.length > 1;
    if (!keepMultiOnDown) {
      onSelect?.(element.id, { shiftKey: e.shiftKey });
    }
    if (!shouldDragOnPointerDown({ pointerType: e.pointerType, mode, isSelected, canEdit }) || e.button > 0) return;
    e.preventDefault();

    const start = { clientX: e.clientX, clientY: e.clientY };
    // Panggung 3D: a layer the camera enlarged moves less under the same finger travel.
    const layerZoom = layerZoomOf(rootRef.current);
    const dragScale = scale * layerZoom;
    // Snap lines are drawn for elements at their own size only.
    const snapOff = Math.abs(layerZoom - 1) > 0.02;
    const resizeMode = resizeModeOf(element.kind);
    const isText = resizeMode === 'text';
    const widthLimits = widthLimitsOf(element.kind);
    // Rendered heights (design px): text and other auto-height elements have no heightPx.
    const measuredHeights = measureElementHeights(rootRef.current?.closest('[data-block-id]'), scale);
    const ownMeasured = rootRef.current && scale > 0 ? rootRef.current.offsetHeight / scale : 0;
    const baseHeight = elementHeightPx(element, ownMeasured);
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
    const frame = { width: FRAME_WIDTH_PX, height: clampHeight };

    const movingElements =
      mode === 'move'
        ? resolveMovingElements(block.elements, element, selectedIds, { shiftKey: e.shiftKey, isSelected })
        : [element];
    const movingIdSet = new Set(movingElements.map((el) => el.id));
    const movingIds = movingElements.map((el) => el.id);
    const movingRects = movingElements.map((el) => ({
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.id === element.id ? baseHeight : elementHeightPx(el, measuredHeights.get(el.id)),
    }));

    const siblings: BoxRect[] = block.elements
      .filter((el) => el.positionMode === 'free' && !el.hidden && !isFixedLayerElement(el) && !movingIdSet.has(el.id))
      .map((el) => ({
        x: el.x,
        y: el.y,
        width: el.width,
        height: elementHeightPx(el, measuredHeights.get(el.id)),
        rotation: el.rotation ?? 0,
      }));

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
        const p = applyMove({ x: base.x, y: base.y }, { dx: dxC, dy: dyC }, dragScale);
        const snapped = snapMoveRect(
          { x: p.x, y: p.y, width: base.width, height: base.height, rotation: base.rotation },
          siblings,
          frame,
          { disabled: ev.altKey || snapOff },
        );
        onGuidesChange?.(snapped.guides);
        if (movingElements.length > 1) {
          // One delta for the whole set, clamped on the combined box, so the shape never distorts.
          const d = clampGroupDelta(movingRects, snapped.x - base.x, snapped.y - base.y, FRAME_WIDTH_PX, clampHeight);
          onMultiDragDelta?.({ dx: d.dx, dy: d.dy, ids: movingIds });
          return { ...base, x: base.x + d.dx, y: base.y + d.dy };
        }
        const c = clampIntoFrame({ x: snapped.x, y: snapped.y, width: base.width, height: base.height }, FRAME_WIDTH_PX, clampHeight);
        return { ...base, x: c.x, y: c.y };
      }
      if (mode === 'rotate') {
        onGuidesChange?.([]);
        return { ...base, rotation: applyRotate(center, { x: ev.clientX, y: ev.clientY }) };
      }
      // The box is mirrored on screen when flipped; resolve the side that was really grabbed.
      const handle = visualHandle(mode, Boolean(element.flipX), Boolean(element.flipY));
      const isCorner = handle.length === 2;
      const keepRatio = isText ? true : resizeMode === 'box' ? !ev.shiftKey : false;
      let next = applyResizeBox(base, handle, { dx: dxC, dy: dyC }, dragScale, { keepRatio, ...widthLimits });
      let textFactor: number | undefined;
      if (isText && isCorner) {
        const raw = textScaleFactor(base, next);
        const fontSize = clampFontSize(baseFont * raw, revision);
        textFactor = fontSize / baseFont;
        if (Math.abs(textFactor - raw) > 1e-6) {
          const w = Math.max(1, Math.round(base.width * textFactor));
          next = applyResizeBox(base, handle, { dx: dxC, dy: dyC }, dragScale, { keepRatio, minW: w, maxW: w });
        }
        onGuidesChange?.([]);
      } else {
        const snapped = snapResizeRect(base, next, handle, siblings, frame, {
          disabled: ev.altKey || snapOff,
          keepRatio: resizeMode === 'box' && keepRatio,
          ...widthLimits,
        });
        next = {
          x: snapped.rect.x,
          y: snapped.rect.y,
          width: snapped.rect.width,
          height: snapped.rect.height,
          rotation: base.rotation,
        };
        onGuidesChange?.(snapped.guides);
      }
      const c = clampIntoFrame(next, FRAME_WIDTH_PX, clampHeight);
      return { x: c.x, y: c.y, width: next.width, height: next.height, rotation: base.rotation, textFactor };
    };

    let rafId = 0;
    let pendingEvent: PointerEvent | null = null;

    const applyMoveFrame = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.clientX, ev.clientY - start.clientY) < DRAG_THRESHOLD_PX) return;
      moved = true;
      latest = compute(ev);
      setLive(latest);
    };

    const handleMove = (ev: PointerEvent) => {
      pendingEvent = ev;
      if (!moved && Math.hypot(ev.clientX - start.clientX, ev.clientY - start.clientY) < DRAG_THRESHOLD_PX) return;
      moved = true;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const nextEv = pendingEvent;
        pendingEvent = null;
        if (nextEv) applyMoveFrame(nextEv);
      });
    };

    const handleUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pendingEvent) {
        const finalEv = pendingEvent;
        pendingEvent = null;
        applyMoveFrame(finalEv);
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setLive(null);
      onGuidesChange?.([]);
      onMultiDragDelta?.(null);
      if (!moved) {
        if (keepMultiOnDown) {
          onSelect?.(element.id, { shiftKey: false });
        } else if (e.pointerType === 'touch' && inlineEditable) {
          const now = Date.now();
          if (isDoubleTap(lastTapRef.current, now)) {
            lastTapRef.current = 0;
            enterInlineTextEdit();
          } else {
            lastTapRef.current = now;
          }
        }
        return;
      }
      swallowNextClick(window);
      if (!latest) return;

      if (mode === 'move' && movingElements.length > 1 && onTransformElements) {
        const heights = new Map(movingElements.map((el, i) => [el.id, movingRects[i]!.height]));
        const transforms: ElementTransformEntry[] = groupDropTransforms(
          movingElements,
          heights,
          latest.x - base.x,
          latest.y - base.y,
          designHeight,
        );
        onTransformElements(block.id, transforms);
        return;
      }

      if (!onTransformElement) return;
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
          patch.fontSizePx = clampFontSize(baseFont * latest.textFactor, revision);
        }
      }
      onTransformElement(block.id, element.id, patch);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const followerDx = !live && multiDragDelta ? multiDragDelta.dx : 0;
  const followerDy = !live && multiDragDelta ? multiDragDelta.dy : 0;
  const x = (live?.x ?? element.x) + followerDx;
  const y = (live?.y ?? element.y) + followerDy;
  const width = live?.width ?? element.width;
  const liveHeight = live && resizeModeOf(element.kind) === 'box' ? live.height : undefined;
  const textFactor = live?.textFactor;
  const rotation = live?.rotation ?? element.rotation ?? 0;

  const effectiveHeight = liveHeight ?? elementHeightPx(element, measuredHeight);
  const blockHForOob = block.height.mode === 'auto' ? null : designHeightOf(block);
  const showOobBadge =
    // Depth layers reach past the screen on purpose.
    element.scene?.passAt === undefined &&
    isPreview &&
    isSelected &&
    isOutOfBounds({ x, y, width, height: effectiveHeight, rotation }, FRAME_WIDTH_PX, blockHForOob);

  const dxPx = (x - element.x) * scale;
  const dyPx = (y - element.y) * scale;
  const transforms: string[] = [];
  if (Math.abs(dxPx) > 1e-4 || Math.abs(dyPx) > 1e-4) {
    transforms.push(`translate3d(${dxPx}px, ${dyPx}px, 0)`);
  }
  if (rotation) transforms.push(`rotate(${rotation}deg)`);
  if (element.flipX) transforms.push('scaleX(-1)');
  if (element.flipY) transforms.push('scaleY(-1)');

  const smallHandles = isPreview && isSelected && isSmallElementForHandles(width * scale, effectiveHeight * scale);
  const dragging = live !== null || (multiDragDelta !== null && multiDragDelta !== undefined);

  return (
    <div
      ref={rootRef}
      className={`gt-free-el gt-free-el--interactive${isSelected ? ' gt-free-el--selected' : ''}${cropActive ? ' gt-free-el--crop' : ''}${textEditing ? ' gt-free-el--editing' : ''}${element.groupId && isSelected ? ' gt-free-el--grouped' : ''}${smallHandles ? ' gt-free-el--small-handles' : ''}`}
      data-element-id={element.id}
      data-locked={element.locked ? 'true' : undefined}
      data-group-id={element.groupId ?? undefined}
      style={{
        position: 'absolute',
        left: `${box.left}px`,
        top: `${box.top}px`,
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
        willChange: dragging ? 'transform' : undefined,
        cursor: isPreview ? (textEditing ? 'text' : cropActive ? 'move' : canEdit ? 'grab' : 'pointer') : undefined,
        touchAction: isPreview ? (textEditing ? 'auto' : elementTouchAction({ canEdit, isSelected })) : undefined,
      }}
      onPointerDown={
        textEditing
          ? (e) => e.stopPropagation()
          : (e) => (pointerActionFor(cropActive) === 'pan' ? startPan(e) : startDrag(e, 'move'))
      }
      onDoubleClick={isPreview && !textEditing ? onDoubleClick : undefined}
      onClick={isPreview ? (e) => e.stopPropagation() : undefined}
    >
      <div
        ref={contentRef}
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
        {textEditing ? (
          <textarea
            ref={textareaRef}
            className="gt-inline-text-editor"
            aria-label={element.kind === 'button' ? 'Edit teks tombol' : 'Edit teks'}
            value={draftText}
            maxLength={MAX_INLINE_TEXT_LENGTH}
            rows={1}
            style={editStyle ?? undefined}
            onChange={(e) => {
              const val = e.target.value;
              draftTextRef.current = val;
              setDraftText(val);
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${Math.max(e.currentTarget.scrollHeight, 24)}px`;
            }}
            onBlur={() => commitInlineTextEdit(draftTextRef.current)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                commitInlineTextEdit(draftTextRef.current);
              } else if (e.key === 'Enter' && (element.kind === 'button' || e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                commitInlineTextEdit(draftTextRef.current);
              }
            }}
          />
        ) : (
          <FocalOverrideContext.Provider value={liveFocal}>{children}</FocalOverrideContext.Provider>
        )}
      </div>
      {showOobBadge && (
        <span className="gt-oob-badge" role="status">
          Keluar batas
        </span>
      )}
      {startHiddenBadge && <StartHiddenBadge />}
      {isPreview && isSelected && canEdit && !cropActive && !textEditing && selectedIds.length <= 1 && (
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
