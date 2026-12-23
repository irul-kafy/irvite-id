import React from 'react';
import type { NormalizedCanvasElement } from '../../utils/config-normalizer';
import { musicToggleColors, type NavTheme } from './nav-model';

/** Play and pause glyphs, shared with the built-in button. */
export function MusicGlyph({ playing, className }: { playing: boolean; className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.3" />
      {playing ? (
        <>
          <rect x="8" y="7" width="3" height="10" rx="1.5" fill="currentColor" />
          <rect x="13" y="7" width="3" height="10" rx="1.5" fill="currentColor" />
        </>
      ) : (
        <path d="M10 8.5l6 3.5-6 3.5V8.5z" fill="currentColor" />
      )}
    </svg>
  );
}

export interface MusicToggleProps {
  el: NormalizedCanvasElement;
  theme: NavTheme;
  playing: boolean;
  /** Studio: no song yet. */
  dim: boolean;
  /** Absent in the studio outside Coba: a click only selects. */
  onToggle?: () => void;
}

/** Square play/pause button filling its box (Fase D3). */
export function MusicToggle({ el, theme, playing, dim, onToggle }: MusicToggleProps) {
  const shape = el.musicShape ?? 'circle';
  const { icon, background } = musicToggleColors(el, theme);
  const label = playing ? 'Jeda musik' : 'Putar musik';
  return (
    <button
      type="button"
      className={`gt-music-toggle gt-music-toggle--${shape}${dim ? ' gt-music-toggle--dim' : ''}`}
      style={{ color: icon, ...(shape === 'none' ? {} : { backgroundColor: background }) }}
      aria-label={label}
      title={label}
      onClick={onToggle}
    >
      <MusicGlyph playing={playing} className="gt-music-toggle__icon" />
    </button>
  );
}
