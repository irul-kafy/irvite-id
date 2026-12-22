'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ELEMENT_KIND_ICON_PATHS } from '../../utils/element-geometry';
import {
  layerRows,
  reorderFlow,
  reorderFree,
  sameLayerBucket,
  type LayerPositionMode,
  type LayerRow,
} from '../../utils/layer-order';
import { blockLabel, type StudioBlock } from '../../utils/studio-blocks';
import { ornamentLibraryUrl } from '../../utils/ornament-library';
import { canRemoveElement, type StudioAction } from '../../utils/studio-reducer';
import type { CanvasElement } from '../../utils/template-studio-model';
import { BlobImage } from './panel-assets';
import type { StudioImageAsset } from './use-image-assets';

const LAYER_DRAG_TYPE = 'application/x-irvite-layer';

const MODE_BADGE_LABELS: Record<LayerPositionMode, string> = {
  free: 'Bebas',
  flow: 'Ikut alur',
  sticky: 'Lengket',
};

const ICON = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export interface PanelLayersProps {
  block: StudioBlock | null;
  selectedElementIds: readonly string[];
  images: readonly StudioImageAsset[];
  ornaments?: readonly StudioImageAsset[];
  measuredHeights?: ReadonlyMap<string, number>;
  invitationOrigin?: string;
  /** Theme colour a library ornament falls back to when it has no own colour (as the renderer does). */
  ornamentColor?: string;
  /** Revision 2 blocks: the Detail Acara widget may be hidden and deleted (Fase E3). */
  eventDetailsOptional?: boolean;
  dispatch: (action: StudioAction) => void;
}

function LayerThumbnail({
  element,
  images,
  ornaments,
  invitationOrigin,
  ornamentColor,
}: {
  element: CanvasElement | undefined;
  images: readonly StudioImageAsset[];
  ornaments: readonly StudioImageAsset[];
  invitationOrigin?: string;
  ornamentColor?: string;
}) {
  if (element?.kind === 'photoFrame' && element.imageAssetOrder !== undefined) {
    const found = images.find((a) => a.order === element.imageAssetOrder);
    if (found) {
      return (
        <span className="sx-layer__thumb sx-layer__thumb--img" aria-hidden="true">
          <BlobImage blob={found.blob} alt="" className="sx-layer__img" />
        </span>
      );
    }
  }
  if (element?.kind === 'ornament') {
    const libraryKey = element.libraryKey;
    if (typeof libraryKey === 'string' && /^[a-z0-9-]{1,60}$/.test(libraryKey) && invitationOrigin) {
      const svgUrl = ornamentLibraryUrl(invitationOrigin, libraryKey);
      return (
        <span className="sx-layer__thumb" aria-hidden="true">
          <span
            className="sx-layer__mask"
            style={{
              backgroundColor: element.color || ornamentColor || 'currentColor',
              maskImage: `url(${svgUrl})`,
              WebkitMaskImage: `url(${svgUrl})`,
            }}
          />
        </span>
      );
    }
    if (element.assetOrder !== undefined) {
      const found = ornaments.find((a) => a.order === element.assetOrder);
      if (found) {
        return (
          <span className="sx-layer__thumb sx-layer__thumb--img" aria-hidden="true">
            <BlobImage blob={found.blob} alt="" className="sx-layer__img" />
          </span>
        );
      }
    }
  }
  const kind = element?.kind ?? 'text';
  return (
    <span className="sx-layer__thumb" aria-hidden="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d={ELEMENT_KIND_ICON_PATHS[kind] ?? ELEMENT_KIND_ICON_PATHS.text} />
      </svg>
    </span>
  );
}

