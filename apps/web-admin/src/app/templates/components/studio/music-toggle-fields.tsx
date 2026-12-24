'use client';

import React from 'react';
import type { CanvasElement, MusicDock, MusicShape, TemplateConfigV1 } from '../../utils/template-studio-model';
import { MUSIC_LIMITS, canAddKind, targetBlockFor } from '../../utils/nav-music';
import type { PreparedPaste } from '../../utils/studio-clipboard';
import { joinHexAlpha, splitHexAlpha } from '../../utils/text-style';
import { ChipRow, ColorBox, Field, Seg, Slider, Toggle, hexOr } from './inspector-controls';
import { BAR_ALPHA_HINT, MIN_BAR_ALPHA_PCT } from './nav-contrast';

type PatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;

const MUSIC_DOCK_OPTIONS: ReadonlyArray<{ id: MusicDock; label: string }> = [
  { id: 'inline', label: 'Di dalam bagian' },
  { id: 'topLeft', label: 'Kiri atas' },
  { id: 'topRight', label: 'Kanan atas' },
  { id: 'bottomLeft', label: 'Kiri bawah' },
  { id: 'bottomRight', label: 'Kanan bawah' },
];

const MUSIC_SHAPE_OPTIONS: ReadonlyArray<{ id: MusicShape; label: string }> = [
  { id: 'circle', label: 'Bulat' },
  { id: 'square', label: 'Kotak' },
  { id: 'none', label: 'Tanpa latar' },
];

interface MusicToggleFieldsProps {
  element: CanvasElement;
  config: TemplateConfigV1;
  tab: 'isi' | 'gaya';
  onPatch: PatchFn;
  /** "Kunci tampilan" in the top bar: no size changes for any element. */
  layoutLocked?: boolean;
}

const LAYOUT_LOCKED_SIZE_HINT = 'Tampilan terkunci. Buka kunci di bilah atas untuk mengubah ukuran.';
const LOCKED_SIZE_HINT = 'Tombol terkunci. Buka kuncinya di panel Lapisan untuk mengubah ukuran.';

/**
 * Why Duplikat (button or Ctrl+D) will do nothing: the single selected element is a music button and the
 * template already has the most it may. Null when the duplicate can go ahead.
 */
export function duplicateLimitMessage(
  config: TemplateConfigV1,
  selectedBlockId: string | null,
  selectedElementIds: readonly string[],
): string | null {
  if (selectedElementIds.length !== 1) return null;
  const block = (config.blocks ?? []).find((b) => b.id === selectedBlockId);
  const el = block?.elements.find((e) => e.id === selectedElementIds[0]);
  if (el?.kind !== 'musicToggle' || canAddKind(config, 'musicToggle')) return null;
  return `Maksimal ${MUSIC_LIMITS.maxToggles} tombol musik, tombol ini tidak bisa diduplikat.`;
}

/** Inspector fields for the `musicToggle` element (Fase D3). Hook-free. */
export function MusicToggleFields({ element, config, tab, onPatch, layoutLocked = false }: MusicToggleFieldsProps) {
  if (tab === 'isi') {
    return (
      <div className="sx-hint">
        Tombol ini memutar dan menjeda lagu latar template. Cek status lagu dan opsi putar otomatis di panel <b>Aset</b>.
      </div>
    );
  }

  const id = element.id;
  const bg = splitHexAlpha(element.musicBgColor ?? hexOr(config.theme.backgroundColor, '#FFFFFF'));

  return (
    <>
      <ChipRow
        label="Letak"
        options={MUSIC_DOCK_OPTIONS}
        value={element.musicDock ?? 'inline'}
        onChange={(musicDock) => onPatch({ musicDock })}
      />

      <Field label="Bentuk">
        <Seg
          label="Bentuk"
          options={MUSIC_SHAPE_OPTIONS}
          value={element.musicShape ?? 'circle'}
          onChange={(musicShape) => onPatch({ musicShape })}
        />
      </Field>

      <Slider
        label="Ukuran"
        value={Math.min(MUSIC_LIMITS.sizeMax, Math.max(MUSIC_LIMITS.sizeMin, Math.round(element.width)))}
        min={MUSIC_LIMITS.sizeMin}
        max={MUSIC_LIMITS.sizeMax}
        step={1}
        unit=" px"
        disabled={layoutLocked || Boolean(element.locked)}
        onChange={(width) => onPatch({ width }, `mt-size-${id}`)}
      />
      {(layoutLocked || element.locked) && (
        <p className="sx-ix-help">{layoutLocked ? LAYOUT_LOCKED_SIZE_HINT : LOCKED_SIZE_HINT}</p>
      )}

      <Toggle
        label="Warna ikon"
        checked={element.musicIconColor !== undefined}
        onChange={(on) => onPatch({ musicIconColor: on ? hexOr(config.theme.primaryColor, '#19382C') : undefined })}
      />
      {element.musicIconColor !== undefined && (
        <ColorBox
          label="Warna ikon"
          value={hexOr(element.musicIconColor, '#19382C')}
          onChange={(musicIconColor) => onPatch({ musicIconColor }, `mt-icon-${id}`)}
        />
      )}

      <Toggle
        label="Warna latar"
        checked={element.musicBgColor !== undefined}
        onChange={(on) => onPatch({ musicBgColor: on ? hexOr(config.theme.backgroundColor, '#FFFFFF') : undefined })}
      />
      {element.musicBgColor !== undefined && (
        <>
          <ColorBox
            label="Warna latar"
            value={hexOr(bg.rgb, '#FFFFFF')}
            onChange={(c) => onPatch({ musicBgColor: joinHexAlpha(c, bg.alphaPct) }, `mt-bg-${id}`)}
          />
          <Slider
            label="Kekuatan latar"
            value={bg.alphaPct}
            min={0}
            max={100}
            unit="%"
            onChange={(pct) => onPatch({ musicBgColor: joinHexAlpha(bg.rgb, pct) }, `mt-bg-alpha-${id}`)}
          />
          {bg.alphaPct < MIN_BAR_ALPHA_PCT && <p className="sx-ix-help">{BAR_ALPHA_HINT}</p>}
        </>
      )}
    </>
  );
}

