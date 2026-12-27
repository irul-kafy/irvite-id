import type { StudioAction } from './studio-reducer';

export interface ShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  targetIsInput: boolean;
  /**
   * Focus is inside the Lapisan (layers) panel. Its rows have their own buttons (hide, lock,
   * delete, ↑/↓) and focusing one does not change the canvas selection, so keys that act on the
   * selection (Delete, arrows, duplicate, group, copy/paste) are ignored there to avoid editing a
   * different element than the focused row. Undo/redo and Escape stay available.
   */
  targetInLayers?: boolean;
}

export function shortcutToAction(e: ShortcutEvent): StudioAction | null {
  if (e.targetIsInput) return null;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

  if (e.targetInLayers) {
    if (mod && key === 'z') return e.shiftKey ? { type: 'redo' } : { type: 'undo' };
    if (mod && key === 'y' && e.ctrlKey) return { type: 'redo' };
    if (!mod && key === 'Escape') return { type: 'clearSelection' };
    return null;
  }

  if (mod) {
    if (key === 'd') return { type: 'duplicateElement' };
    if (key === 'g') return e.shiftKey ? { type: 'ungroupSelection' } : { type: 'groupSelection' };
    if (key === 'z') return e.shiftKey ? { type: 'redo' } : { type: 'undo' };
    if (key === 'y' && e.ctrlKey) return { type: 'redo' };
    return null;
  }

  const step = e.shiftKey ? 10 : 1;
  switch (key) {
    case 'Delete':
    case 'Backspace':
      return { type: 'removeElement' };
    case 'ArrowLeft':
      return { type: 'nudge', dx: -step, dy: 0 };
    case 'ArrowRight':
      return { type: 'nudge', dx: step, dy: 0 };
    case 'ArrowUp':
      return { type: 'nudge', dx: 0, dy: -step };
    case 'ArrowDown':
      return { type: 'nudge', dx: 0, dy: step };
    case 'Escape':
      return { type: 'clearSelection' };
    default:
      return null;
  }
}

export function shortcutToClipboardIntent(e: ShortcutEvent): 'copy' | 'paste' | null {
  if (e.targetIsInput || e.targetInLayers || e.shiftKey) return null;
  if (!e.ctrlKey && !e.metaKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === 'c') return 'copy';
  if (key === 'v') return 'paste';
  return null;
}
