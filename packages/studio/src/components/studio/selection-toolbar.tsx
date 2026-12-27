'use client';

import React, { useState } from 'react';
import { bumpZIndex, colorFieldOfElement, toColorInputValue } from '../../utils/element-presets';
import { alignElements, distributeElements, type AlignKind, type DistributeAxis } from '../../utils/multi-geometry';
import { BLOCK_LIMITS } from '../../utils/studio-blocks';
import { isFixedLayerElement } from '../../utils/nav-music';
import { canRemoveElement, type StudioAction } from '../../utils/studio-reducer';
import { toolbarPlacement, type FrameRect } from '../../utils/stage-geometry';
import type { CanvasElement, ThemeColors } from '../../utils/template-studio-model';

const TOOLBAR_H = 38;
const TOOLBAR_GAP = 10;
/** Top of the rotate knob above its element (`.gt-blk-handle--rotate` in web-invitation). */
const ROTATE_KNOB_REACH = 27;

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

const POSITION_ALIGN_ITEMS: ReadonlyArray<{ kind: AlignKind; label: string; short: string }> = [
  { kind: 'left', label: 'Rata kiri', short: 'Kiri' },
  { kind: 'centerX', label: 'Tengah horizontal', short: 'Tengah H' },
  { kind: 'right', label: 'Rata kanan', short: 'Kanan' },
  { kind: 'top', label: 'Rata atas', short: 'Atas' },
  { kind: 'centerY', label: 'Tengah vertikal', short: 'Tengah V' },
  { kind: 'bottom', label: 'Rata bawah', short: 'Bawah' },
];

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true } as const;

interface SelectionToolbarProps {
  blockId: string;
  element: CanvasElement;
  /** All selected elements (single or multi-select). */
  elements?: CanvasElement[];
  /** Design height of block (px) for fixed/screen blocks, or null for auto blocks. */
  blockHeight?: number | null;
  layoutLocked?: boolean;
  /**
   * Rendered heights (design px) measured by the preview. Text has no heightPx; without a
   * measurement align/distribute fall back to a one-line estimate (fontSize × 1.4).
   */
  measuredHeights?: ReadonlyMap<string, number>;
  theme: ThemeColors;
  /** Selected element's (or combined selection's) rect in iframe viewport px; null = not visible. */
  rect: FrameRect | null;
  scale: number;
  offset: number;
  frame: { w: number; h: number };
  dispatch: (action: StudioAction) => void;
  /** Opens Aset in replace mode (photoFrame only). */
  onReplacePhoto?: () => void;
  /** Revision 2 blocks: the Detail Acara widget may be deleted (Fase E3). */
  eventDetailsOptional?: boolean;
}

