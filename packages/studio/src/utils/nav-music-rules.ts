/**
 * Fase D3: limits, placement rules and validation of the `musicToggle` and `navMenu` elements.
 * Low-level and free of studio-blocks value imports, so studio-blocks can use it without a cycle.
 * Same rules as the API DTO, config-validator and the web-invitation normalizer. Pure.
 */

import type { CanvasElement, CanvasElementKind, NavIcon, TemplateConfigV1 } from './template-studio-model';
import { STUDIO_FONT_FAMILY_VALUES } from './studio-fonts';

export const NAV_LIMITS = { maxItems: 8, maxLabel: 24, fontMin: 10, fontMax: 18 } as const;
export const MUSIC_LIMITS = { maxToggles: 3, sizeMin: 24, sizeMax: 96 } as const;

export const NAV_ICONS: readonly NavIcon[] = ['home', 'heart', 'calendar', 'pin', 'photo', 'message', 'gift', 'music', 'users', 'info'];

export type NavMusicKind = 'musicToggle' | 'navMenu';

const BLOCK_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const SOLID_COLOR = /^#[0-9A-Fa-f]{6}$/;
const COLOR_WITH_ALPHA = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;
const FONTS: readonly unknown[] = STUDIO_FONT_FAMILY_VALUES;
const MUSIC_DOCKS: readonly unknown[] = ['inline', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight'];
const MUSIC_SHAPES: readonly unknown[] = ['circle', 'square', 'none'];
const NAV_DOCKS: readonly unknown[] = ['top', 'bottom'];
const NAV_LAYOUTS: readonly unknown[] = ['row', 'column'];

export const isNavMusicKind = (kind: CanvasElementKind): kind is NavMusicKind => kind === 'musicToggle' || kind === 'navMenu';

/**
 * A patch with a music button's width kept in 24..96 px (its size is a button size, not a free width).
 * Every width the studio sets goes through here (canvas resize, inspector), so saving is never blocked by a
 * handle drag. Other kinds and patches without a width come back as given.
 */
export function clampMusicWidth(el: Pick<CanvasElement, 'kind'>, patch: Partial<CanvasElement>): Partial<CanvasElement> {
  if (el.kind !== 'musicToggle' || patch.width === undefined || !Number.isFinite(patch.width)) return patch;
  const width = Math.min(MUSIC_LIMITS.sizeMax, Math.max(MUSIC_LIMITS.sizeMin, patch.width));
  return width === patch.width ? patch : { ...patch, width };
}

/** Drawn in the fixed layer beside the page: a navMenu, or a musicToggle docked to a corner. */
export function isFixedLayerElement(el: Pick<CanvasElement, 'kind' | 'musicDock'>): boolean {
  if (el.kind === 'navMenu') return true;
  return el.kind === 'musicToggle' && el.musicDock !== undefined && el.musicDock !== 'inline';
}

/** Both new kinds exist on revision 2 blocks templates only. */
const supportsNavMusic = (config: Pick<TemplateConfigV1, 'layoutMode' | 'renderRevision'>): boolean =>
  config.layoutMode === 'blocks' && config.renderRevision === 2;

const kindLimit = (kind: NavMusicKind): number => (kind === 'navMenu' ? 1 : MUSIC_LIMITS.maxToggles);

export function countKind(config: Pick<TemplateConfigV1, 'blocks'>, kind: CanvasElementKind): number {
  let n = 0;
  for (const block of config.blocks ?? []) for (const e of block.elements) if (e.kind === kind) n += 1;
  return n;
}

/** False for a second nav, a fourth toggle, and either kind outside revision 2 blocks. Other kinds always pass. */
export function canAddKind(config: TemplateConfigV1, kind: CanvasElementKind): boolean {
  if (!isNavMusicKind(kind)) return true;
  return supportsNavMusic(config) && countKind(config, kind) < kindLimit(kind);
}

/** Where a kind may sit: no popup for either, and no navMenu in the cover. Other kinds fit anywhere. */
export function blockAllowsKind(block: { kind: string }, kind: CanvasElementKind): boolean {
  if (!isNavMusicKind(kind)) return true;
  if (block.kind === 'popup') return false;
  return !(kind === 'navMenu' && block.kind === 'cover');
}

const inRange = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isColor = (v: unknown, pattern: RegExp): boolean => typeof v === 'string' && pattern.test(v);

/**
 * Blocking messages (Indonesian) for one musicToggle or navMenu element, given the template revision and
 * the kind of the block it sits in. A navMenu with no or an empty item list, or an item whose target is
 * gone, is not an error: those are warnings (see nav-music.ts).
 */
export function navMusicErrors(el: CanvasElement, revision: 1 | 2, blockKind: string): string[] {
  if (!isNavMusicKind(el.kind)) return [];
  const label = el.label;
  const name = el.kind === 'navMenu' ? 'Menu' : 'Tombol musik';
  if (revision !== 2) return [`${name} "${label}" hanya untuk template revisi 2`];
  if (blockKind === 'popup') return [`${name} "${label}" tidak boleh berada di popup`];
  if (el.kind === 'navMenu' && blockKind === 'cover') return [`Menu "${label}" tidak boleh berada di sampul`];
  const errors: string[] = [];
  if (el.kind === 'musicToggle') {
    if (!inRange(el.width, MUSIC_LIMITS.sizeMin, MUSIC_LIMITS.sizeMax)) {
      errors.push(`Ukuran tombol musik "${label}" harus ${MUSIC_LIMITS.sizeMin}–${MUSIC_LIMITS.sizeMax} px`);
    }
    if (el.musicDock !== undefined && !MUSIC_DOCKS.includes(el.musicDock)) errors.push(`Letak tombol musik "${label}" tidak valid`);
    if (el.musicShape !== undefined && !MUSIC_SHAPES.includes(el.musicShape)) errors.push(`Bentuk tombol musik "${label}" tidak valid`);
    if (el.musicIconColor !== undefined && !isColor(el.musicIconColor, SOLID_COLOR)) errors.push(`Warna ikon tombol musik "${label}" tidak valid`);
    if (el.musicBgColor !== undefined && !isColor(el.musicBgColor, COLOR_WITH_ALPHA)) errors.push(`Warna latar tombol musik "${label}" tidak valid`);
    return errors;
  }
  const items: unknown = el.navItems;
  if (items !== undefined) {
    if (!Array.isArray(items) || items.length > NAV_LIMITS.maxItems) {
      errors.push(`Menu "${label}" maksimal ${NAV_LIMITS.maxItems} item`);
    } else if (!items.every(isValidNavItem)) {
      errors.push(`Ada item pada menu "${label}" yang tidak valid`);
    }
  }
  if (el.navDock !== undefined && !NAV_DOCKS.includes(el.navDock)) errors.push(`Posisi menu "${label}" tidak valid`);
  if (el.navLayout !== undefined && !NAV_LAYOUTS.includes(el.navLayout)) errors.push(`Tata letak item menu "${label}" tidak valid`);
  if (el.navTextColor !== undefined && !isColor(el.navTextColor, SOLID_COLOR)) errors.push(`Warna teks menu "${label}" tidak valid`);
  if (el.navActiveColor !== undefined && !isColor(el.navActiveColor, SOLID_COLOR)) errors.push(`Warna item aktif menu "${label}" tidak valid`);
  if (el.navBgColor !== undefined && !isColor(el.navBgColor, COLOR_WITH_ALPHA)) errors.push(`Warna latar menu "${label}" tidak valid`);
  if (el.navFontFamily !== undefined && !FONTS.includes(el.navFontFamily)) errors.push(`Font menu "${label}" tidak valid`);
  if (el.navFontSize !== undefined && !inRange(el.navFontSize, NAV_LIMITS.fontMin, NAV_LIMITS.fontMax)) {
    errors.push(`Ukuran huruf menu "${label}" harus ${NAV_LIMITS.fontMin}–${NAV_LIMITS.fontMax} px`);
  }
  return errors;
}

function isValidNavItem(item: unknown): boolean {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.blockId === 'string' &&
    BLOCK_ID_PATTERN.test(r.blockId) &&
    typeof r.label === 'string' &&
    r.label.trim().length >= 1 &&
    r.label.length <= NAV_LIMITS.maxLabel &&
    (r.icon === undefined || (NAV_ICONS as readonly unknown[]).includes(r.icon))
  );
}

/** Template-wide counts: at most 3 toggles and one menu. */
export function navMusicCountErrors(toggleCount: number, navCount: number): string[] {
  const errors: string[] = [];
  if (toggleCount > MUSIC_LIMITS.maxToggles) errors.push(`Maksimal ${MUSIC_LIMITS.maxToggles} tombol musik`);
  if (navCount > 1) errors.push('Hanya boleh ada satu menu');
  return errors;
}
