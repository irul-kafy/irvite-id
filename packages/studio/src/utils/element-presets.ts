/**
 * Element presets for the studio's Tambah panel and the selection toolbar helpers.
 * Pure: no React, no DOM.
 */

import { BLOCK_LIMITS, anchorFromDropY, fixedHeightSeedPx, newId, type StudioBlock } from './studio-blocks';
import { ornamentLibraryItem } from './ornament-library';
import type { CanvasElement, CanvasElementKind, CanvasWidgetKey, ThemeColors } from './template-studio-model';

export type ElementPresetKind =
  | 'text'
  | 'title'
  | 'photo'
  | 'frame'
  | 'shape'
  | 'button'
  | 'divider'
  | 'gradient'
  | 'ornament'
  | 'video'
  | 'date'
  | 'countdown'
  | 'map'
  | 'guestQr'
  | 'rsvp'
  | 'gallery'
  | 'eventDetails'
  | 'story'
  | 'schedule'
  | 'gift'
  | 'wishes'
  | 'musicToggle'
  | 'navMenu';

export const BASIC_PRESET_KINDS: readonly ElementPresetKind[] = [
  'text',
  'title',
  'photo',
  'frame',
  'shape',
  'button',
  'divider',
  'gradient',
  'ornament',
  'video',
];

export const DATA_PRESET_KINDS: readonly ElementPresetKind[] = [
  'eventDetails',
  'schedule',
  'date',
  'countdown',
  'map',
  'story',
  'gallery',
  'gift',
  'wishes',
  'guestQr',
  'rsvp',
];

export const ELEMENT_PRESET_KINDS: readonly ElementPresetKind[] = [...BASIC_PRESET_KINDS, ...DATA_PRESET_KINDS];

export const ELEMENT_PRESET_LABELS: Record<ElementPresetKind, string> = {
  text: 'Teks',
  title: 'Judul',
  photo: 'Foto',
  frame: 'Bingkai',
  shape: 'Bentuk',
  button: 'Tombol',
  divider: 'Garis',
  gradient: 'Gradasi',
  ornament: 'Hiasan',
  video: 'Video',
  date: 'Tanggal',
  countdown: 'Hitung mundur',
  map: 'Peta lokasi',
  guestQr: 'QR tamu',
  rsvp: 'RSVP',
  gallery: 'Galeri',
  eventDetails: 'Detail acara',
  story: 'Cerita',
  schedule: 'Susunan acara',
  gift: 'Hadiah',
  wishes: 'Ucapan',
  musicToggle: 'Musik',
  navMenu: 'Menu',
};

/** Widget key of a data preset; undefined for presets that are not widgets. */
export const PRESET_WIDGET_KEY: Partial<Record<ElementPresetKind, CanvasWidgetKey>> = {
  countdown: 'countdown',
  map: 'map',
  guestQr: 'guestQr',
  rsvp: 'rsvp',
  gallery: 'gallery',
  eventDetails: 'eventDetails',
  story: 'story',
  schedule: 'schedule',
  gift: 'gift',
  wishes: 'wishes',
};

export const Z_INDEX_MIN = 1;
export const Z_INDEX_MAX = 30;
const DEFAULT_Y_PX = 120;
const DEFAULT_Z_INDEX = 10;
/** Height assumed for presets without heightPx (matches the renderer's estimate). */
const ESTIMATED_HEIGHT_PX = 60;

type FreeSpec = Omit<CanvasElement, 'id' | 'label' | 'scope' | 'positionMode' | 'x' | 'y' | 'zIndex' | 'opacity'> & {
  opacity?: number;
};

