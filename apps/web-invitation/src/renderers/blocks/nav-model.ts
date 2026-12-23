import type { NormalizedBlock, NormalizedBlockElement, NormalizedNavItem } from '../../utils/config-normalizer';
import { showableFrom } from './cover-opener';
import { MIN_BODY_CONTRAST, contrastRatio, readableOn, solidOver } from './widget-style';

/** Height of the menu bar without the safe area. Same value as `--gt-nav-h` in nav-music.css. */
export const NAV_BAR_HEIGHT_PX = 56;

export interface NavTheme {
  primaryColor: string;
  backgroundColor: string;
}

/** Drawn in the fixed layer beside the page: a navMenu, or a musicToggle docked to a corner. */
export function isFixedLayerElement(el: Pick<NormalizedBlockElement, 'kind' | 'musicDock'>): boolean {
  if (el.kind === 'navMenu') return true;
  return el.kind === 'musicToggle' && el.musicDock !== undefined && el.musicDock !== 'inline';
}

/** Items a guest can go to: the target is a visible section, not the cover or a popup. */
export function resolveNavItems(
  items: readonly NormalizedNavItem[],
  blocks: readonly NormalizedBlock[],
): NormalizedNavItem[] {
  const targets = new Set(blocks.filter((b) => !b.hidden && b.kind !== 'cover' && b.kind !== 'popup').map((b) => b.id));
  return items.filter((item) => targets.has(item.blockId));
}

export interface ResolvedNavMenu {
  el: NormalizedBlockElement;
  items: NormalizedNavItem[];
}

/**
 * The template's menu, or null when there is nothing to draw. `editing` keeps an empty menu (placeholder);
 * `isPreview` keeps one that sits in a hidden block, as the preview shows those blocks too.
 */
export function resolveNavMenu(
  blocks: readonly NormalizedBlock[],
  { isPreview, editing }: { isPreview: boolean; editing: boolean },
): ResolvedNavMenu | null {
  for (const block of blocks) {
    if (block.hidden && !isPreview) continue;
    const el = block.elements.find((e) => e.kind === 'navMenu' && !e.hidden);
    if (!el) continue;
    const items = resolveNavItems(el.navItems ?? [], blocks);
    return items.length > 0 || editing ? { el, items } : null;
  }
  return null;
}

/** The background, or one that every chosen ink can be read on (the page first); the page when none can. */
function backgroundFor(chosen: string | undefined, inks: ReadonlyArray<string | undefined>, page: string): string {
  if (chosen) return chosen;
  const readable = (bg: string) => inks.every((ink) => ink === undefined || contrastRatio(ink, bg) >= MIN_BODY_CONTRAST);
  return [page, '#FFFFFF', '#000000'].find(readable) ?? page;
}

/** The theme's primary colour when it can be read on the surface, else black or white. */
function accentOn(surface: string, primary: string): string {
  return contrastRatio(primary, surface) >= MIN_BODY_CONTRAST ? primary : readableOn(surface);
}

/** Colours of the bar. What the author set is kept; what is missing is derived to reach at least 4.5:1. */
export function navColors(
  el: Pick<NormalizedBlockElement, 'navTextColor' | 'navActiveColor' | 'navBgColor'>,
  theme: NavTheme,
): { text: string; active: string; background: string } {
  const background = backgroundFor(el.navBgColor, [el.navTextColor, el.navActiveColor], theme.backgroundColor);
  const surface = solidOver(background, theme.backgroundColor);
  return {
    text: el.navTextColor ?? readableOn(surface),
    active: el.navActiveColor ?? accentOn(surface, theme.primaryColor),
    background,
  };
}

/** Colours of a `musicToggle`, derived like `navColors`. */
export function musicToggleColors(
  el: Pick<NormalizedBlockElement, 'musicIconColor' | 'musicBgColor'>,
  theme: NavTheme,
): { icon: string; background: string } {
  const background = backgroundFor(el.musicBgColor, [el.musicIconColor], theme.backgroundColor);
  const surface = solidOver(background, theme.backgroundColor);
  return { icon: el.musicIconColor ?? accentOn(surface, theme.primaryColor), background };
}

/** The block showing the most pixels (a ratio would favour short blocks); a tie goes to the earlier one. */
export function mostVisibleBlock(visiblePx: ReadonlyMap<string, number>, order: readonly string[]): string | null {
  let best: string | null = null;
  let bestPx = 0;
  for (const id of order) {
    const px = visiblePx.get(id) ?? 0;
    if (px > bestPx) {
      best = id;
      bestPx = px;
    }
  }
  return best;
}

/**
 * Whether guests still have a `musicToggle` after opening, so the built-in button can go. One that is
 * inline on the cover leaves with it; a start-hidden one counts only when something can show it.
 */
export function hasReachableMusicToggle(blocks: readonly NormalizedBlock[]): boolean {
  const showable = showableFrom(blocks, blocks.filter((b) => b.kind !== 'popup').map((b) => b.id));
  return blocks.some(
    (b) =>
      !b.hidden &&
      b.elements.some(
        (el) => el.kind === 'musicToggle' && showable.has(el.id) && (b.kind !== 'cover' || isFixedLayerElement(el)),
      ),
  );
}
