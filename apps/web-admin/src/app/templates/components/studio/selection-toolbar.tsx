'use client';

import React from 'react';
import { bumpZIndex, colorFieldOf, toColorInputValue } from '../../utils/element-presets';
import { canRemoveElement, type StudioAction } from '../../utils/studio-reducer';
import { toolbarPlacement, type FrameRect } from '../../utils/stage-geometry';
import type { CanvasElement, ThemeColors } from '../../utils/template-studio-model';

const TOOLBAR_H = 38;
const TOOLBAR_GAP = 10;

const FONT_OPTIONS: ReadonlyArray<{ id: NonNullable<CanvasElement['fontFamily']>; label: string }> = [
  { id: 'heading', label: 'Huruf judul' },
  { id: 'body', label: 'Huruf isi' },
  { id: 'PLAYFAIR_DISPLAY', label: 'Playfair' },
  { id: 'LORA', label: 'Lora' },
  { id: 'INTER', label: 'Inter' },
  { id: 'MONTSERRAT', label: 'Montserrat' },
];

const ALIGN_NEXT: Record<'left' | 'center' | 'right', 'left' | 'center' | 'right'> = {
  left: 'center',
  center: 'right',
  right: 'left',
};
const ALIGN_LABEL = { left: 'Rata kiri', center: 'Rata tengah', right: 'Rata kanan' } as const;
const ALIGN_PATH = {
  left: 'M4 6h16M4 12h10M4 18h14',
  center: 'M4 6h16M7 12h10M5 18h14',
  right: 'M4 6h16M10 12h10M6 18h14',
} as const;

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true } as const;

interface SelectionToolbarProps {
  blockId: string;
  element: CanvasElement;
  theme: ThemeColors;
  /** Selected element's rect in iframe viewport px; null = not visible. */
  rect: FrameRect | null;
  scale: number;
  offset: number;
  frame: { w: number; h: number };
  dispatch: (action: StudioAction) => void;
  /** Opens Aset in replace mode (photoFrame only). */
  onReplacePhoto?: () => void;
}

/** Floating quick actions above the selected element on the stage. */
export function SelectionToolbar({ blockId, element, theme, rect, scale, offset, frame, dispatch, onReplacePhoto }: SelectionToolbarProps) {
  const place = toolbarPlacement(rect, {
    scale,
    offsetX: offset,
    offsetY: offset,
    frameW: frame.w,
    frameH: frame.h,
    toolbarH: TOOLBAR_H,
    gap: TOOLBAR_GAP,
  });
  if (!place) return null;

  const update = (patch: Partial<CanvasElement>, mergeKey?: string) =>
    dispatch({ type: 'updateElement', blockId, elementId: element.id, patch, mergeKey });

  const isText = element.kind === 'text';
  const colorField = colorFieldOf(element.kind);
  const colorFallback = colorField === 'fillColor' ? theme.primaryColor : isText ? theme.textColor : theme.primaryColor;
  const colorValue = colorField ? toColorInputValue(element[colorField], colorFallback) : '#000000';
  const align = element.textAlign ?? 'center';
  const z = element.zIndex;
  const isWidget = element.kind === 'widget';
  const removable = canRemoveElement(element);

  return (
    <div
      className={`sx-seltb${place.below ? ' is-below' : ''}`}
      style={{ left: place.left, top: place.top, height: TOOLBAR_H }}
      role="toolbar"
      aria-label="Aksi elemen"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {isText && (
        <>
          <label className="sx-seltb__font" title="Ganti font">
            <select aria-label="Font" value={element.fontFamily ?? 'body'} onChange={(e) => update({ fontFamily: e.target.value as CanvasElement['fontFamily'] })}>
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <span className="sx-seltb__s" />
        </>
      )}
      {colorField && (
        <label className="sx-seltb__btn sx-seltb__color" title="Warna">
          <span className="sx-seltb__swatch" style={{ background: colorValue }} />
          <input
            type="color"
            aria-label="Warna"
            value={colorValue}
            onChange={(e) => {
              const v = e.target.value;
              update(colorField === 'fillColor' ? { fillColor: v } : { color: v }, `color-${element.id}`);
            }}
          />
        </label>
      )}
      {isText && (
        <button type="button" className="sx-seltb__btn" title={ALIGN_LABEL[align]} aria-label={`Rata: ${ALIGN_LABEL[align]}`} onClick={() => update({ textAlign: ALIGN_NEXT[align] })}>
          <svg {...ICON}>
            <path d={ALIGN_PATH[align]} />
          </svg>
        </button>
      )}
      {element.kind === 'photoFrame' && onReplacePhoto && (
        <>
          <button type="button" className="sx-seltb__btn" title="Ganti foto" aria-label="Ganti foto" onClick={onReplacePhoto}>
            <svg {...ICON}>
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="9" cy="10" r="1.6" />
              <path d="M21 16l-5-5-8 8" />
            </svg>
          </button>
          <span className="sx-seltb__s" />
        </>
      )}
      {(colorField || isText) && <span className="sx-seltb__s" />}
      <button type="button" className="sx-seltb__btn" title="Ke depan" aria-label="Ke depan" disabled={bumpZIndex(z, 1) === z} onClick={() => update({ zIndex: bumpZIndex(z, 1) })}>
        <svg {...ICON}>
          <rect x="8" y="8" width="12" height="12" rx="2" />
          <path d="M4 16V6a2 2 0 012-2h10" />
        </svg>
      </button>
      <button type="button" className="sx-seltb__btn" title="Ke belakang" aria-label="Ke belakang" disabled={bumpZIndex(z, -1) === z} onClick={() => update({ zIndex: bumpZIndex(z, -1) })}>
        <svg {...ICON}>
          <rect x="4" y="4" width="12" height="12" rx="2" />
          <path d="M20 8v10a2 2 0 01-2 2H8" />
        </svg>
      </button>
      <button
        type="button"
        className="sx-seltb__btn"
        title={isWidget ? 'Isi undangan tidak bisa diduplikat' : 'Duplikat'}
        aria-label="Duplikat"
        disabled={isWidget}
        onClick={() => dispatch({ type: 'duplicateElement' })}
      >
        <svg {...ICON}>
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <rect x="3" y="3" width="12" height="12" rx="2" />
        </svg>
      </button>
      <button
        type="button"
        className={`sx-seltb__btn${element.locked ? ' on' : ''}`}
        title={element.locked ? 'Buka kunci' : 'Kunci'}
        aria-label={element.locked ? 'Buka kunci' : 'Kunci'}
        aria-pressed={Boolean(element.locked)}
        onClick={() => update({ locked: !element.locked })}
      >
        <svg {...ICON}>
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d={element.locked ? 'M8 11V7a4 4 0 018 0v4' : 'M8 11V7a4 4 0 017.5-2'} />
        </svg>
      </button>
      <button
        type="button"
        className="sx-seltb__btn sx-seltb__del"
        title={removable ? 'Hapus' : 'Detail acara wajib ada dan tidak bisa dihapus'}
        aria-label="Hapus"
        disabled={!removable}
        onClick={() => dispatch({ type: 'removeElement' })}
      >
        <svg {...ICON}>
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  );
}
