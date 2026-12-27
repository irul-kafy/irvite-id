'use client';

import React, { useEffect, useRef } from 'react';
import {
  MOBILE_SHEET_HEIGHTS,
  nextSheetSnap,
  snapFromDragDelta,
  type MobileSheetSnap,
} from '../../utils/mobile-studio';

interface MobileBottomSheetProps {
  open: boolean;
  title: string;
  snap: MobileSheetSnap;
  onSnapChange: (snap: MobileSheetSnap) => void;
  onClose: () => void;
  children: React.ReactNode;
}

const SNAP_LABELS: Record<MobileSheetSnap, string> = {
  peek: 'Ringkas',
  half: 'Sedang',
  full: 'Penuh',
};

/** Slide-up bottom sheet used only on viewports < 900px (Tahap 4c). */
export function MobileBottomSheet({
  open,
  title,
  snap,
  onSnapChange,
  onClose,
  children,
}: MobileBottomSheetProps) {
  const bodyRef = useRef<HTMLDivElement>(null);

  // Keep focused inputs visible above the mobile virtual keyboard.
  useEffect(() => {
    if (!open) return;
    const body = bodyRef.current;
    if (!body) return;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
        if (snap === 'peek') onSnapChange('half');
        window.setTimeout(() => {
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }, 120);
      }
    };
    body.addEventListener('focusin', onFocusIn);
    return () => body.removeEventListener('focusin', onFocusIn);
  }, [open, snap, onSnapChange]);

  if (!open) return null;

  const handleGripPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const startY = e.clientY;
    const viewportH = window.innerHeight || 844;
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const next = snapFromDragDelta(snap, ev.clientY - startY, viewportH);
      if (next === null) onClose();
      else onSnapChange(next);
    };
    window.addEventListener('pointerup', onUp, { once: true });
    window.addEventListener('pointercancel', onUp, { once: true });
  };

  const toggleHeight = () => {
    const next = snap === 'full' ? nextSheetSnap(snap, 'down') : nextSheetSnap(snap, 'up');
    if (next) onSnapChange(next);
  };

  return (
    <section
      className={`sx-msheet sx-msheet--${snap}`}
      style={{ height: MOBILE_SHEET_HEIGHTS[snap] }}
      role="dialog"
      aria-label={title}
    >
      <div className="sx-msheet__head">
        <div
          className="sx-msheet__grip-wrap"
          onPointerDown={handleGripPointerDown}
          aria-hidden="true"
        >
          <span className="sx-msheet__grip" />
        </div>
        <div className="sx-msheet__bar">
          <h3>{title}</h3>
          <div className="sx-msheet__actions">
            <button
              type="button"
              className="sx-msheet__btn"
              onClick={toggleHeight}
              aria-label={snap === 'full' ? 'Kecilkan panel' : 'Perbesar panel'}
              title={SNAP_LABELS[snap]}
            >
              <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                {snap === 'full' ? <path d="M6 9l6 6 6-6" /> : <path d="M6 15l6-6 6 6" />}
              </svg>
            </button>
            <button
              type="button"
              className="sx-msheet__btn"
              onClick={onClose}
              aria-label="Tutup panel"
            >
              <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <div className="sx-msheet__body" ref={bodyRef}>
        {children}
      </div>
    </section>
  );
}
