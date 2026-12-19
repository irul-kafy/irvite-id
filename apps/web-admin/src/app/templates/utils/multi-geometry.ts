/**
 * Pure geometry helpers for Fase C1.2 (marquee multi-selection) and C1.3
 * (align 6 directions & distribute evenly).
 * Applies strictly to `positionMode === 'free'` elements (per spec §11.4).
 */

import type { CanvasElement } from './template-studio-model';
import { rotatedBounds, type Aabb, type BoxRect, type SnapFrame } from './snap-geometry';

export type AlignKind = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';

export interface MarqueeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElementPositionPatch {
  id: string;
  patch: Partial<CanvasElement>;
}

const POSITION_MIN_PX = -200;
const POSITION_MAX_PX = 2600;
const clampPos = (v: number): number => Math.min(POSITION_MAX_PX, Math.max(POSITION_MIN_PX, Math.round(v) + 0));

function isFreeElement(el: CanvasElement): boolean {
  return (el.positionMode ?? 'free') === 'free';
}

export function elementBoxRect(
  el: CanvasElement,
  heights?: ReadonlyMap<string, number>,
): BoxRect {
  const width = typeof el.width === 'number' && el.width > 0 ? el.width : 120;
  const fallbackHeight =
    el.kind === 'text'
      ? Math.max(24, Math.round((el.fontSizePx ?? 16) * (el.lineHeight ?? 1.4)))
      : el.kind === 'divider'
        ? Math.max(4, el.borderWidthPx ?? 2)
        : 48;
  const height =
    typeof el.heightPx === 'number' && el.heightPx > 0
      ? el.heightPx
      : heights?.get(el.id) ?? fallbackHeight;
  return {
    x: el.x ?? 0,
    y: el.y ?? 0,
    width,
    height,
    rotation: el.rotation ?? 0,
  };
}

/**
 * Returns ids of visible `free` elements whose rotated AABB intersects `marquee`.
 * Flow/sticky and hidden elements are excluded.
 */
export function elementsInMarquee(
  elements: readonly CanvasElement[],
  marquee: MarqueeRect,
  heights?: ReadonlyMap<string, number>,
): string[] {
  const mLeft = Math.min(marquee.x, marquee.x + marquee.width);
  const mRight = Math.max(marquee.x, marquee.x + marquee.width);
  const mTop = Math.min(marquee.y, marquee.y + marquee.height);
  const mBottom = Math.max(marquee.y, marquee.y + marquee.height);

  const ids: string[] = [];
  for (const el of elements) {
    if (!isFreeElement(el) || el.hidden) continue;
    const b = rotatedBounds(elementBoxRect(el, heights));
    const intersects =
      b.right >= mLeft && b.left <= mRight && b.bottom >= mTop && b.top <= mBottom;
    if (intersects) ids.push(el.id);
  }
  return ids;
}

/**
 * Computes position patches to align free, unlocked elements along `kind`.
 * - 1 element: aligns to the block frame.
 * - 2+ elements: aligns to the combined selection AABB.
 * Uses visual rotated AABB so 45°/90° rotated elements line up accurately.
 */
export function alignElements(
  elements: readonly CanvasElement[],
  kind: AlignKind,
  frame: SnapFrame,
  heights?: ReadonlyMap<string, number>,
): ElementPositionPatch[] {
  const items = elements
    .filter((el) => isFreeElement(el) && !el.locked && !el.hidden)
    .map((el) => ({ el, aabb: rotatedBounds(elementBoxRect(el, heights)) }));

  if (items.length === 0) return [];

  let refLeft: number;
  let refRight: number;
  let refTop: number;
  let refBottom: number;

  if (items.length === 1) {
    refLeft = 0;
    refRight = frame.width;
    refTop = 0;
    if (frame.height === null && (kind === 'centerY' || kind === 'bottom')) {
      return [];
    }
    refBottom = frame.height ?? items[0]!.aabb.bottom;
  } else {
    refLeft = Math.min(...items.map((i) => i.aabb.left));
    refRight = Math.max(...items.map((i) => i.aabb.right));
    refTop = Math.min(...items.map((i) => i.aabb.top));
    refBottom = Math.max(...items.map((i) => i.aabb.bottom));
  }

  const refCenterX = (refLeft + refRight) / 2;
  const refCenterY = (refTop + refBottom) / 2;

  const patches: ElementPositionPatch[] = [];
  for (const { el, aabb } of items) {
    if (kind === 'left' || kind === 'centerX' || kind === 'right') {
      const dx =
        kind === 'left'
          ? refLeft - aabb.left
          : kind === 'right'
            ? refRight - aabb.right
            : refCenterX - aabb.centerX;
      const nextX = clampPos((el.x ?? 0) + dx);
      if (nextX !== (el.x ?? 0)) {
        patches.push({ id: el.id, patch: { x: nextX } });
      }
    } else {
      const dy =
        kind === 'top'
          ? refTop - aabb.top
          : kind === 'bottom'
            ? refBottom - aabb.bottom
            : refCenterY - aabb.centerY;
      const nextY = clampPos((el.y ?? 0) + dy);
      if (nextY !== (el.y ?? 0)) {
        patches.push({ id: el.id, patch: { y: nextY } });
      }
    }
  }
  return patches;
}

/**
 * Evenly distributes gaps between 3+ free, unlocked elements along `axis`.
 * Preserves the outer two elements and shifts intermediate elements by visual AABB.
 */
export function distributeElements(
  elements: readonly CanvasElement[],
  axis: DistributeAxis,
  heights?: ReadonlyMap<string, number>,
): ElementPositionPatch[] {
  const items: Array<{ el: CanvasElement; aabb: Aabb }> = elements
    .filter((el) => isFreeElement(el) && !el.locked && !el.hidden)
    .map((el) => ({ el, aabb: rotatedBounds(elementBoxRect(el, heights)) }));

  if (items.length < 3) return [];

  if (axis === 'horizontal') {
    items.sort((a, b) => a.aabb.centerX - b.aabb.centerX);
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const totalSpan = last.aabb.right - first.aabb.left;
    const sumWidth = items.reduce((acc, i) => acc + i.aabb.width, 0);
    const gap = (totalSpan - sumWidth) / (items.length - 1);

    const patches: ElementPositionPatch[] = [];
    let cursor = first.aabb.right + gap;
    for (let idx = 1; idx < items.length - 1; idx++) {
      const { el, aabb } = items[idx]!;
      const dx = cursor - aabb.left;
      const nextX = clampPos((el.x ?? 0) + dx);
      if (nextX !== (el.x ?? 0)) {
        patches.push({ id: el.id, patch: { x: nextX } });
      }
      cursor += aabb.width + gap;
    }
    return patches;
  }

  items.sort((a, b) => a.aabb.centerY - b.aabb.centerY);
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const totalSpan = last.aabb.bottom - first.aabb.top;
  const sumHeight = items.reduce((acc, i) => acc + i.aabb.height, 0);
  const gap = (totalSpan - sumHeight) / (items.length - 1);

  const patches: ElementPositionPatch[] = [];
  let cursor = first.aabb.bottom + gap;
  for (let idx = 1; idx < items.length - 1; idx++) {
    const { el, aabb } = items[idx]!;
    const dy = cursor - aabb.top;
    const nextY = clampPos((el.y ?? 0) + dy);
    if (nextY !== (el.y ?? 0)) {
      patches.push({ id: el.id, patch: { y: nextY } });
    }
    cursor += aabb.height + gap;
  }
  return patches;
}
