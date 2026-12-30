'use client';

import React, { useState } from 'react';
import {
  BASIC_PRESET_KINDS,
  DATA_PRESET_KINDS,
  ELEMENT_PRESET_LABELS,
  PRESET_WIDGET_KEY,
  type ElementPresetKind,
} from '../../utils/element-presets';
import { blockLabel, type StudioBlock } from '../../utils/studio-blocks';
import { MUSIC_LIMITS } from '../../utils/nav-music';
import type { CanvasWidgetKey } from '../../utils/template-studio-model';
import { UploadPhotoButton, VIDEO_ACCEPT } from './panel-assets';
import { OrnamentPicker } from './ornament-picker';
import type { StudioImageAsset } from './use-image-assets';

import { PRESET_DRAG_TYPE } from '../../utils/studio-drop';

export { PRESET_DRAG_TYPE };

const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  'aria-hidden': true,
} as const;

const TILE_ICONS: Record<ElementPresetKind, React.ReactNode> = {
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  title: <path d="M4 7V5h16v2M12 5v14M8 19h8M3 12h3" />,
  photo: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="9" cy="9" r="2" />
      <path d="M21 15l-5-5L5 21" />
    </>
  ),
  frame: <path d="M6 21V10a6 6 0 0112 0v11z" />,
  shape: (
    <>
      <circle cx="9" cy="9" r="6" />
      <rect x="11" y="11" width="10" height="10" rx="2" />
    </>
  ),
  button: <rect x="3" y="8" width="18" height="8" rx="4" />,
  divider: (
    <>
      <path d="M3 12h7M14 12h7" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </>
  ),
  gradient: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 010 18z" fill="currentColor" />
    </>
  ),
  ornament: <path d="M12 3c2 4 5 5 9 5-4 2-6 5-6 9-1-3-4-5-9-5 4-1 6-4 6-9z" />,
  video: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M10 9v6l5-3z" fill="currentColor" />
    </>
  ),
  musicToggle: <path d="M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />,
  navMenu: (
    <>
      <rect x="3" y="8" width="18" height="8" rx="2" />
      <path d="M7 12h.01M12 12h.01M17 12h.01" />
    </>
  ),
  eventDetails: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  date: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  countdown: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2M9 2h6" />
    </>
  ),
  map: (
    <>
      <path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  guestQr: (
    <>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <path d="M14 14h3v3h-3zM18 18h3v3h-3z" />
    </>
  ),
  rsvp: (
    <>
      <path d="M9 11l3 3 8-8" />
      <rect x="3" y="3" width="18" height="18" rx="3" />
    </>
  ),
  story: (
    <>
      <path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2z" />
      <path d="M12 6v14" />
    </>
  ),
  schedule: (
    <>
      <circle cx="5" cy="6" r="1.5" />
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="5" cy="18" r="1.5" />
      <path d="M10 6h10M10 12h10M10 18h10" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="1.5" />
      <path d="M3 7h18v4H3zM12 7v14M12 7c-2-4-6-4-6-1.5S9 7 12 7zM12 7c2-4 6-4 6-1.5S15 7 12 7z" />
    </>
  ),
  wishes: (
    <>
      <path d="M4 5h16v11H11l-4 4v-4H4z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  gallery: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="8" rx="1.5" />
      <rect x="3" y="13" width="18" height="8" rx="1.5" />
    </>
  ),
};

interface PanelAddProps {
  blocks: StudioBlock[];
  onAdd: (kind: ElementPresetKind) => void;
  onDragStateChange: (kind: ElementPresetKind | null) => void;
  /** Origin of web-invitation (the preview iframe's): the built-in ornament SVGs load from there. */
  invitationOrigin: string;
  /** Colour of a new library ornament (theme secondary), also used for the picker thumbnails. */
  ornamentColor: string;
  /** Ornament files uploaded to this template ("Hiasan template"). */
  templateOrnaments: readonly Pick<StudioImageAsset, 'slot' | 'order' | 'blob'>[];
  onAddLibraryOrnament: (key: string) => void;
  onAddTemplateOrnament: (order: number) => void;
  onUploadOrnament?: (file: File) => void;
  ornamentLimitReached?: boolean;
  /** Upload a photo and place it on the page. */
  onUploadPhoto: (file: File) => void;
  uploading?: boolean;
  /** The template already holds the maximum number of photos. */
  photoLimitReached?: boolean;
  /** Template already has a video: the Video tile adds one; otherwise it opens the file picker. */
  hasVideo?: boolean;
  onAddVideo?: () => void;
  onUploadVideo?: (file: File) => void;
  videoUploading?: boolean;
  videoUploadPercent?: number | null;
  /** Revision 2 templates show Menu and Musik tiles under Dasar. */
  renderRevision?: 1 | 2;
}

const ORNAMENT_PICKER_ID = 'sx-ornament-picker';

/** Block label owning each widget key currently used. */
function widgetOwners(blocks: StudioBlock[]): Map<CanvasWidgetKey, string> {
  const owners = new Map<CanvasWidgetKey, string>();
  for (const block of blocks) {
    for (const el of block.elements) {
      if (el.kind === 'widget' && el.widgetKey && !owners.has(el.widgetKey)) owners.set(el.widgetKey, blockLabel(block));
    }
  }
  return owners;
}

