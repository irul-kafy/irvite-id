'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  cycleSheetHeightPct,
  MOBILE_SHEET_MAX_PCT,
  MOBILE_SHEET_SNAP_PCT,
  resolveDraggedSheetHeight,
  sheetSnapFromHeightPct,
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
  const sheetRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [heightPct, setHeightPct] = useState<number>(() => MOBILE_SHEET_SNAP_PCT[snap]);
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const draggingRef = useRef(false);

  // Reset to requested snap when closed/reopened or when parent explicitly switches snap.
  useEffect(() => {
    if (draggingRef.current) return;
    if (!open) {
      setDragHeightPx(null);
      setHeightPct(MOBILE_SHEET_SNAP_PCT[snap]);
      return;
    }
    setHeightPct((current) =>
      sheetSnapFromHeightPct(current) === snap ? current : MOBILE_SHEET_SNAP_PCT[snap],
    );
  }, [open, snap]);

  // Keep focused inputs visible above the mobile virtual keyboard.
  useEffect(() => {
    if (!open) return;
    const body = bodyRef.current;
    if (!body) return;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
        if (heightPct < 38) {
          setHeightPct(MOBILE_SHEET_SNAP_PCT.half);
          onSnapChange('half');
        }
        window.setTimeout(() => {
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }, 120);
      }
    };
    body.addEventListener('focusin', onFocusIn);
    return () => body.removeEventListener('focusin', onFocusIn);
  }, [open, heightPct, onSnapChange]);

  if (!open) return null;

  const handleHeadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a')) return;

    const viewportH = window.innerHeight || 844;
    const startHeightPx =
      sheetRef.current?.getBoundingClientRect().height || (heightPct / 100) * viewportH;
    const startY = e.clientY;
    let lastY = startY;
    let lastTime = e.timeStamp;
    let velocityY = 0;
    let moved = false;

    const headEl = e.currentTarget;
    try {
      headEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture.
    }

    const onMove = (ev: PointerEvent) => {
      const deltaY = ev.clientY - startY;
      if (!moved && Math.abs(deltaY) < 4) return;
      moved = true;
      draggingRef.current = true;
      const dt = Math.max(1, ev.timeStamp - lastTime);
      velocityY = (ev.clientY - lastY) / dt;
      lastY = ev.clientY;
      lastTime = ev.timeStamp;

      const maxPx = (MOBILE_SHEET_MAX_PCT / 100) * viewportH;
      const livePx = Math.min(maxPx, Math.max(48, startHeightPx - deltaY));
      setDragHeightPx(livePx);
    };

    const finish = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      try {
        headEl.releasePointerCapture(ev.pointerId);
      } catch {
        // Pointer may already be released.
      }
      draggingRef.current = false;
      setDragHeightPx(null);
      if (!moved) return;

      const res = resolveDraggedSheetHeight(
        startHeightPx,
        ev.clientY - startY,
        viewportH,
        velocityY,
      );
      if (res.shouldClose) {
        onClose();
      } else {
        setHeightPct(res.heightPct);
        onSnapChange(sheetSnapFromHeightPct(res.heightPct));
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', finish, { once: true });
  };

  const toggleHeight = () => {
    const nextPct = cycleSheetHeightPct(heightPct);
    setHeightPct(nextPct);
    onSnapChange(sheetSnapFromHeightPct(nextPct));
  };

  const activeSnap = sheetSnapFromHeightPct(heightPct);
  const isFull = heightPct >= 72;

  return (
    <section
      ref={sheetRef}
      className={`sx-msheet sx-msheet--${activeSnap}${dragHeightPx !== null ? ' sx-msheet--dragging' : ''}`}
      style={{ height: dragHeightPx !== null ? `${Math.round(dragHeightPx)}px` : `${heightPct}dvh` }}
      role="dialog"
      aria-label={title}
    >
      <div className="sx-msheet__head" onPointerDown={handleHeadPointerDown}>
        <div className="sx-msheet__grip-wrap" aria-hidden="true">
          <span className="sx-msheet__grip" />
        </div>
        <div className="sx-msheet__bar">
          <h3>{title}</h3>
          <div className="sx-msheet__actions">
            <button
              type="button"
              className="sx-msheet__btn"
              onClick={toggleHeight}
              aria-label={isFull ? 'Kecilkan panel' : 'Perbesar panel'}
              title={SNAP_LABELS[activeSnap]}
            >
              <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                {isFull ? <path d="M6 9l6 6 6-6" /> : <path d="M6 15l6-6 6 6" />}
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
