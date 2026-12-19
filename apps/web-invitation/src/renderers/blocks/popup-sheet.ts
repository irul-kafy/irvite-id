/** DOM-free logic of the popup sheet (Fase D2), kept apart so it can be unit tested. */

export interface SheetKeyEvent {
  key: string;
  preventDefault(): void;
}

export interface SheetClickEvent {
  target: unknown;
  currentTarget: unknown;
}

/** Esc, a click on the dark backdrop (not inside the card) and the close button all close the sheet. */
export function sheetHandlers(onClose: () => void) {
  return {
    onKeyDown(e: SheetKeyEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    },
    onBackdropClick(e: SheetClickEvent) {
      if (e.target === e.currentTarget) onClose();
    },
    onCloseClick() {
      onClose();
    },
  };
}

/**
 * Where Tab should move focus so it stays inside the card, or null to let the browser move it.
 * Wraps at both ends and pulls focus back in when it has left the card.
 */
export function trapTabTarget<T>(focusables: readonly T[], active: T | null, shiftKey: boolean): T | null {
  if (focusables.length === 0) return null;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const idx = active === null ? -1 : focusables.indexOf(active);
  if (idx < 0) return shiftKey ? last : first;
  if (shiftKey && idx === 0) return last;
  if (!shiftKey && idx === focusables.length - 1) return first;
  return null;
}

/** Locks page scroll; the returned function restores the previous value. */
export function lockBodyScroll(body: { style: { overflow: string } }): () => void {
  const previous = body.style.overflow;
  body.style.overflow = 'hidden';
  return () => {
    body.style.overflow = previous;
  };
}

export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The element to give focus back to: the trigger itself, or the first focusable inside it (native buttons). */
export function focusReturnTarget(el: HTMLElement | null): HTMLElement | null {
  if (!el || !el.isConnected) return null;
  if (el.matches(FOCUSABLE_SELECTOR)) return el;
  return el.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
}
