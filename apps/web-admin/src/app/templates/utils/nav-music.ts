/**
 * Fase D3: studio rules for the menu (`navMenu`) and music (`musicToggle`, `music` action, autoplay).
 * Pure: no React, no DOM. Limits and per-element validation live in nav-music-rules.ts.
 */

import { blockLabel, type StudioBlock } from './studio-blocks';
import { NAV_LIMITS, blockAllowsKind } from './nav-music-rules';
import type { CanvasElementKind, NavItem, TemplateConfigV1 } from './template-studio-model';

export { MUSIC_LIMITS, NAV_ICONS, NAV_LIMITS, canAddKind, isFixedLayerElement } from './nav-music-rules';

/** First items seeded into a new menu. */
const SEED_ITEMS = 5;

const blocksOf = (config: TemplateConfigV1): StudioBlock[] => config.blocks ?? [];

/** Blocks a menu item can point at: visible flow blocks (no cover, no popup), in page order. */
export function navTargets(config: TemplateConfigV1): StudioBlock[] {
  return blocksOf(config).filter((b) => b.kind !== 'cover' && b.kind !== 'popup' && !b.hidden);
}

/**
 * Block a new menu or music button goes into: the selected block when the kind may sit there, else the
 * first flow block (visible ones first). A music button may also go in the cover when no flow block exists;
 * a menu then has no place, so null.
 */
export function targetBlockFor(config: TemplateConfigV1, kind: CanvasElementKind, selectedBlockId: string | null): string | null {
  const blocks = blocksOf(config);
  const selected = selectedBlockId ? blocks.find((b) => b.id === selectedBlockId) : undefined;
  if (selected && blockAllowsKind(selected, kind)) return selected.id;
  const flow = blocks.filter((b) => b.kind !== 'cover' && b.kind !== 'popup');
  const first = flow.find((b) => !b.hidden) ?? flow[0];
  if (first) return first.id;
  if (kind !== 'navMenu') return blocks.find((b) => b.kind === 'cover' && blockAllowsKind(b, kind))?.id ?? null;
  return null;
}

/** Items for a new menu: the first 5 targets, labelled with the block name cut to 24 characters, no icons. */
export function seedNavItems(config: TemplateConfigV1): NavItem[] {
  return navTargets(config)
    .slice(0, SEED_ITEMS)
    .map((b) => ({ blockId: b.id, label: blockLabel(b).slice(0, NAV_LIMITS.maxLabel).trimEnd() }));
}

/** Turns "putar otomatis setelah Buka Undangan" on or off. Off removes the `music` key when nothing else is in it. */
export function setAutoplayOnOpen(config: TemplateConfigV1, on: boolean): TemplateConfigV1 {
  if (on) return { ...config, music: { ...config.music, autoplayOnOpen: true } };
  if (!config.music) return config;
  const { music, ...rest } = config;
  const others = { ...music };
  delete others.autoplayOnOpen;
  return Object.keys(others).length > 0 ? { ...rest, music: others } : rest;
}

/** Non-blocking: a music button or action exists but the template has no song. One line per kind. */
export function musicWarnings(config: TemplateConfigV1, hasMusic: boolean): string[] {
  if (hasMusic) return [];
  let toggle = false;
  let action = false;
  for (const block of blocksOf(config)) {
    for (const e of block.elements) {
      if (e.kind === 'musicToggle') toggle = true;
      if (e.interaction?.action === 'music') action = true;
    }
  }
  const out: string[] = [];
  if (toggle) out.push('Tombol musik tidak punya lagu');
  if (action) out.push('Aksi musik tidak punya lagu');
  return out;
}

/**
 * Non-blocking: a menu without items, and items pointing at a block that is gone, hidden, a popup or the
 * cover (once, not per item). The items stay in the config either way.
 */
export function navWarnings(config: TemplateConfigV1): string[] {
  const targetIds = new Set(navTargets(config).map((b) => b.id));
  let empty = false;
  let badTarget = false;
  for (const block of blocksOf(config)) {
    for (const e of block.elements) {
      if (e.kind !== 'navMenu') continue;
      const items = e.navItems ?? [];
      if (items.length === 0) empty = true;
      if (items.some((item) => !targetIds.has(item.blockId))) badTarget = true;
    }
  }
  const out: string[] = [];
  if (empty) out.push('Menu kosong');
  if (badTarget) out.push('Item menu menunjuk bagian yang tidak ada');
  return out;
}
