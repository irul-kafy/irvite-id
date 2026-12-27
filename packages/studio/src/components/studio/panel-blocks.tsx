'use client';

import React, { useState } from 'react';
import { BLOCK_KIND_LABELS, BLOCK_LIMITS, blockListOrder, eventDetailsOptional, type StudioBlock, type StudioBlockKind } from '../../utils/studio-blocks';
import { blockStepTarget } from '../../utils/mobile-studio';
import { addBlockAllowed, type StudioAction } from '../../utils/studio-reducer';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';
import type { OriginChanges } from '../../utils/origin-diff';
import { blockLabel } from './studio-panels';

const ADDABLE_KINDS: readonly StudioBlockKind[] = [
  'custom',
  'greeting',
  'eventDetails',
  'countdown',
  'gallery',
  'location',
  'rsvp',
  'guestQr',
  'gift',
  'wishes',
  'closing',
  'popup',
];

const BLOCK_DRAG_TYPE = 'application/x-irvite-block';

const ICON = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true } as const;

interface PanelBlocksProps {
  config: TemplateConfigV1;
  blocks: StudioBlock[];
  selectedBlockId: string | null;
  dispatch: (action: StudioAction) => void;
  onSelectBlock: (blockId: string) => void;
  /** The design this one started from: marks what differs and puts parts back. */
  origin?: { changes: OriginChanges; disabled: boolean; onReset: (blockId: string) => void };
}

function ResetButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="sx-blist__ic"
      disabled={disabled}
      title="Kembalikan ke desain asal"
      aria-label={`Kembalikan ${label} ke desain asal`}
      onClick={onClick}
    >
      <svg {...ICON}>
        <path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5" />
      </svg>
    </button>
  );
}

