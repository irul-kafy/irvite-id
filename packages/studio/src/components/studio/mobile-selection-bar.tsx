'use client';

import React, { useState } from 'react';
import { bumpZIndex, colorFieldOfElement, toColorInputValue } from '../../utils/element-presets';
import { alignElements, distributeElements, type AlignKind, type DistributeAxis } from '../../utils/multi-geometry';
import { isFixedLayerElement } from '../../utils/nav-music';
import { BLOCK_LIMITS } from '../../utils/studio-blocks';
import { canRemoveElement, type StudioAction } from '../../utils/studio-reducer';
import type { CanvasElement, ThemeColors } from '../../utils/template-studio-model';

const ALIGN_ITEMS: ReadonlyArray<{ kind: AlignKind; label: string }> = [
  { kind: 'left', label: 'Kiri' },
  { kind: 'centerX', label: 'Tengah H' },
  { kind: 'right', label: 'Kanan' },
  { kind: 'top', label: 'Atas' },
  { kind: 'centerY', label: 'Tengah V' },
  { kind: 'bottom', label: 'Bawah' },
];

interface MobileSelectionBarProps {
  blockId: string;
  element: CanvasElement | null;
  elements: CanvasElement[];
  blockHeight: number | null;
  layoutLocked: boolean;
  measuredHeights: ReadonlyMap<string, number>;
  theme: ThemeColors;
  multiSelectMode: boolean;
  eventDetailsOptional: boolean;
  canPaste: boolean;
  dispatch: (action: StudioAction) => void;
  onEdit: () => void;
  onReplacePhoto?: () => void;
  onCopyToClipboard: () => void;
  onPaste: () => void;
  onToggleMultiSelect: () => void;
  onExitMultiSelect: () => void;
}

