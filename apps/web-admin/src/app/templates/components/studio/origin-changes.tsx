'use client';

import React from 'react';
import type { OriginChanges } from '../../utils/origin-diff';

/** What differs from the design this one started from, in one sentence. */
export function changesText({ blocks, added, removed, style, music, any }: OriginChanges): string {
  if (!any) return 'Sama dengan desain asal.';
  const count = blocks.size + added.size + removed.length;
  const parts = [count > 0 ? `${count} bagian` : '', style ? 'gaya' : '', music ? 'lagu' : ''].filter(Boolean);
  if (parts.length === 0) return 'Urutan atau tata letak berbeda dari desain asal.';
  const last = parts.length - 1;
  const list = last === 0 ? parts[0] : `${parts.slice(0, last).join(', ')}${last > 1 ? ',' : ''} dan ${parts[last]}`;
  return `${list[0].toUpperCase()}${list.slice(1)} berbeda dari desain asal.`;
}

interface OriginNoteProps {
  text: string;
  label: string;
  disabled: boolean;
  onReset: () => void;
}

/** One part that differs from the origin, with the button that puts it back. */
export function OriginNote({ text, label, disabled, onReset }: OriginNoteProps) {
  return (
    <div className="sx-origin">
      <span>{text}</span>
      <button type="button" className="sx-btn sx-btn--ghost" disabled={disabled} onClick={onReset}>
        {label}
      </button>
    </div>
  );
}

/** The whole design against its origin. */
export function OriginSummary({ changes, disabled, onReset }: { changes: OriginChanges; disabled: boolean; onReset: () => void }) {
  const text = changesText(changes);
  if (!changes.any) return <div className="sx-origin">{text}</div>;
  return <OriginNote text={text} label="Kembalikan semua" disabled={disabled} onReset={onReset} />;
}
