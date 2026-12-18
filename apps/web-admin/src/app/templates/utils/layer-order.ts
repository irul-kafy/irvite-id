/**
 * Pure layer-panel ordering & row projection utilities (Fase C2 Task 3).
 * - Free & sticky elements stack by `zIndex` (highest first).
 * - Flow elements follow their array order in `block.elements` after free/sticky rows.
 * - `reorderFree` only modifies `zIndex` on free/sticky elements (never changes array order).
 * - `reorderFlow` only swaps array slots among flow elements (never changes `zIndex`).
 */

import type { CanvasElement, CanvasElementKind } from './template-studio-model';
import { BLOCK_LIMITS, WIDGET_LABELS, designHeightOfBlock, type StudioBlock } from './studio-blocks';
import { elementBoxRect } from './multi-geometry';
import { isOutOfBounds } from './snap-geometry';
import { Z_INDEX_MAX, Z_INDEX_MIN } from './element-presets';

export type LayerPositionMode = 'free' | 'flow' | 'sticky';

export interface LayerRow {
  id: string;
  label: string;
  kind: CanvasElementKind;
  mode: LayerPositionMode;
  hidden: boolean;
  locked: boolean;
  groupId?: string;
  outOfBounds: boolean;
}

const GENERIC_TEXT_PRESET_LABELS = new Set(['Teks', 'Judul', 'Tombol']);

const KIND_FALLBACK_LABELS: Record<CanvasElementKind, string> = {
  text: 'Teks',
  photoFrame: 'Foto',
  shape: 'Bentuk',
  button: 'Tombol',
  divider: 'Garis',
  ornament: 'Hiasan',
  widget: 'Isi Undangan',
  gradientOverlay: 'Gradasi',
  video: 'Video',
};

function modeOf(el: CanvasElement): LayerPositionMode {
  return el.positionMode ?? 'free';
}

function isStackable(el: CanvasElement): boolean {
  return modeOf(el) !== 'flow';
}

function resolveRowLabel(el: CanvasElement): string {
  const rawLabel = el.label?.trim() ?? '';
  const rawText = (el.text ?? '').replace(/\s+/g, ' ').trim();
  if (!rawLabel) {
    if (rawText) return rawText.slice(0, 48);
    if (el.kind === 'widget' && el.widgetKey) return WIDGET_LABELS[el.widgetKey];
    return KIND_FALLBACK_LABELS[el.kind] ?? el.kind;
  }
  if (
    (el.kind === 'text' || el.kind === 'button') &&
    GENERIC_TEXT_PRESET_LABELS.has(rawLabel) &&
    rawText &&
    rawText !== rawLabel
  ) {
    return rawText.slice(0, 48);
  }
  return rawLabel;
}

/**
 * Stackable (`free` | `sticky`) elements sorted visually from top-most (`zIndex` descending)
 * to bottom-most (`zIndex` ascending). Ties break by descending array index because later
 * siblings in `.gt-block__free` paint above earlier ones at equal `zIndex`.
 */
function sortedStackable(elements: readonly CanvasElement[]): Array<{ el: CanvasElement; index: number }> {
  const items: Array<{ el: CanvasElement; index: number }> = [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i]!;
    if (isStackable(el)) items.push({ el, index: i });
  }
  items.sort((a, b) => (b.el.zIndex ?? 1) - (a.el.zIndex ?? 1) || b.index - a.index);
  return items;
}

/**
 * Projects `block.elements` into ordered rows for the Layers panel:
 * 1. `free` / `sticky` elements from highest `zIndex` down;
 * 2. `flow` elements in their `block.elements` array order.
 * Hidden elements remain in the list so authors can unhide or select them.
 */
