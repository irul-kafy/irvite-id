/**
 * Pure layer-panel ordering & row projection utilities (Fase C2 Task 3).
 *
 * Two buckets, matching how `BlocksRenderer` paints a block:
 * - Free elements live in `.gt-block__free` and stack by `zIndex` (highest first); equal
 *   `zIndex` resolves by array order (a later DOM sibling paints on top).
 * - Flow and sticky elements live in `.gt-block__flow` (a separate stacking context that is
 *   always below the free layer) and follow their array order in `block.elements`.
 *
 * - `reorderFree` writes clamped `zIndex` values (1..30, the API DTO range) AND rewrites the
 *   free slots of `block.elements` bottom -> top in the new order, so blocks with more than
 *   30 free elements (ties at 30) still keep the exact order. Flow/sticky slots never move.
 * - `reorderFlow` only swaps array slots among flow/sticky elements (never changes `zIndex`).
 */

import type { CanvasElement, CanvasElementKind } from './template-studio-model';
import { BLOCK_LIMITS, WIDGET_LABELS, designHeightOfBlock, type StudioBlock } from './studio-blocks';
import { elementBoxRect } from './multi-geometry';
import { isOutOfBounds } from './snap-geometry';
import { Z_INDEX_MAX, Z_INDEX_MIN } from './element-presets';
import { isFixedLayerElement } from './nav-music-rules';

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
  musicToggle: 'Musik',
  navMenu: 'Menu',
};

/** Rows can only be dragged onto rows of the same bucket: free vs. flow/sticky. */
export function sameLayerBucket(a: LayerPositionMode, b: LayerPositionMode): boolean {
  return (a === 'free') === (b === 'free');
}

function modeOf(el: CanvasElement): LayerPositionMode {
  return el.positionMode ?? 'free';
}

/** Free elements stack by zIndex; flow and sticky elements follow array order in the flow column. */
function isFreeBucket(el: CanvasElement): boolean {
  return modeOf(el) === 'free';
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
 * Free elements sorted visually from top-most (`zIndex` descending) to bottom-most
 * (`zIndex` ascending). Ties break by descending array index because later siblings in
 * `.gt-block__free` paint above earlier ones at equal `zIndex`.
 */
function sortedStackable(elements: readonly CanvasElement[]): Array<{ el: CanvasElement; index: number }> {
  const items: Array<{ el: CanvasElement; index: number }> = [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i]!;
    if (isFreeBucket(el)) items.push({ el, index: i });
  }
  items.sort((a, b) => (b.el.zIndex ?? 1) - (a.el.zIndex ?? 1) || b.index - a.index);
  return items;
}

/**
 * Projects `block.elements` into ordered rows for the Layers panel:
 * 1. `free` elements from highest `zIndex` down (ties: later array index first);
 * 2. `flow` and `sticky` elements in their `block.elements` array order.
 * Hidden elements remain in the list so authors can unhide or select them.
 */
export function layerRows(
  block: StudioBlock,
  heights?: ReadonlyMap<string, number>,
): LayerRow[] {
  const blockH = block.height.mode === 'auto' ? null : designHeightOfBlock(block);
  const stackable = sortedStackable(block.elements);
  const flows = block.elements.filter((el) => !isFreeBucket(el));

  const toRow = (el: CanvasElement): LayerRow => {
    const mode = modeOf(el);
    const outOfBounds =
      // Scenery with depth reaches past the screen on purpose.
      mode === 'free' && !isFixedLayerElement(el) && !(block.scene && el.scene?.passAt !== undefined)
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
 * Moves `draggedId` to `targetId`'s stacking rank among `free` elements.
 * Order is encoded twice so it survives the API's 1..30 `zIndex` clamp:
 * - `zIndex` = rank from the bottom (1, 2, 3 …), clamped to `Z_INDEX_MIN .. Z_INDEX_MAX`;
 * - the free slots of `block.elements` are refilled bottom -> top in the new order, so
 *   elements that share the clamped `zIndex` paint in the panel order (DOM order wins ties).
 * Flow and sticky elements keep their exact slots and references.
 * Returns `block.elements` itself when nothing changes.
 */
export function reorderFree(
  block: StudioBlock,
  draggedId: string,
  targetId: string,
): CanvasElement[] {
  if (draggedId === targetId) return block.elements;
  const dragged = block.elements.find((e) => e.id === draggedId);
  const target = block.elements.find((e) => e.id === targetId);
  if (!dragged || !target || !isFreeBucket(dragged) || !isFreeBucket(target)) {
    return block.elements;
  }

  const ordered = sortedStackable(block.elements).map((item) => item.el);
  const fromIdx = ordered.findIndex((e) => e.id === draggedId);
  const toIdx = ordered.findIndex((e) => e.id === targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return block.elements;

  const [moved] = ordered.splice(fromIdx, 1);
  ordered.splice(toIdx, 0, moved!);

  // Bottom -> top, each with its normalised zIndex.
  const count = ordered.length;
  const bottomUp: CanvasElement[] = [];
  for (let rank = count - 1; rank >= 0; rank--) {
    const el = ordered[rank]!;
    const z = Math.min(Z_INDEX_MAX, Math.max(Z_INDEX_MIN, count - rank));
    bottomUp.push(el.zIndex === z ? el : { ...el, zIndex: z });
  }

  let cursor = 0;
  let changed = false;
  const next = block.elements.map((el) => {
    if (!isFreeBucket(el)) return el;
    const replacement = bottomUp[cursor++]!;
    if (replacement !== el) changed = true;
    return replacement;
  });
  return changed ? next : block.elements;
}

/**
 * Moves `draggedId` to `targetId`'s position among `flow` and `sticky` elements in
 * `block.elements` (both are painted in the flow column in array order).
 * `free` elements remain at their exact array indices, and no `zIndex` is modified.
 */
export function reorderFlow(
  block: StudioBlock,
  draggedId: string,
  targetId: string,
): CanvasElement[] {
  if (draggedId === targetId) return block.elements;
  const dragged = block.elements.find((e) => e.id === draggedId);
  const target = block.elements.find((e) => e.id === targetId);
  if (!dragged || !target || isFreeBucket(dragged) || isFreeBucket(target)) {
    return block.elements;
  }

  const flows = block.elements.filter((e) => !isFreeBucket(e));
  const fromIdx = flows.findIndex((e) => e.id === draggedId);
  const toIdx = flows.findIndex((e) => e.id === targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return block.elements;

  const [moved] = flows.splice(fromIdx, 1);
  flows.splice(toIdx, 0, moved!);

  let flowCursor = 0;
  let changed = false;
  const next = block.elements.map((el) => {
    if (isFreeBucket(el)) return el;
    const replacement = flows[flowCursor++]!;
    if (replacement !== el) changed = true;
    return replacement;
  });
  return changed ? next : block.elements;
}

/**
 * Block shown in the Lapisan panel: the selected block; with nothing selected only the cover
 * (when the cover has focus). On the page it returns null so the panel asks the user to pick a
 * block instead of guessing one (review M3).
 */
export function layersPanelBlock(
  blocks: readonly StudioBlock[],
  selectedBlock: StudioBlock | null | undefined,
  focus: 'cover' | 'page' | null,
): StudioBlock | null {
  if (selectedBlock) return selectedBlock;
  if (focus === 'cover') return blocks.find((b) => b.kind === 'cover') ?? null;
  return null;
}