export function PanelLayers({
  block,
  selectedElementIds,
  images,
  ornaments = [],
  measuredHeights,
  invitationOrigin,
  ornamentColor,
  eventDetailsOptional = false,
  dispatch,
}: PanelLayersProps) {
  const [dragState, setDragState] = useState<{ id: string; mode: LayerPositionMode } | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // After ↑/↓ the row re-renders in its new place: keep keyboard focus on the same step button.
  const pendingFocusRef = useRef<{ id: string; dir: 'up' | 'down' } | null>(null);
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    const rows = rootRef.current?.querySelectorAll<HTMLElement>('[data-layer-id]') ?? [];
    for (const rowEl of Array.from(rows)) {
      if (rowEl.dataset.layerId !== pending.id) continue;
      rowEl.querySelector<HTMLButtonElement>(`[data-layer-step="${pending.dir}"]`)?.focus();
      break;
    }
  });

  const rows = useMemo(
    () => (block ? layerRows(block, measuredHeights) : []),
    [block, measuredHeights],
  );

  const elementById = useMemo(() => {
    const map = new Map<string, CanvasElement>();
    if (block) {
      for (const el of block.elements) map.set(el.id, el);
    }
    return map;
  }, [block]);

  const groupIndexById = useMemo(() => {
    const map = new Map<string, number>();
    let seq = 0;
    for (const r of rows) {
      if (r.groupId && !map.has(r.groupId)) {
        map.set(r.groupId, seq % 4);
        seq += 1;
      }
    }
    return map;
  }, [rows]);

  const endDrag = () => {
    setDragState(null);
    setOverId(null);
  };

  if (!block) {
    return (
      <div className="sx-layers" aria-label="Panel lapisan" ref={rootRef}>
        <div className="sx-layers-empty" role="status">
          Pilih bagian di kanvas atau panel <b>Bagian</b> untuk melihat daftar lapisannya.
        </div>
      </div>
    );
  }

  // Sticky elements are drawn in the flow column (array order), so they belong to the flow list.
  const stackableRows = rows.filter((r) => r.mode === 'free');
  const flowRows = rows.filter((r) => r.mode !== 'free');
  const hasBothSections = stackableRows.length > 0 && flowRows.length > 0;
  const selectedSet = new Set(selectedElementIds);

  const applyReorder = (mode: LayerPositionMode, fromId: string, toId: string) => {
    const next =
      mode === 'free' ? reorderFree(block, fromId, toId) : reorderFlow(block, fromId, toId);
    if (next !== block.elements) {
      dispatch({ type: 'setElementsOrder', blockId: block.id, elements: next });
    }
  };

  const renderRow = (row: LayerRow, bucketRows: readonly LayerRow[], indexInBucket: number) => {
    const fullEl = elementById.get(row.id);
    const isSelected = selectedSet.has(row.id);
    const canDrag = bucketRows.length > 1;
    const prevNeighbor = indexInBucket > 0 ? bucketRows[indexInBucket - 1] : undefined;
    const nextNeighbor =
      indexInBucket < bucketRows.length - 1 ? bucketRows[indexInBucket + 1] : undefined;
    const removable = fullEl ? canRemoveElement(fullEl, eventDetailsOptional) : true;
    // Required content (eventDetails) cannot be hidden either; an already hidden one can be shown.
    const hideBlocked = !row.hidden && !removable;
    const step = (dir: 'up' | 'down') => {
      const neighbor = dir === 'up' ? prevNeighbor : nextNeighbor;
      if (!neighbor) return;
      pendingFocusRef.current = { id: row.id, dir };
      applyReorder(row.mode, row.id, neighbor.id);
    };
    // Group members are listed one per row and every row action (select, reorder, hide, lock,
    // delete) targets that member only, like a double-click on the canvas (review M6). A locked
    // member stays put when the rest of its group is dragged.
    const grpAccent = row.groupId !== undefined ? groupIndexById.get(row.groupId) : undefined;
    const dropCompatible =
      dragState !== null && dragState.id !== row.id && sameLayerBucket(dragState.mode, row.mode);

    const classes = ['sx-layer'];
    if (isSelected) classes.push('is-selected');
    if (row.hidden) classes.push('is-hidden');
    if (row.locked) classes.push('is-locked');
    if (dragState?.id === row.id) classes.push('is-dragging');
    if (overId === row.id && dropCompatible) classes.push('is-over');
    if (grpAccent !== undefined) classes.push('is-grouped', `sx-layer--grp-${grpAccent}`);

    return (
      <li
        key={row.id}
        data-layer-id={row.id}
        data-layer-mode={row.mode}
        data-group-id={row.groupId ?? undefined}
        className={classes.join(' ')}
        draggable={canDrag}
        onDragStart={(e) => {
          e.dataTransfer.setData(LAYER_DRAG_TYPE, row.id);
          e.dataTransfer.effectAllowed = 'move';
          setDragState({ id: row.id, mode: row.mode });
        }}
        onDragOver={(e) => {
          if (!dragState || !sameLayerBucket(dragState.mode, row.mode) || dragState.id === row.id) {
            return;
          }
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (overId !== row.id) setOverId(row.id);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const draggedId = e.dataTransfer.getData(LAYER_DRAG_TYPE) || dragState?.id;
          if (draggedId && draggedId !== row.id && (!dragState || sameLayerBucket(dragState.mode, row.mode))) {
            applyReorder(row.mode, draggedId, row.id);
          }
          endDrag();
        }}
        onDragEnd={endDrag}
      >
        <span
          className={`sx-layer__grip${canDrag ? '' : ' is-fixed'}`}
          aria-hidden="true"
          title={
            canDrag
              ? row.mode !== 'free'
                ? 'Seret untuk mengubah urutan elemen Ikut alur dan Lengket'
                : 'Seret untuk mengubah urutan tumpukan'
              : 'Hanya ada satu elemen pada kelompok urutan ini'
          }
        >
          ⋮⋮
        </span>

        <button
          type="button"
          className="sx-layer__main"
          aria-pressed={isSelected}
          title="Klik untuk memilih, Shift-klik untuk menambah pilihan"
          onClick={(e) => {
            if (e.shiftKey) {
              dispatch({
                type: 'toggleSelectElement',
                blockId: block.id,
                elementId: row.id,
                memberOnly: true,
              });
            } else {
              dispatch({
                type: 'selectElement',
                blockId: block.id,
                elementId: row.id,
                memberOnly: true,
              });
            }
          }}
        >
          <LayerThumbnail
            element={fullEl}
            images={images}
            ornaments={ornaments}
            invitationOrigin={invitationOrigin}
            ornamentColor={ornamentColor}
          />
          <span className="sx-layer__meta">
            <b className="sx-layer__name">{row.label}</b>
            <span className="sx-layer__badges">
              <span className={`sx-layer__badge sx-layer__badge--${row.mode}`}>
                {MODE_BADGE_LABELS[row.mode]}
              </span>
              {row.groupId && (
                <span className="sx-layer__badge sx-layer__badge--group" title="Anggota grup">
                  Grup
                </span>
              )}
              {row.outOfBounds && (
                <span className="sx-layer__badge sx-layer__badge--oob" title="Elemen melewati batas bagian">
                  Keluar batas
                </span>
              )}
            </span>
          </span>
        </button>

        <div className="sx-layer__actions">
          <div className="sx-layer__step">
            <button
              type="button"
              className="sx-layer__ic sx-layer__ic--step"
              data-layer-step="up"
              aria-disabled={prevNeighbor ? undefined : true}
              title="Naikkan urutan"
              aria-label={`Naikkan urutan ${row.label}`}
              onClick={() => step('up')}
            >
              ↑
            </button>
            <button
              type="button"
              className="sx-layer__ic sx-layer__ic--step"
              data-layer-step="down"
              aria-disabled={nextNeighbor ? undefined : true}
              title="Turunkan urutan"
              aria-label={`Turunkan urutan ${row.label}`}
              onClick={() => step('down')}
            >
              ↓
            </button>
          </div>

          <button
            type="button"
            className={`sx-layer__ic${row.hidden ? ' on' : ''}`}
            aria-pressed={row.hidden}
            disabled={hideBlocked}
            title={
              hideBlocked
                ? 'Detail acara wajib tampil dan tidak bisa disembunyikan'
                : row.hidden
                  ? 'Tampilkan elemen'
                  : 'Sembunyikan elemen'
            }
            aria-label={row.hidden ? `Tampilkan ${row.label}` : `Sembunyikan ${row.label}`}
            onClick={() => dispatch({ type: 'toggleHidden', blockId: block.id, elementId: row.id })}
          >
            {row.hidden ? (
              <svg {...ICON}>
                <path d="M3 3l18 18M10.6 6.1A10 10 0 0112 6c7 0 11 6 11 6a17 17 0 01-3.2 3.8M6.6 6.6A17 17 0 001 12s4 7 11 7a10 10 0 004.4-1" />
              </svg>
            ) : (
              <svg {...ICON}>
                <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className={`sx-layer__ic${row.locked ? ' on' : ''}`}
            aria-pressed={row.locked}
            title={row.locked ? 'Buka kunci elemen' : 'Kunci posisi & ukuran elemen'}
            aria-label={row.locked ? `Buka kunci ${row.label}` : `Kunci ${row.label}`}
            onClick={() => dispatch({ type: 'toggleLocked', blockId: block.id, elementId: row.id })}
          >
            <svg {...ICON}>
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d={row.locked ? 'M8 11V7a4 4 0 018 0v4' : 'M8 11V7a4 4 0 017.5-2'} />
            </svg>
          </button>

          <button
            type="button"
            className="sx-layer__ic sx-layer__ic--del"
            disabled={!removable}
            title={removable ? 'Hapus elemen' : 'Detail acara wajib ada dan tidak bisa dihapus'}
            aria-label={`Hapus ${row.label}`}
            onClick={() => dispatch({ type: 'removeElement', blockId: block.id, elementId: row.id })}
          >
            <svg {...ICON}>
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
            </svg>
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="sx-layers" aria-label="Panel lapisan" ref={rootRef}>
      <div className="sx-insp__h sx-layers__head">
        <div className="sx-insp__ic" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 3l9 4.5-9 4.5L3 7.5 12 3z" />
            <path d="M3 12l9 4.5 9-4.5" />
            <path d="M3 16.5L12 21l9-4.5" />
          </svg>
        </div>
        <div>
          <b>Lapisan · {blockLabel(block)}</b>
          <div className="sx-crumb">
            {block.kind === 'cover' ? 'Sampul' : 'Isi undangan'} ›{' '}
            <span>{rows.length} elemen di bagian ini</span>
          </div>
        </div>
      </div>

      <div className="sx-insp__b sx-layers__body">
        {rows.length === 0 ? (
          <div className="sx-layers-empty" role="status">
            Belum ada elemen di bagian ini. Tambahkan elemen dari panel <b>Tambah</b>.
          </div>
        ) : (
          <>
            {stackableRows.length > 0 && (
              <div className="sx-layers__group">
                {hasBothSections && <div className="sx-layers__sectitle">Tumpukan bebas (atas → bawah)</div>}
                <ul className="sx-layers__list" aria-label="Daftar lapisan bebas">
                  {stackableRows.map((row, idx) => renderRow(row, stackableRows, idx))}
                </ul>
              </div>
            )}
            {flowRows.length > 0 && (
              <div className="sx-layers__group">
                {hasBothSections && <div className="sx-layers__sectitle">Ikut alur bagian</div>}
                <ul className="sx-layers__list" aria-label="Daftar lapisan ikut alur">
                  {flowRows.map((row, idx) => renderRow(row, flowRows, idx))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
