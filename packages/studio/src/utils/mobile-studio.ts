import { blockListOrder, type StudioBlock } from './studio-blocks';

export type MobileSheetKind = null | 'rail' | 'inspector' | 'layers' | 'more';
export type MobileSheetSnap = 'peek' | 'half' | 'full';

export const MOBILE_SHEET_HEIGHTS: Record<MobileSheetSnap, string> = {
  peek: '34dvh',
  half: '56dvh',
  full: '86dvh',
};

const SNAP_ORDER: readonly MobileSheetSnap[] = ['peek', 'half', 'full'];
const DRAG_STEP_PX = 56;

export function nextSheetSnap(current: MobileSheetSnap, direction: 'up' | 'down'): MobileSheetSnap | null {
  const index = SNAP_ORDER.indexOf(current);
  if (direction === 'up') return SNAP_ORDER[Math.min(SNAP_ORDER.length - 1, index + 1)] ?? 'full';
  if (index <= 0) return null;
  return SNAP_ORDER[index - 1] ?? null;
}

export function snapFromDragDelta(
  current: MobileSheetSnap,
  deltaY: number,
  viewportH: number,
): MobileSheetSnap | null {
  if (deltaY >= Math.max(200, viewportH * 0.28)) return null;
  if (deltaY <= -DRAG_STEP_PX) return nextSheetSnap(current, 'up');
  if (deltaY >= DRAG_STEP_PX) return nextSheetSnap(current, 'down');
  return current;
}

export type MobileBackAction = 'closePreview' | 'closeSheet' | 'exitMultiSelect' | 'leaveStudio';

export function resolveMobileBackAction(state: {
  previewFullscreen: boolean;
  sheet: MobileSheetKind;
  multiSelectMode: boolean;
}): MobileBackAction {
  if (state.previewFullscreen) return 'closePreview';
  if (state.sheet !== null) return 'closeSheet';
  if (state.multiSelectMode) return 'exitMultiSelect';
  return 'leaveStudio';
}

export function shouldFlushOnVisibilityChange(state: {
  visibilityState: string;
  dirty: boolean;
  saving: boolean;
  conflict: boolean;
}): boolean {
  return state.visibilityState === 'hidden' && state.dirty && !state.saving && !state.conflict;
}

/** Target index in `blocks` when stepping a block one slot up (-1) or down (+1) in its group. */
export function blockStepTarget(
  blocks: readonly StudioBlock[],
  blockId: string,
  delta: -1 | 1,
): number | null {
  const ordered = blockListOrder(blocks);
  const current = ordered.find((b) => b.id === blockId);
  if (!current || current.kind === 'cover') return null;

  const isPopup = current.kind === 'popup';
  const group = ordered.filter((b) => (b.kind === 'popup') === isPopup && b.kind !== 'cover');
  const pos = group.findIndex((b) => b.id === blockId);
  const next = group[pos + delta];
  if (!next) return null;
  return blocks.indexOf(next);
}