export function PanelBlocks({ config, blocks, selectedBlockId, dispatch, onSelectBlock, origin }: PanelBlocksProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const full = blocks.length >= BLOCK_LIMITS.maxBlocks;
  const popupsFull = blocks.filter((b) => b.kind === 'popup').length >= BLOCK_LIMITS.maxPopupBlocks;
  const dragKind = dragId ? blocks.find((b) => b.id === dragId)?.kind : undefined;

  const endDrag = () => {
    setDragId(null);
    setOverIndex(null);
  };

  return (
    <div className="sx-blist-wrap">
      <ul className="sx-blist" aria-label="Urutan bagian">
        {blockListOrder(blocks).map((block) => {
          // Rows list flow blocks first, then popups; moves use the stored index of the target row.
          const index = blocks.indexOf(block);
          const isCover = block.kind === 'cover';
          // Detail Acara is protected on revision 1 only (Fase E3).
          const isDetails = block.kind === 'eventDetails' && !eventDetailsOptional(config);
          const isPopup = block.kind === 'popup';
          // A popup only moves among popups, a flow block only among flow blocks.
          const sameGroup = dragKind !== undefined && (dragKind === 'popup') === isPopup;
          const dupBlocked = full || (isPopup && popupsFull);
          const label = blockLabel(block);
          const on = block.id === selectedBlockId;
          const changed = origin?.changes.blocks.has(block.id) ?? false;
          const mark = changed ? 'Diubah' : origin?.changes.added.has(block.id) ? 'Baru' : null;
          const classes = ['sx-blist__row'];
          if (on) classes.push('on');
          if (isPopup) classes.push('is-popup');
          if (block.hidden) classes.push('is-hidden');
          if (dragId === block.id) classes.push('is-dragging');
          if (overIndex === index && dragId && dragId !== block.id) classes.push('is-over');
          return (
            <li
              key={block.id}
              className={classes.join(' ')}
              draggable={!isCover}
              onDragStart={(e) => {
                e.dataTransfer.setData(BLOCK_DRAG_TYPE, block.id);
                e.dataTransfer.effectAllowed = 'move';
                setDragId(block.id);
              }}
              onDragOver={(e) => {
                if (!dragId || isCover || !sameGroup) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (overIndex !== index) setOverIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData(BLOCK_DRAG_TYPE) || dragId;
                if (id && id !== block.id && !isCover && sameGroup) dispatch({ type: 'moveBlock', blockId: id, toIndex: index });
                endDrag();
              }}
              onDragEnd={endDrag}
            >
              <span className={`sx-blist__grip${isCover ? ' is-fixed' : ''}`} aria-hidden="true" title={isCover ? 'Sampul selalu paling atas' : 'Seret untuk mengubah urutan'}>
                ⋮⋮
              </span>
              <button type="button" className="sx-blist__name" aria-pressed={on} onClick={() => onSelectBlock(block.id)}>
                <b>
                  {isPopup && (
                    <span className="sx-blist__tag" title="Popup tampil di atas halaman saat dibuka lewat tombol">
                      <svg {...ICON} width={11} height={11}>
                        <rect x="4" y="6" width="16" height="12" rx="2" />
                        <path d="M8 3h8" />
                      </svg>
                      Popup
                    </span>
                  )}
                  {label}
                </b>
                <small>
                  {mark && <span className="sx-blist__mark">{mark}</span>}
                  {block.hidden ? 'Disembunyikan · ' : ''}
                  {block.elements.length} elemen
                </small>
              </button>
              {origin && changed && (
                <ResetButton label={label} disabled={origin.disabled} onClick={() => origin.onReset(block.id)} />
              )}
              {!isCover && (() => {
                const upTarget = blockStepTarget(blocks, block.id, -1);
                const downTarget = blockStepTarget(blocks, block.id, 1);
                return (
                  <span className="sx-blist__move">
                    <button
                      type="button"
                      className="sx-blist__ic"
                      disabled={upTarget === null}
                      title="Naikkan bagian"
                      aria-label={`Naikkan ${label}`}
                      onClick={() => upTarget !== null && dispatch({ type: 'moveBlock', blockId: block.id, toIndex: upTarget })}
                    >
                      <svg {...ICON}>
                        <path d="M12 19V5M5 12l7-7 7 7" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="sx-blist__ic"
                      disabled={downTarget === null}
                      title="Turunkan bagian"
                      aria-label={`Turunkan ${label}`}
                      onClick={() => downTarget !== null && dispatch({ type: 'moveBlock', blockId: block.id, toIndex: downTarget })}
                    >
                      <svg {...ICON}>
                        <path d="M12 5v14M19 12l-7 7-7-7" />
                      </svg>
                    </button>
                  </span>
                );
              })()}
              <button
                type="button"
                className="sx-blist__ic"
                disabled={isDetails || isPopup}
                aria-pressed={Boolean(block.hidden)}
                title={
                  isDetails
                    ? 'Detail Acara tidak bisa disembunyikan'
                    : isPopup
                      ? 'Popup tidak bisa disembunyikan; tamu hanya melihatnya saat dibuka'
                      : block.hidden
                        ? 'Tampilkan bagian'
                        : 'Sembunyikan bagian'
                }
                aria-label={block.hidden ? `Tampilkan ${label}` : `Sembunyikan ${label}`}
                onClick={() => dispatch({ type: 'updateBlock', blockId: block.id, patch: { hidden: !block.hidden } })}
              >
                {block.hidden ? (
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
                className="sx-blist__ic"
                disabled={isCover || dupBlocked}
                title={
                  isCover
                    ? 'Sampul tidak bisa diduplikat'
                    : full
                      ? `Maksimal ${BLOCK_LIMITS.maxBlocks} bagian`
                      : isPopup && popupsFull
                        ? `Maksimal ${BLOCK_LIMITS.maxPopupBlocks} popup`
                        : 'Duplikat bagian'
                }
                aria-label={`Duplikat bagian ${label}`}
                onClick={() => dispatch({ type: 'duplicateBlock', blockId: block.id })}
              >
                <svg {...ICON}>
                  <rect x="9" y="9" width="12" height="12" rx="2" />
                  <rect x="3" y="3" width="12" height="12" rx="2" />
                </svg>
              </button>
              <button
                type="button"
                className="sx-blist__ic sx-blist__ic--del"
                disabled={isCover || isDetails}
                title={isCover ? 'Sampul tidak bisa dihapus' : isDetails ? 'Detail Acara tidak bisa dihapus' : 'Hapus bagian'}
                aria-label={`Hapus ${label}`}
                onClick={() => dispatch({ type: 'removeBlock', blockId: block.id })}
              >
                <svg {...ICON}>
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>

      {origin && origin.changes.removed.length > 0 && (
        <>
          <div className="sx-label">Dihapus dari desain ini</div>
          <ul className="sx-blist" aria-label="Bagian desain asal yang dihapus">
            {origin.changes.removed.map((block) => (
              <li key={block.id} className="sx-blist__row is-removed">
                <span className="sx-blist__name">
                  <b>{blockLabel(block)}</b>
                </span>
                <ResetButton label={blockLabel(block)} disabled={origin.disabled} onClick={() => origin.onReset(block.id)} />
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="sx-addblock">
        <button
          type="button"
          className="sx-btn sx-btn--ghost sx-addblock__btn"
          aria-expanded={menuOpen}
          disabled={full}
          title={full ? `Maksimal ${BLOCK_LIMITS.maxBlocks} bagian` : undefined}
          onClick={() => setMenuOpen((o) => !o)}
        >
          + Bagian
        </button>
        {menuOpen && (
          <div className="sx-addblock__menu" role="menu">
            {ADDABLE_KINDS.map((kind) => {
              const allowed = addBlockAllowed(config, kind);
              return (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  disabled={!allowed}
                  title={
                    allowed
                      ? undefined
                      : kind === 'popup'
                        ? `Maksimal ${BLOCK_LIMITS.maxPopupBlocks} popup`
                        : `${BLOCK_KIND_LABELS[kind]} sudah ada`
                  }
                  onClick={() => {
                    dispatch({ type: 'addBlock', kind, afterBlockId: selectedBlockId ?? undefined });
                    setMenuOpen(false);
                  }}
                >
                  {BLOCK_KIND_LABELS[kind]}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
