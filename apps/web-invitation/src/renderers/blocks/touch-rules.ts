/** Pure touch gesture rules for the Studio canvas (Tahap 4c). */

export const TOUCH_TAP_TOLERANCE_PX = 8;
export const MOUSE_TAP_TOLERANCE_PX = 2;
export const SMALL_HANDLE_THRESHOLD_PX = 72;

export function shouldDragOnPointerDown({
  pointerType,
  mode,
  isSelected,
  canEdit,
}: {
  pointerType: string;
  mode: string;
  isSelected: boolean;
  canEdit: boolean;
}): boolean {
  if (!canEdit) return false;
  if (pointerType === 'touch' && mode === 'move') return isSelected;
  return true;
}

export function elementTouchAction({
  canEdit,
  isSelected,
}: {
  canEdit: boolean;
  isSelected: boolean;
}): 'none' | 'pan-y' {
  return canEdit && isSelected ? 'none' : 'pan-y';
}

export function isSmallElementForHandles(widthPx: number, heightPx: number): boolean {
  return widthPx < SMALL_HANDLE_THRESHOLD_PX || heightPx < SMALL_HANDLE_THRESHOLD_PX;
}

export function isTapMovement(dx: number, dy: number, pointerType: string): boolean {
  const limit = pointerType === 'touch' ? TOUCH_TAP_TOLERANCE_PX : MOUSE_TAP_TOLERANCE_PX;
  return Math.hypot(dx, dy) < limit;
}