export interface StudioPastePlacement {
  blockId: string;
  elements: CanvasElement[];
}

export interface StudioPastePlan {
  placements: StudioPastePlacement[];
  errorMessage: string | null;
  toastSuffix: string;
}

/**
 * Groups prepared clipboard elements into valid target blocks (routing `navMenu` and `musicToggle`
 * through `targetBlockFor` so pasting while cover/popup is selected never fails misleadingly) and
 * formats toast notes for skipped assets, links, and nav/music limits.
 */
export function planStudioPaste(
  config: TemplateConfigV1,
  selectedBlockId: string | null,
  prepared: PreparedPaste,
): StudioPastePlan {
  const blocks = config.blocks ?? [];
  const defaultTargetId =
    (selectedBlockId && blocks.some((b) => b.id === selectedBlockId) ? selectedBlockId : null) ??
    (blocks.find((b) => b.kind !== 'cover') ?? blocks[0])?.id ??
    null;

  const grouped = new Map<string, CanvasElement[]>();
  let skippedNoFlowForNav = 0;

  for (const el of prepared.elements) {
    const blockId =
      el.kind === 'navMenu' || el.kind === 'musicToggle'
        ? targetBlockFor(config, el.kind, selectedBlockId)
        : defaultTargetId;
    if (!blockId) {
      if (el.kind === 'navMenu') skippedNoFlowForNav += 1;
      continue;
    }
    const bucket = grouped.get(blockId);
    if (bucket) bucket.push(el);
    else grouped.set(blockId, [el]);
  }

  const placements: StudioPastePlacement[] = [...grouped.entries()].map(([blockId, elements]) => ({
    blockId,
    elements,
  }));

  const notes: string[] = [];
  if (prepared.skippedAssets > 0) {
    notes.push(` ${prepared.skippedAssets} foto/video/ornamen dilewati karena asetnya milik template lain.`);
  }
  if (prepared.skippedLinks > 0) {
    notes.push(
      ` ${prepared.skippedLinks} aksi yang menunjuk bagian, popup, atau elemen dihapus karena targetnya milik template lain.`,
    );
  }
  if (prepared.skippedNavMusic > 0) {
    notes.push(
      ` ${prepared.skippedNavMusic} menu/tombol musik dilewati (batas jumlah tercapai atau template versi lama).`,
    );
  }
  if (skippedNoFlowForNav > 0 && placements.length > 0) {
    notes.push(' Tambahkan satu bagian dulu sebelum memasang menu.');
  }

  if (placements.length > 0) {
    return { placements, errorMessage: null, toastSuffix: notes.join('') };
  }
  if (skippedNoFlowForNav > 0) {
    return {
      placements: [],
      errorMessage: 'Tambahkan satu bagian dulu sebelum memasang menu.',
      toastSuffix: '',
    };
  }
  if (prepared.skippedNavMusic > 0) {
    return {
      placements: [],
      errorMessage:
        config.renderRevision !== 2
          ? 'Menu dan tombol musik hanya tersedia untuk template versi baru.'
          : 'Menu atau tombol musik tidak bisa ditempel karena batas jumlah sudah tercapai.',
      toastSuffix: '',
    };
  }
  if (prepared.elements.length > 0) {
    return {
      placements: [],
      errorMessage: 'Bagian sudah penuh, elemen tidak bisa ditempel.',
      toastSuffix: '',
    };
  }
  if (prepared.skippedAssets > 0) {
    return {
      placements: [],
      errorMessage: 'Foto, video, dan ornamen tidak bisa ditempel ke template lain karena asetnya milik template asal.',
      toastSuffix: '',
    };
  }
  return {
    placements: [],
    errorMessage: 'Elemen tidak bisa ditempel karena widget sudah ada.',
    toastSuffix: '',
  };
}
