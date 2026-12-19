/** Pure helpers for the gallery's fullscreen viewer (layar penuh). */

/**
 * A tap on a gallery photo opens the viewer only on a real photo, outside
 * studio editing (taps there select the element), and not after a mouse drag.
 */
export function shouldOpenLightbox({
  editing,
  dragged,
  isPlaceholder,
}: {
  editing: boolean;
  dragged: boolean;
  isPlaceholder: boolean;
}): boolean {
  return !editing && !dragged && !isPlaceholder;
}

export type LightboxKeyAction = { type: 'close' } | { type: 'go'; index: number } | null;

/** Escape closes; ArrowLeft / ArrowRight move one photo, clamped at the ends. */
export function lightboxKeyAction(key: string, index: number, count: number): LightboxKeyAction {
  const last = Math.max(0, count - 1);
  switch (key) {
    case 'Escape':
      return { type: 'close' };
    case 'ArrowLeft':
      return { type: 'go', index: Math.min(last, Math.max(0, index - 1)) };
    case 'ArrowRight':
      return { type: 'go', index: Math.min(last, Math.max(0, index + 1)) };
    default:
      return null;
  }
}