export function PanelAdd({
  blocks,
  onAdd,
  onDragStateChange,
  invitationOrigin,
  ornamentColor,
  templateOrnaments,
  onAddLibraryOrnament,
  onAddTemplateOrnament,
  onUploadOrnament,
  ornamentLimitReached = false,
  onUploadPhoto,
  uploading,
  photoLimitReached = false,
  hasVideo = false,
  onAddVideo,
  onUploadVideo,
  videoUploading = false,
  videoUploadPercent = null,
  renderRevision = 2,
}: PanelAddProps) {
  const owners = widgetOwners(blocks);
  const [pickerOpen, setPickerOpen] = useState(false);
  let navCount = 0;
  let toggleCount = 0;
  for (const block of blocks) {
    for (const el of block.elements) {
      if (el.kind === 'navMenu') navCount += 1;
      if (el.kind === 'musicToggle') toggleCount += 1;
    }
  }
  const basicKinds: readonly ElementPresetKind[] =
    renderRevision === 2 ? [...BASIC_PRESET_KINDS, 'navMenu', 'musicToggle'] : BASIC_PRESET_KINDS;

  /** Hiasan tile: opens the ornament picker (built-in library + template uploads). */
  const ornamentTile = () => {
    const label = ELEMENT_PRESET_LABELS.ornament;
    return (
      <button
        key="ornament"
        type="button"
        className={`sx-tile${pickerOpen ? ' on' : ''}`}
        title={pickerOpen ? 'Tutup pilihan hiasan' : 'Pilih hiasan'}
        aria-expanded={pickerOpen}
        aria-controls={pickerOpen ? ORNAMENT_PICKER_ID : undefined}
        onClick={() => setPickerOpen((open) => !open)}
      >
        <svg {...ICON_PROPS}>{TILE_ICONS.ornament}</svg>
        {label}
      </button>
    );
  };

  /** Video tile: adds the lowest-order video, or picks a file to upload and place first. */
  const videoTile = () => {
    const label = ELEMENT_PRESET_LABELS.video;
    const icon = <svg {...ICON_PROPS}>{TILE_ICONS.video}</svg>;
    if (hasVideo) {
      return (
        <button key="video" type="button" className="sx-tile" title="Tambah video" disabled={videoUploading} onClick={() => onAddVideo?.()}>
          {icon}
          {label}
        </button>
      );
    }
    const off = videoUploading || !onUploadVideo;
    return (
      <label key="video" className={`sx-tile${off ? ' is-disabled' : ''}`} title="Unggah video" aria-disabled={off}>
        <input
          type="file"
          accept={VIDEO_ACCEPT}
          hidden
          disabled={off}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onUploadVideo?.(file);
          }}
        />
        {icon}
        {videoUploading
          ? typeof videoUploadPercent === 'number'
            ? `Mengunggah video… ${videoUploadPercent}%`
            : 'Mengunggah video…'
          : label}
      </label>
    );
  };

  const tile = (kind: ElementPresetKind) => {
    if (kind === 'video') return videoTile();
    if (kind === 'ornament') return ornamentTile();
    const widgetKey = PRESET_WIDGET_KEY[kind];
    const owner = widgetKey ? owners.get(widgetKey) : undefined;
    const navFull = kind === 'navMenu' && navCount >= 1;
    const toggleFull = kind === 'musicToggle' && toggleCount >= MUSIC_LIMITS.maxToggles;
    const disabled = owner !== undefined || navFull || toggleFull;
    const label = ELEMENT_PRESET_LABELS[kind];
    const title =
      owner !== undefined
        ? `Sudah dipakai di bagian ${owner}`
        : navFull
          ? 'Menu sudah ada di template ini'
          : toggleFull
            ? `Maksimal ${MUSIC_LIMITS.maxToggles} tombol musik`
            : `Tambah ${label.toLowerCase()}`;
    return (
      <button
        key={kind}
        type="button"
        className="sx-tile"
        disabled={disabled}
        title={title}
        draggable={!disabled}
        onClick={() => onAdd(kind)}
        onDragStart={(e) => {
          e.dataTransfer.setData(PRESET_DRAG_TYPE, kind);
          e.dataTransfer.effectAllowed = 'copy';
          onDragStateChange(kind);
        }}
        onDragEnd={() => onDragStateChange(null)}
      >
        <svg {...ICON_PROPS}>{TILE_ICONS[kind]}</svg>
        {label}
      </button>
    );
  };

  return (
    <div className="sx-add">
      <div className="sx-label">Dasar</div>
      <div className="sx-tiles">{basicKinds.map(tile)}</div>
      {pickerOpen && (
        <OrnamentPicker
          id={ORNAMENT_PICKER_ID}
          invitationOrigin={invitationOrigin}
          color={ornamentColor}
          templateOrnaments={templateOrnaments}
          onPickLibrary={onAddLibraryOrnament}
          onPickTemplate={onAddTemplateOrnament}
          onUploadOrnament={onUploadOrnament}
          uploading={uploading}
          ornamentLimitReached={ornamentLimitReached}
        />
      )}
      <UploadPhotoButton onFile={onUploadPhoto} busy={uploading} disabled={photoLimitReached} />
      <div className="sx-label">
        Isi undangan <em>● tersambung ke data</em>
      </div>
      <div className="sx-tiles">{DATA_PRESET_KINDS.map(tile)}</div>
    </div>
  );
}