function freeSpec(kind: ElementPresetKind, theme: ThemeColors): FreeSpec {
  switch (kind) {
    case 'text':
      return { kind: 'text', width: 300, text: 'Teks baru', bindingKey: 'none', fontFamily: 'body', fontSizePx: 16, textAlign: 'center', color: theme.textColor };
    case 'title':
      return { kind: 'text', width: 320, text: 'Judul', bindingKey: 'none', fontFamily: 'heading', fontSizePx: 32, fontWeight: 'bold', textAlign: 'center', color: theme.primaryColor };
    case 'date':
      return { kind: 'text', width: 300, bindingKey: 'eventDate', fontFamily: 'body', fontSizePx: 18, textAlign: 'center', color: theme.primaryColor };
    case 'photo':
      return { kind: 'photoFrame', width: 240, heightPx: 300, frameShape: 'none', fit: 'cover', shadow: 'none', color: theme.primaryColor };
    case 'frame':
      return { kind: 'photoFrame', width: 200, heightPx: 260, frameShape: 'arch', shadow: 'drop', color: theme.primaryColor };
    case 'shape':
      return { kind: 'shape', width: 120, heightPx: 120, shapeKind: 'circle', fillColor: theme.secondaryColor };
    case 'button':
      return { kind: 'button', width: 200, text: 'Tombol', buttonAction: 'none', fontSizePx: 14, fontWeight: 'semibold', color: '#FFFFFF', bgColor: theme.primaryColor };
    case 'divider':
      return { kind: 'divider', width: 200, color: theme.secondaryColor };
    case 'gradient':
      return {
        kind: 'gradientOverlay',
        width: BLOCK_LIMITS.refWidth,
        heightPx: 200,
        gradient: { from: theme.primaryColor, to: theme.backgroundColor, angle: 180 },
        opacity: 0.6,
      };
    case 'musicToggle':
      return { kind: 'musicToggle', width: 48, musicDock: 'inline', musicShape: 'circle' };
    case 'navMenu':
      // Items are seeded by the caller from the template's blocks. No colours: the renderer derives readable ones.
      return { kind: 'navMenu', width: BLOCK_LIMITS.refWidth, navDock: 'bottom', navLayout: 'column', navFontSize: 12, navItems: [] };
    case 'video':
      // 16:9 at the placement width; the studio passes the real aspect when it knows it.
      return { kind: 'video', width: 240, heightPx: 135, videoAssetOrder: 0, videoMode: 'autoplay', videoFit: 'cover' };
    case 'ornament':
    default:
      return { kind: 'ornament', width: 120, heightPx: 120, assetOrder: 0 };
  }
}

/**
 * New element for a Tambah tile. Data widgets join the block's flow; everything else
 * is a free element centered horizontally. `at` (design px within the block) places it
 * on the drop point and picks the vertical anchor; default is y 120, anchored top.
 */
export function createElementPreset(
  kind: ElementPresetKind,
  theme: ThemeColors,
  at?: { yPx: number; blockHeightPx: number },
  /** Final box size when it differs from the preset's (a photo sized from its aspect); y centres on it. */
  size?: { width: number; heightPx: number },
): CanvasElement {
  const label = ELEMENT_PRESET_LABELS[kind];
  const widgetKey = PRESET_WIDGET_KEY[kind];
  if (widgetKey) {
    return {
      id: newId('el'),
      kind: 'widget',
      label,
      scope: 'page',
      positionMode: 'flow',
      x: 0,
      y: 0,
      width: BLOCK_LIMITS.refWidth,
      zIndex: Z_INDEX_MIN,
      opacity: 1,
      widgetKey,
      ...(kind === 'gallery' ? { galleryLayout: 'grid2' as const } : {}),
      enterTrigger: 'off',
      animation: 'none',
    };
  }

  if (kind === 'navMenu') {
    // Drawn in the fixed layer, so it has no place in the block and no entrance or loop animation.
    return {
      ...freeSpec(kind, theme),
      id: newId('el'),
      label,
      scope: 'page',
      positionMode: 'free',
      x: 0,
      y: 0,
      anchorY: 'top',
      zIndex: DEFAULT_Z_INDEX,
      opacity: 1,
    };
  }

  const { opacity, ...baseSpec } = freeSpec(kind, theme);
  const spec = size ? { ...baseSpec, width: size.width, heightPx: size.heightPx } : baseSpec;
  const width = spec.width;
  let y = DEFAULT_Y_PX;
  let anchorY: CanvasElement['anchorY'] = 'top';
  if (at && Number.isFinite(at.yPx) && Number.isFinite(at.blockHeightPx) && at.blockHeightPx > 0) {
    const height = spec.heightPx ?? ESTIMATED_HEIGHT_PX;
    y = Math.max(0, Math.round(at.yPx - height / 2));
    anchorY = anchorFromDropY(at.yPx, at.blockHeightPx);
  }
  return {
    ...spec,
    id: newId('el'),
    label,
    scope: 'page',
    positionMode: 'free',
    x: (BLOCK_LIMITS.refWidth - width) / 2,
    y,
    anchorY,
    zIndex: DEFAULT_Z_INDEX,
    opacity: opacity ?? 1,
    enterTrigger: 'off',
    animation: 'none',
  };
}