/** Compact touch action bar docked above the mobile bottom bar (Tahap 4c). */
export function MobileSelectionBar({
  blockId,
  element,
  elements,
  blockHeight,
  layoutLocked,
  measuredHeights,
  theme,
  multiSelectMode,
  eventDetailsOptional,
  canPaste,
  dispatch,
  onEdit,
  onReplacePhoto,
  onCopyToClipboard,
  onPaste,
  onToggleMultiSelect,
  onExitMultiSelect,
}: MobileSelectionBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const list = elements.length > 0 ? elements : element ? [element] : [];
  if (list.length === 0 && !multiSelectMode) return null;

  const isMulti = multiSelectMode || list.length > 1;
  const primary = element ?? list[0] ?? null;
  const isFixedSingle = !isMulti && primary !== null && isFixedLayerElement(primary);
  const isNavSingle = !isMulti && primary?.kind === 'navMenu';
  const freeUnlocked = list.filter((e) => (e.positionMode ?? 'free') === 'free' && !isFixedLayerElement(e) && !e.locked && !e.hidden);
  const canAlign = !layoutLocked && freeUnlocked.length > 0;
  const canDistribute = !layoutLocked && freeUnlocked.length >= 3;
  const freeSelected = list.filter((e) => (e.positionMode ?? 'free') === 'free' && !isFixedLayerElement(e));
  const uniqueGroupIds = new Set(list.map((e) => e.groupId).filter((g): g is string => Boolean(g)));
  const allInSameGroup = uniqueGroupIds.size === 1 && list.every((e) => Boolean(e.groupId));
  const canGroup = freeSelected.length >= 2 && !allInSameGroup;
  const canUngroup = uniqueGroupIds.size > 0;
  const anyDuplicable = list.some((e) => e.kind !== 'widget' && e.kind !== 'navMenu');
  const anyRemovable = list.some((e) => canRemoveElement(e, eventDetailsOptional));
  const colorableList = list.filter((e) => Boolean(colorFieldOfElement(e)));
  const firstColorEl = colorableList[0];
  const firstColorField = firstColorEl ? colorFieldOfElement(firstColorEl) : null;
  const sharedColorValue =
    firstColorEl && firstColorField
      ? toColorInputValue(firstColorEl[firstColorField], theme.primaryColor)
      : theme.primaryColor;

  const runAlign = (kind: AlignKind) => {
    const patches = alignElements(list, kind, { width: BLOCK_LIMITS.refWidth, height: blockHeight }, measuredHeights);
    if (patches.length > 0) {
      dispatch({ type: 'updateElements', blockId, patches: patches.map((p) => ({ elementId: p.id, patch: p.patch })) });
    }
    setMenuOpen(false);
  };

  const runDistribute = (axis: DistributeAxis) => {
    const patches = distributeElements(list, axis, measuredHeights);
    if (patches.length > 0) {
      dispatch({ type: 'updateElements', blockId, patches: patches.map((p) => ({ elementId: p.id, patch: p.patch })) });
    }
    setMenuOpen(false);
  };

  const runMultiColor = (hex: string) => {
    const patches = colorableList.map((el) => {
      const f = colorFieldOfElement(el);
      return { elementId: el.id, patch: f === 'fillColor' ? { fillColor: hex } : { color: hex } };
    });
    if (patches.length > 0) {
      dispatch({ type: 'updateElements', blockId, patches, mergeKey: `multi-color-${blockId}` });
    }
  };

  return (
    <div className="sx-msel" role="toolbar" aria-label="Aksi cepat elemen">
      {menuOpen && primary && (
        <div className="sx-msel__pop" role="menu" aria-label="Menu elemen lainnya">
          <div className="sx-msel__grid">
            <button type="button" role="menuitem" onClick={() => { onCopyToClipboard(); setMenuOpen(false); }}>
              Salin klip
            </button>
            <button type="button" role="menuitem" disabled={!canPaste} onClick={() => { onPaste(); setMenuOpen(false); }}>
              Tempel
            </button>
            {!isMulti && !isFixedSingle && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={bumpZIndex(primary.zIndex, 1) === primary.zIndex}
                  onClick={() => {
                    dispatch({ type: 'updateElement', blockId, elementId: primary.id, patch: { zIndex: bumpZIndex(primary.zIndex, 1) } });
                    setMenuOpen(false);
                  }}
                >
                  Ke depan
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={bumpZIndex(primary.zIndex, -1) === primary.zIndex}
                  onClick={() => {
                    dispatch({ type: 'updateElement', blockId, elementId: primary.id, patch: { zIndex: bumpZIndex(primary.zIndex, -1) } });
                    setMenuOpen(false);
                  }}
                >
                  Ke belakang
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    dispatch({ type: 'updateElement', blockId, elementId: primary.id, patch: { locked: !primary.locked } });
                    setMenuOpen(false);
                  }}
                >
                  {primary.locked ? 'Buka kunci' : 'Kunci'}
                </button>
              </>
            )}
            {!isMulti && primary.kind === 'photoFrame' && onReplacePhoto && (
              <button type="button" role="menuitem" onClick={() => { onReplacePhoto(); setMenuOpen(false); }}>
                Ganti foto
              </button>
            )}
            {(canGroup || canUngroup) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  dispatch({ type: allInSameGroup ? 'ungroupSelection' : 'groupSelection' });
                  setMenuOpen(false);
                }}
              >
                {allInSameGroup ? 'Pisah grup' : 'Grup'}
              </button>
            )}
            <button type="button" role="menuitem" onClick={() => { onToggleMultiSelect(); setMenuOpen(false); }}>
              {multiSelectMode ? 'Selesai pilih banyak' : 'Pilih banyak'}
            </button>
          </div>
          {canAlign && (
            <>
              <div className="sx-msel__label">Ratakan</div>
              <div className="sx-msel__grid sx-msel__grid--3">
                {ALIGN_ITEMS.map((item) => (
                  <button key={item.kind} type="button" role="menuitem" onClick={() => runAlign(item.kind)}>
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {canDistribute && (
            <>
              <div className="sx-msel__label">Sebar merata</div>
              <div className="sx-msel__grid">
                <button type="button" role="menuitem" onClick={() => runDistribute('horizontal')}>
                  Horizontal
                </button>
                <button type="button" role="menuitem" onClick={() => runDistribute('vertical')}>
                  Vertikal
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="sx-msel__bar">
        {isMulti ? (
          <>
            <span className="sx-msel__count">{list.length} dipilih</span>
            {colorableList.length > 0 && (
              <label className="sx-msel__btn" aria-label="Ubah warna bersama">
                <span className="sx-seltb__swatch" style={{ background: sharedColorValue }} />
                <span>Warna</span>
                <input
                  type="color"
                  className="sx-msel__color-input"
                  value={sharedColorValue}
                  onChange={(e) => runMultiColor(e.target.value)}
                />
              </label>
            )}
            <button type="button" className="sx-msel__btn sx-msel__btn--del" disabled={!anyRemovable} onClick={() => dispatch({ type: 'removeElement' })}>
              Hapus
            </button>
            <button type="button" className="sx-msel__btn" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen}>
              ⋯
            </button>
            <button type="button" className="sx-msel__btn sx-msel__btn--done" onClick={onExitMultiSelect}>
              Selesai
            </button>
          </>
        ) : (
          <>
            <button type="button" className="sx-msel__btn" onClick={onEdit}>
              Edit
            </button>
            {!isNavSingle && (
              <button type="button" className="sx-msel__btn" disabled={!anyDuplicable} onClick={() => dispatch({ type: 'duplicateElement' })}>
                Salin
              </button>
            )}
            <button type="button" className="sx-msel__btn sx-msel__btn--del" disabled={!anyRemovable} onClick={() => dispatch({ type: 'removeElement' })}>
              Hapus
            </button>
            <button type="button" className="sx-msel__btn" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} aria-label="Aksi elemen lainnya">
              ⋯
            </button>
          </>
        )}
      </div>
    </div>
  );
}
