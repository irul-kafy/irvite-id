import type { NormalizedBlock, NormalizedBlockElement, NormalizedNavItem } from '../../utils/config-normalizer';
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

/** Least opaque the bar or button may be drawn. The author's value is stored as is; only the renderer lifts it. */
export const MIN_BAR_ALPHA = 0.85;

const COLOR_RE = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

/** `#RRGGBB` or `#RRGGBBAA` with its alpha raised to at least `MIN_BAR_ALPHA`; anything else is returned as is. */
export function withMinAlpha(color: string): string {
  const m = COLOR_RE.exec(color);
  if (!m || !m[2]) return color;
  const alpha = parseInt(m[2], 16);
  const floor = Math.ceil(MIN_BAR_ALPHA * 255);
  return alpha >= floor ? color : `#${m[1]}${floor.toString(16).padStart(2, '0')}`.toUpperCase();
}

/** The colour without its alpha part: fully opaque. */
function opaque(color: string): string {
  const m = COLOR_RE.exec(color);
  return m ? `#${m[1]}`.toUpperCase() : color;
}

/**
 * The surfaces a text on `background` can end up on: over the page, and over black or white, the two worst
 * things a section behind a translucent bar can be. An opaque background has just one.
 */
function surfacesOf(background: string, page: string): string[] {
  const list = [solidOver(background, page)];
  if (!/^#[0-9a-f]{6}$/i.test(background)) list.push(solidOver(background, '#000000'), solidOver(background, '#FFFFFF'));
  return list;
}

const worstContrast = (ink: string, surfaces: readonly string[]) => Math.min(...surfaces.map((s) => contrastRatio(ink, s)));

/** Black or white text, whichever reads better on the weakest of `surfaces`. */
function readableOnAll(surfaces: readonly string[]): string {
  const candidates = [...new Set(surfaces.map(readableOn))];
  return candidates.reduce((best, c) => (worstContrast(c, surfaces) > worstContrast(best, surfaces) ? c : best));
}

/** The background, or one that every chosen ink can be read on (the page first); the page when none can. */
function backgroundFor(chosen: string | undefined, inks: ReadonlyArray<string | undefined>, page: string): string {
  if (chosen) return chosen;
  const readable = (bg: string) => inks.every((ink) => ink === undefined || contrastRatio(ink, bg) >= MIN_BODY_CONTRAST);
  return [page, '#FFFFFF', '#000000'].find(readable) ?? page;
}

/** The theme's primary colour when it can be read on every surface, else black or white. */
function accentOn(surfaces: readonly string[], primary: string): string {
  return worstContrast(primary, surfaces) >= MIN_BODY_CONTRAST ? primary : readableOnAll(surfaces);
}

/**
 * Colours of the bar. What the author set is kept, except a background that is too see-through: that is drawn
 * with at least `MIN_BAR_ALPHA`, so the section behind it cannot spoil the text. What is missing is derived to
 * reach at least 4.5:1 on the page and on the worst section behind the bar; a mid-tone background that no
 * ink can manage that on at 0.85 is drawn fully opaque instead.
 */
export function navColors(
  el: Pick<NormalizedBlockElement, 'navTextColor' | 'navActiveColor' | 'navBgColor'>,
  theme: NavTheme,
): { text: string; active: string; background: string } {
  const chosen = backgroundFor(el.navBgColor, [el.navTextColor, el.navActiveColor], theme.backgroundColor);
  const build = (background: string) => {
    const surfaces = surfacesOf(background, theme.backgroundColor);
    return {
      text: el.navTextColor ?? readableOnAll(surfaces),
      active: el.navActiveColor ?? accentOn(surfaces, theme.primaryColor),
      background,
      surfaces,
    };
  };
  let out = build(withMinAlpha(chosen));
  if (el.navTextColor === undefined && worstContrast(out.text, out.surfaces) < MIN_BODY_CONTRAST) out = build(opaque(chosen));
  return { text: out.text, active: out.active, background: out.background };
}

/**
 * Colours of a `musicToggle`, derived like `navColors`. With `musicShape: 'none'` no background is drawn, so
 * the icon sits straight on the section: an icon colour the author left empty is derived from the page colour
 * only (the section behind is unknown), and one the author set is never changed.
 */
export function musicToggleColors(
  el: Pick<NormalizedBlockElement, 'musicIconColor' | 'musicBgColor' | 'musicShape'>,
  theme: NavTheme,
): { icon: string; background: string } {
  const chosen = backgroundFor(el.musicBgColor, [el.musicIconColor], theme.backgroundColor);
  const build = (background: string) => {
    const surfaces = el.musicShape === 'none' ? [theme.backgroundColor] : surfacesOf(background, theme.backgroundColor);
    return { icon: el.musicIconColor ?? accentOn(surfaces, theme.primaryColor), background, surfaces };
  };
  let out = build(withMinAlpha(chosen));
  if (el.musicIconColor === undefined && worstContrast(out.icon, out.surfaces) < MIN_BODY_CONTRAST) out = build(opaque(chosen));
  return { icon: out.icon, background: out.background };
}

/** Where a block sits in the viewport, from `getBoundingClientRect`. */
export interface BlockBand {
  id: string;
  top: number;
  bottom: number;
}

/** Share of the viewport height, from the top, where the reading line sits. */
export const NAV_REFERENCE_LINE = 0.4;

/**
 * The section the menu lights up: the one crossing the reading line (40% down the viewport), else the last
 * one above it. At the very end of the page it is `lastId` (the menu's last item): a short last section
 * could never reach the line. Null before the first section.
 */
export function activeBlockAt(
  bands: readonly BlockBand[],
  viewportHeight: number,
  { atBottom, lastId }: { atBottom: boolean; lastId: string | null },
): string | null {
  if (atBottom && lastId !== null) return lastId;
  const line = viewportHeight * NAV_REFERENCE_LINE;
  let active: string | null = null;
  for (const band of bands) {
    if (band.top <= line) active = band.id;
    if (band.top <= line && line < band.bottom) return band.id;
  }
  return active;
}

/**
 * Whether a `musicToggle` is on screen for guests right now, so the built-in button can step aside. Not shown:
 * `hidden`, in a hidden block (the studio preview still draws those), inline on the cover (it leaves with
 * it) or in a popup, and in `hiddenElementIds` (a `startHidden` one nobody revealed yet, or one toggled off).
 * The audio stays mounted (`needsEarlyAudio`), so the button can come and go while the music plays.
 */
export function hasShownMusicToggle(
  blocks: readonly NormalizedBlock[],
  hiddenElementIds: ReadonlySet<string>,
  isPreview: boolean,
): boolean {
  return blocks.some(
    (b) =>
      b.kind !== 'popup' &&
      (isPreview || !b.hidden) &&
      b.elements.some(
        (el) =>
          el.kind === 'musicToggle' &&
          !el.hidden &&
          !hiddenElementIds.has(el.id) &&
          (b.kind !== 'cover' || isFixedLayerElement(el)),
      ),
  );
}
