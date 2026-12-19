'use client';

import React from 'react';
import { BLOCK_KIND_LABELS, type StudioBlock } from '../../utils/studio-blocks';

interface BlockListRailProps {
  blocks: StudioBlock[];
  selectedBlockId: string | null;
  onSelect: (blockId: string) => void;
  onAddBlock?: () => void;
}

/** Vertical list of the invitation's blocks shown beside the phone. */
export function BlockListRail({ blocks, selectedBlockId, onSelect, onAddBlock }: BlockListRailProps) {
  return (
    <div className="sx-secrail" aria-label="Daftar bagian">
      {blocks.map((block) => {
        const label = block.label?.trim() || BLOCK_KIND_LABELS[block.kind];
        const on = block.id === selectedBlockId;
        return (
          <button
            key={block.id}
            type="button"
            className={`${on ? 'on' : ''} ${block.hidden ? 'is-hidden' : ''}`}
            aria-pressed={on}
            title={block.hidden ? `${label} (disembunyikan)` : label}
            onClick={() => onSelect(block.id)}
          >
            <i />
            <span>{label}</span>
          </button>
        );
      })}
      {onAddBlock && (
        <button type="button" className="sx-secrail__add" onClick={onAddBlock}>
          + Bagian
        </button>
      )}
    </div>
  );
}
