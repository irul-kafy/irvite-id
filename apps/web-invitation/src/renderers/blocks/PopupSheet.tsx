'use client';

import React, { useEffect, useRef } from 'react';
import type { NormalizedBlock } from '../../utils/config-normalizer';
import { inertSiblings, lockBodyScroll } from './body-scroll-lock';
import { FOCUSABLE_SELECTOR, focusReturnTarget, sheetHandlers, trapTabTarget } from './popup-sheet';

export interface PopupSheetProps {
  block: NormalizedBlock;
  open: boolean;
  onClose(): void;
  renderBlock(block: NormalizedBlock): React.ReactNode;
  /** Element that opened the popup; focus returns there on close (else to whatever had focus before). */
  returnFocus?: HTMLElement | null;
}

/**
 * Fixed modal sheet for a popup block (Fase D2): dark backdrop, centred card with the block inside,
 * always a close button. Esc and a backdrop click close it, Tab stays inside, page scroll is locked
 * and the page behind (cover, main content) is `inert` while open. One sheet instance is reused when another popup replaces the current one, so focus
 * and the scroll lock carry over and focus returns to the original trigger.
 */
export function PopupSheet({ block, open, onClose, renderBlock, returnFocus = null }: PopupSheetProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const returnFocusRef = useRef(returnFocus);
  useEffect(() => {
    onCloseRef.current = onClose;
    returnFocusRef.current = returnFocus;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const unlock = lockBodyScroll(document.body);
    const releaseInert = rootRef.current ? inertSiblings(rootRef.current) : () => undefined;
    const keys = sheetHandlers(() => onCloseRef.current());
    const onKeyDown = (e: KeyboardEvent) => {
      // The photo viewer opened from inside the popup sits on top and handles its own keys.
      if (document.querySelector('.gt-lightbox')) return;
      if (e.key === 'Tab') {
        const card = cardRef.current;
        if (!card) return;
        const focusables = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (n) => !n.closest('[hidden]'),
        );
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const next = trapTabTarget(focusables, active, e.shiftKey);
        if (next) {
          e.preventDefault();
          next.focus();
        }
        return;
      }
      keys.onKeyDown(e);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      unlock();
      // Before focusing: an inert trigger cannot take focus.
      releaseInert();
      const target = focusReturnTarget(returnFocusRef.current) ?? focusReturnTarget(previous);
      target?.focus({ preventScroll: true });
    };
  }, [open]);

  // Focus the close button on open and again when another popup replaces this one (its trigger is gone).
  useEffect(() => {
    if (open) closeRef.current?.focus({ preventScroll: true });
  }, [open, block.id]);

  if (!open) return null;
  const handlers = sheetHandlers(onClose);
  return (
    <div ref={rootRef} className="gt-popup" onClick={handlers.onBackdropClick}>
      <div ref={cardRef} className="gt-popup__card" role="dialog" aria-modal="true" aria-label={block.label || 'Popup'}>
        <button ref={closeRef} type="button" className="gt-popup__close" aria-label="Tutup" onClick={handlers.onCloseClick}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div className="gt-popup__body">{renderBlock(block)}</div>
      </div>
    </div>
  );
}
