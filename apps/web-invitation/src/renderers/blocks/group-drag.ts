/**
 * Pure helpers for multi-element / group drags in the studio preview (Fase C1.2, C1.4).
 * The whole moving set shares one delta, clamped once on its combined box, and one anchorY,
 * so a group keeps its shape in the studio and on phones of any height.
 */

import type { AnchorY } from '../../preview/preview-types';
import { anchorAfterDrop, clampIntoFrame } from './drag-math';

/** Height assumed when an element has no `heightPx` and cannot be measured; same value `block-layout` uses. */
export const ESTIMATED_ELEMENT_HEIGHT_PX = 60;

export interface DragElement {
  id: string;
  positionMode: string;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  x: number;
  y: number;
  width: number;
  heightPx?: number;
}

export interface MovingOptions {
  shiftKey: boolean;
  /** The pressed element is already part of the studio selection. */
  isSelected: boolean;
}

const movable = (e: DragElement): boolean => e.positionMode === 'free' && !e.locked && !e.hidden;

/**
 * Elements one move gesture drags:
 * - an existing multi-selection that contains the pressed element → its free, unlocked, visible members;
 * - a grouped element pressed without Shift (and not entered via double-click) → its whole group;
 * - otherwise just the pressed element.
 */
export function resolveMovingElements<T extends DragElement>(
  elements: readonly T[],
  pressed: T,
  selectedIds: readonly string[],
  opts: MovingOptions,
): T[] {
  if (!opts.shiftKey && opts.isSelected && selectedIds.length > 1) {
    return elements.filter((e) => movable(e) && selectedIds.includes(e.id));
  }
  const enteredGroup = opts.isSelected && selectedIds.length === 1;
  if (!opts.shiftKey && !enteredGroup && pressed.groupId) {
    const members = elements.filter((e) => e.groupId === pressed.groupId && movable(e));
    if (members.length > 1 && members.some((e) => e.id === pressed.id)) return members;
  }
  return [pressed];
}

/** `heightPx` when set, else the measured DOM height (design px), else the estimate. */
export function elementHeightPx(el: Pick<DragElement, 'heightPx'>, measured: number | undefined): number {
  if (el.heightPx !== undefined && el.heightPx > 0) return el.heightPx;
  if (measured !== undefined && Number.isFinite(measured) && measured > 0) return measured;
  return ESTIMATED_ELEMENT_HEIGHT_PX;
}

interface PlainRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function unionRect(rects: readonly PlainRect[]): PlainRect {
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Clamp a shared move delta so the combined box keeps the 24 px frame rule. */
export function clampGroupDelta(
  rects: readonly PlainRect[],
  dx: number,
  dy: number,
  frameW: number,
  blockH: number | null,
): { dx: number; dy: number } {
  if (rects.length === 0) return { dx, dy };
  const u = unionRect(rects);
  const c = clampIntoFrame({ x: u.x + dx, y: u.y + dy, width: u.width, height: u.height }, frameW, blockH);
  return { dx: c.x - u.x + 0, dy: c.y - u.y + 0 };
}

export interface GroupTransform {
  elementId: string;
  patch: { x: number; y: number; anchorY: AnchorY };
}

/** Drop patches: the same delta for every member and one anchorY from the combined box centre. */
export function groupDropTransforms(
  elements: readonly DragElement[],
  measuredHeights: ReadonlyMap<string, number>,
  dx: number,
  dy: number,
  designHeightPx: number,
): GroupTransform[] {
  if (elements.length === 0) return [];
  const rects = elements.map((el) => ({
    x: el.x + dx,
    y: el.y + dy,
    width: el.width,
    height: elementHeightPx(el, measuredHeights.get(el.id)),
  }));
  const u = unionRect(rects);
  const anchorY = anchorAfterDrop(u.y + u.height / 2, designHeightPx);
  return elements.map((el, i) => ({
    elementId: el.id,
    patch: { x: rects[i]!.x, y: rects[i]!.y, anchorY },
  }));
}

/** Design-px heights of the rendered free elements inside `root`, keyed by element id. */
export function measureElementHeights(root: ParentNode | null | undefined, scale: number): Map<string, number> {
  const out = new Map<string, number>();
  if (!root || !(scale > 0)) return out;
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('[data-element-id]'))) {
    const id = node.getAttribute('data-element-id');
    if (!id || node.offsetHeight <= 0) continue;
    out.set(id, node.offsetHeight / scale);
  }
  return out;
}