/** Width of a library ornament when it is added. */
const LIBRARY_ORNAMENT_WIDTH_PX = 120;

/**
 * New built-in library ornament for `block`: a free element 120 px wide with the manifest's
 * ratio, centred in the block and stacked on top. No colour is pinned: the renderer then uses the
 * theme's secondary colour, so a later palette change recolours it (like a divider without colour).
 * Throws for a key that is not in the library.
 */
export function createLibraryOrnamentElement(key: string, block: StudioBlock): CanvasElement {
  const item = ornamentLibraryItem(key);
  if (!item) throw new Error(`Unknown library ornament: ${key}`);
  const width = LIBRARY_ORNAMENT_WIDTH_PX;
  const heightPx = Math.max(1, Math.round((width * item.height) / item.width));
  const topZ = block.elements.reduce((max, e) => Math.max(max, Number.isFinite(e.zIndex) ? e.zIndex : 0), 0);
  return {
    id: newId('el'),
    kind: 'ornament',
    label: item.label,
    scope: 'page',
    positionMode: 'free',
    libraryKey: item.key,
    x: (BLOCK_LIMITS.refWidth - width) / 2,
    y: Math.max(0, Math.round((fixedHeightSeedPx(block) - heightPx) / 2)),
    anchorY: 'top',
    width,
    heightPx,
    zIndex: Math.min(Z_INDEX_MAX, Math.max(Z_INDEX_MIN, Math.round(topZ) + 1)),
    opacity: 1,
    enterTrigger: 'off',
    animation: 'none',
  };
}

/** zIndex moved by `delta`, kept within 1..30. */
export function bumpZIndex(zIndex: number, delta: number): number {
  const clamp = (n: number) => Math.min(Z_INDEX_MAX, Math.max(Z_INDEX_MIN, Math.round(n)));
  const base = clamp(Number.isFinite(zIndex) ? zIndex : Z_INDEX_MIN);
  return clamp(base + (Number.isFinite(delta) ? delta : 0));
}

/** Which field the toolbar's Warna control edits for an element kind; null = no color. */
export function colorFieldOf(kind: CanvasElementKind): 'color' | 'fillColor' | null {
  switch (kind) {
    case 'text':
    case 'button':
    case 'divider':
    case 'photoFrame':
      return 'color';
    case 'shape':
      return 'fillColor';
    default:
      return null;
  }
}

/** Like colorFieldOf, per element: a built-in library ornament is recoloured through `color`. */
export function colorFieldOfElement(el: Pick<CanvasElement, 'kind' | 'libraryKey'>): 'color' | 'fillColor' | null {
  if (el.kind === 'ornament') return el.libraryKey !== undefined ? 'color' : null;
  return colorFieldOf(el.kind);
}

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;

function toHex6(value: string | undefined): string | null {
  if (!value) return null;
  if (HEX6.test(value)) return value.toLowerCase();
  if (HEX3.test(value)) {
    const [, r, g, b] = value.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

/** Value usable by <input type="color"> (#rrggbb), falling back to `fallback`, then black. */
export function toColorInputValue(value: string | undefined, fallback: string): string {
  return toHex6(value) ?? toHex6(fallback) ?? '#000000';
}