/** Floating quick actions above the selected element(s) on the stage. */
export function SelectionToolbar({
  blockId,
  element,
  elements,
  blockHeight = null,
  layoutLocked = false,
  measuredHeights,
  theme,
  rect,
  scale,
  offset,
  frame,
  dispatch,
  onReplacePhoto,
  eventDetailsOptional = false,
}: SelectionToolbarProps) {
  const selectionKey = (elements && elements.length > 0 ? elements : [element]).map((e) => e.id).join('|');
  // The align popover belongs to the selection it was opened for: a new selection closes it.
  const [alignOpenFor, setAlignOpenFor] = useState<string | null>(null);
  const alignOpen = alignOpenFor === selectionKey;
  const setAlignOpen = (open: boolean | ((cur: boolean) => boolean)) => {
    const next = typeof open === 'function' ? open(alignOpen) : open;
    setAlignOpenFor(next ? selectionKey : null);
  };

  const place = toolbarPlacement(rect, {
    scale,
    offsetX: offset,
    offsetY: offset,
    frameW: frame.w,
    frameH: frame.h,
    toolbarH: TOOLBAR_H,
    gap: TOOLBAR_GAP,
    reachAbove: ROTATE_KNOB_REACH,
  });
  if (!place) return null;

  const list = elements && elements.length > 0 ? elements : [element];
  const isMulti = list.length > 1;
  const isFixedSingle = !isMulti && isFixedLayerElement(element);
  const isNavSingle = !isMulti && element.kind === 'navMenu';
  const freeUnlocked = list.filter((e) => (e.positionMode ?? 'free') === 'free' && !isFixedLayerElement(e) && !e.locked && !e.hidden);
  const canPositionAlign = !layoutLocked && freeUnlocked.length > 0;
  const canDistribute = !layoutLocked && freeUnlocked.length >= 3;

  const freeSelected = list.filter((e) => (e.positionMode ?? 'free') === 'free' && !isFixedLayerElement(e));
  const uniqueGroupIds = new Set(list.map((e) => e.groupId).filter((g): g is string => Boolean(g)));
  const allInSameGroup =
    uniqueGroupIds.size === 1 && list.every((e) => Boolean(e.groupId));
  const canGroup = freeSelected.length >= 2 && !allInSameGroup;
  const canUngroup = uniqueGroupIds.size > 0;

  const update = (patch: Partial<CanvasElement>, mergeKey?: string) =>
    dispatch({ type: 'updateElement', blockId, elementId: element.id, patch, mergeKey });

  const handleAlign = (kind: AlignKind) => {
    const patches = alignElements(list, kind, { width: BLOCK_LIMITS.refWidth, height: blockHeight }, measuredHeights);
    if (patches.length > 0) {
      dispatch({
        type: 'updateElements',
        blockId,
        patches: patches.map((p) => ({ elementId: p.id, patch: p.patch })),
      });
    }
    setAlignOpen(false);
  };

  const handleDistribute = (axis: DistributeAxis) => {
    const patches = distributeElements(list, axis, measuredHeights);
    if (patches.length > 0) {
      dispatch({
        type: 'updateElements',
        blockId,
        patches: patches.map((p) => ({ elementId: p.id, patch: p.patch })),
      });
    }
    setAlignOpen(false);
  };

  const colorableList = list.filter((e) => Boolean(colorFieldOfElement(e)));
  const firstColorEl = colorableList[0];
  const firstColorField = firstColorEl ? colorFieldOfElement(firstColorEl) : null;
  const firstColorFallback =
    firstColorField === 'fillColor'
      ? theme.primaryColor
      : firstColorEl?.kind === 'text'
        ? theme.textColor
        : firstColorEl?.kind === 'ornament'
          ? theme.secondaryColor
          : theme.primaryColor;
  const sharedColorValue =
    firstColorEl && firstColorField
      ? toColorInputValue(firstColorEl[firstColorField], firstColorFallback)
      : '#000000';

  const handleMultiColor = (hex: string) => {
    const patches = colorableList.map((el) => {
      const f = colorFieldOfElement(el);
      return {
        elementId: el.id,
        patch: f === 'fillColor' ? { fillColor: hex } : { color: hex },
      };
    });
    if (patches.length > 0) {
      dispatch({ type: 'updateElements', blockId, patches, mergeKey: `multi-color-${blockId}` });
    }
  };

  const isText = !isMulti && element.kind === 'text';
  const colorField = !isMulti ? colorFieldOfElement(element) : null;
  const colorFallback =
    colorField === 'fillColor'
      ? theme.primaryColor
      : isText
        ? theme.textColor
        : element.kind === 'ornament'
          ? theme.secondaryColor
          : theme.primaryColor;
  const colorValue = colorField ? toColorInputValue(element[colorField], colorFallback) : '#000000';
  const align = element.textAlign ?? 'center';
  const z = element.zIndex;
  const anyDuplicable = list.some((e) => e.kind !== 'widget' && e.kind !== 'navMenu');
  const anyRemovable = list.some((e) => canRemoveElement(e, eventDetailsOptional));

  return (
    <div
      className={`sx-seltb${place.below ? ' is-below' : ''}`}
      style={{ left: place.left, top: place.top, height: TOOLBAR_H }}
      role="toolbar"
      aria-label={isMulti ? `Aksi ${list.length} elemen terpilih` : 'Aksi elemen'}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {isMulti && <span className="sx-seltb__count">{list.length} dipilih</span>}

      {isMulti && colorableList.length > 0 && (
        <label className="sx-seltb__btn sx-seltb__color" title="Ubah warna bersama">
          <span className="sx-seltb__swatch" style={{ background: sharedColorValue }} />
          <input
            type="color"
            aria-label="Ubah warna bersama"
            value={sharedColorValue}
            onChange={(e) => handleMultiColor(e.target.value)}
          />
        </label>
      )}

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
      {!isMulti && element.kind === 'photoFrame' && onReplacePhoto && (
        <button type="button" className="sx-seltb__btn" title="Ganti foto" aria-label="Ganti foto" onClick={onReplacePhoto}>
          <svg {...ICON}>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="M21 16l-5-5-8 8" />
          </svg>
        </button>
      )}

      {canPositionAlign && (
        <div className="sx-seltb__popwrap">
          <button
            type="button"
            className={`sx-seltb__btn${alignOpen ? ' on' : ''}`}
            title="Ratakan & sebar"
            aria-label="Ratakan & sebar"
            aria-expanded={alignOpen}
            onClick={() => setAlignOpen((o) => !o)}
          >
            <svg {...ICON}>
              <path d="M4 4v16M9 7h11M9 12h7M9 17h11" />
            </svg>
          </button>
          {alignOpen && (
            <div className="sx-seltb__pop" role="menu" aria-label="Ratakan dan sebar elemen">
              <div className="sx-seltb__poptitle">Ratakan</div>
              <div className="sx-seltb__grid">
                {POSITION_ALIGN_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    role="menuitem"
                    title={item.label}
                    onClick={() => handleAlign(item.kind)}
                  >
                    {item.short}
                  </button>
                ))}
              </div>
              {canDistribute && (
                <>
                  <div className="sx-seltb__poptitle">Sebar merata</div>
                  <div className="sx-seltb__grid sx-seltb__grid--2">
                    <button type="button" role="menuitem" onClick={() => handleDistribute('horizontal')}>
                      Horizontal
                    </button>
                    <button type="button" role="menuitem" onClick={() => handleDistribute('vertical')}>
                      Vertikal
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {(canGroup || canUngroup) && (
        <button
          type="button"
          className={`sx-seltb__btn${allInSameGroup ? ' on' : ''}`}
          title={allInSameGroup ? 'Pisah grup (Ctrl+Shift+G)' : 'Grup (Ctrl+G)'}
          aria-label={allInSameGroup ? 'Pisah grup' : 'Grup'}
          onClick={() => dispatch({ type: allInSameGroup ? 'ungroupSelection' : 'groupSelection' })}
        >
          <svg {...ICON}>
            <rect x="3" y="3" width="8" height="8" rx="1.5" />
            <rect x="13" y="13" width="8" height="8" rx="1.5" />
            <path d={allInSameGroup ? 'M14 4l6 6M20 4l-6 6' : 'M11 7h4a2 2 0 012 2v4M7 11v4a2 2 0 002 2h4'} />
          </svg>
        </button>
      )}

      <span className="sx-seltb__s" />

      {!isMulti && !isFixedSingle && (
        <>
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
        </>
      )}
      {!isNavSingle && (
        <button
          type="button"
          className="sx-seltb__btn"
          title={!anyDuplicable ? 'Elemen ini tidak bisa diduplikat' : 'Duplikat (Ctrl+D)'}
          aria-label="Duplikat"
          disabled={!anyDuplicable}
          onClick={() => dispatch({ type: 'duplicateElement' })}
        >
          <svg {...ICON}>
            <rect x="9" y="9" width="12" height="12" rx="2" />
            <rect x="3" y="3" width="12" height="12" rx="2" />
          </svg>
        </button>
      )}
      {!isMulti && !isFixedSingle && (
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
      )}
      <button
        type="button"
        className="sx-seltb__btn sx-seltb__del"
        title={anyRemovable ? 'Hapus' : 'Detail acara wajib ada dan tidak bisa dihapus'}
        aria-label="Hapus"
        disabled={!anyRemovable}
        onClick={() => dispatch({ type: 'removeElement' })}
      >
        <svg {...ICON}>
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  );
}