export function layerRows(
  block: StudioBlock,
  heights?: ReadonlyMap<string, number>,
): LayerRow[] {
  const blockH = block.height.mode === 'auto' ? null : designHeightOfBlock(block);
  const stackable = sortedStackable(block.elements);
  const flows = block.elements.filter((el) => modeOf(el) === 'flow');

  const toRow = (el: CanvasElement): LayerRow => {
    const mode = modeOf(el);
    const outOfBounds =
      mode === 'free'
        ? isOutOfBounds(elementBoxRect(el, heights), BLOCK_LIMITS.refWidth, blockH)
        : false;
    const row: LayerRow = {
      id: el.id,
      label: resolveRowLabel(el),
      kind: el.kind,
      mode,
      hidden: Boolean(el.hidden),
      locked: Boolean(el.locked),
      outOfBounds,
    };
    if (el.groupId) row.groupId = el.groupId;
    return row;
  };

  return [...stackable.map((item) => toRow(item.el)), ...flows.map(toRow)];
}

/**
 * Moves `draggedId` to `targetId`'s stacking rank among `free` / `sticky` elements
 * and normalizes all stackable `zIndex` values sequentially without duplicates
 * (`1 .. count`, clamped to API DTO `Z_INDEX_MIN .. Z_INDEX_MAX`).
 * Preserves the exact array order of `block.elements` (flow elements untouched).
 */
export function reorderFree(
  block: StudioBlock,
  draggedId: string,
  targetId: string,
): CanvasElement[] {
  if (draggedId === targetId) return block.elements;
  const dragged = block.elements.find((e) => e.id === draggedId);
  const target = block.elements.find((e) => e.id === targetId);
  if (!dragged || !target || !isStackable(dragged) || !isStackable(target)) {
    return block.elements;
  }

  const ordered = sortedStackable(block.elements).map((item) => item.el);
  const fromIdx = ordered.findIndex((e) => e.id === draggedId);
  const toIdx = ordered.findIndex((e) => e.id === targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return block.elements;

  const [moved] = ordered.splice(fromIdx, 1);
  ordered.splice(toIdx, 0, moved!);

  const count = ordered.length;
  const nextZById = new Map<string, number>();
  for (let rank = 0; rank < count; rank++) {
    // rank 0 is top-most (highest zIndex = count), rank (count - 1) is bottom-most (zIndex = 1).
    const rawZ = count - rank;
    const clampedZ = Math.min(Z_INDEX_MAX, Math.max(Z_INDEX_MIN, rawZ));
    nextZById.set(ordered[rank]!.id, clampedZ);
  }

  let changed = false;
  const next = block.elements.map((el) => {
    const nextZ = nextZById.get(el.id);
    if (nextZ === undefined || nextZ === el.zIndex) return el;
    changed = true;
    return { ...el, zIndex: nextZ };
  });
  return changed ? next : block.elements;
}

/**
 * Moves `draggedId` to `targetId`'s position among `flow` elements in `block.elements`.
 * `free` / `sticky` elements remain at their exact array indices, and no `zIndex` is modified.
 */
export function reorderFlow(
  block: StudioBlock,
  draggedId: string,
  targetId: string,
): CanvasElement[] {
  if (draggedId === targetId) return block.elements;
  const dragged = block.elements.find((e) => e.id === draggedId);
  const target = block.elements.find((e) => e.id === targetId);
  if (!dragged || !target || modeOf(dragged) !== 'flow' || modeOf(target) !== 'flow') {
    return block.elements;
  }

  const flows = block.elements.filter((e) => modeOf(e) === 'flow');
  const fromIdx = flows.findIndex((e) => e.id === draggedId);
  const toIdx = flows.findIndex((e) => e.id === targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return block.elements;

  const [moved] = flows.splice(fromIdx, 1);
  flows.splice(toIdx, 0, moved!);

  let flowCursor = 0;
  let changed = false;
  const next = block.elements.map((el) => {
    if (modeOf(el) !== 'flow') return el;
    const replacement = flows[flowCursor++]!;
    if (replacement !== el) changed = true;
    return replacement;
  });
  return changed ? next : block.elements;
}
