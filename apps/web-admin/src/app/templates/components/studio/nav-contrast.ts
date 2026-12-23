import type { CanvasElement } from '../../utils/template-studio-model';

/**
 * Mirror of the renderer's menu colour rules (apps/web-invitation/src/renderers/blocks/nav-model.ts and
 * widget-style.ts). Keep both in step: the inspector warns about exactly what the guest will see.
 */

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const MIN_BODY_CONTRAST = 4.5;
/** Least opaque the bar may be drawn. The author's value is stored as is; only the renderer lifts it. */
export const MIN_BAR_ALPHA = 0.85;
/** The "Kekuatan latar" percentage below which the renderer lifts the background. */
export const MIN_BAR_ALPHA_PCT = Math.round(MIN_BAR_ALPHA * 100);

const HEX_RE = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const PLAIN_HEX_RE = /^#[0-9a-f]{6}$/i;

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseHex(hex: string): Rgba | null {
  const m = HEX_RE.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

function luminance(c: Rgba): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** WCAG 2.x contrast ratio (1 to 21) of two `#RRGGBB` colours. An alpha part is ignored. */
export function contrastRatio(a: string, b: string): number {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return 1;
  const la = luminance(ca);
  const lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** White or black, whichever reads better on `hex`. */
function readableOn(hex: string): string {
  return contrastRatio(hex, BLACK) > contrastRatio(hex, WHITE) ? BLACK : WHITE;
}

/** Composites `#RRGGBB` or `#RRGGBBAA` over an opaque `#RRGGBB` base. */
function solidOver(color: string, base: string): string {
  const fg = parseHex(color);
  const bg = parseHex(base);
  if (!fg || !bg) return base;
  const mix = (f: number, b: number) => f * fg.a + b * (1 - fg.a);
  return toHex(mix(fg.r, bg.r), mix(fg.g, bg.g), mix(fg.b, bg.b));
}

/** `#RRGGBB` or `#RRGGBBAA` with its alpha raised to at least `MIN_BAR_ALPHA`; anything else is returned as is. */
export function withMinAlpha(color: string): string {
  const m = HEX_RE.exec(color);
  if (!m || !m[2]) return color;
  const alpha = parseInt(m[2], 16);
  const floor = Math.ceil(MIN_BAR_ALPHA * 255);
  return alpha >= floor ? color : `#${m[1]}${floor.toString(16).padStart(2, '0')}`.toUpperCase();
}

function opaque(color: string): string {
  const m = HEX_RE.exec(color);
  return m ? `#${m[1]}`.toUpperCase() : color;
}

/** The surfaces a text on `background` can end up on: over the page, black and white. An opaque one has just one. */
function surfacesOf(background: string, page: string): string[] {
  const list = [solidOver(background, page)];
  if (!PLAIN_HEX_RE.test(background)) list.push(solidOver(background, BLACK), solidOver(background, WHITE));
  return list;
}

const worstContrast = (ink: string, surfaces: readonly string[]) =>
  Math.min(...surfaces.map((s) => contrastRatio(ink, s)));

function readableOnAll(surfaces: readonly string[]): string {
  const candidates = [...new Set(surfaces.map(readableOn))];
  return candidates.reduce((best, c) => (worstContrast(c, surfaces) > worstContrast(best, surfaces) ? c : best));
}

function backgroundFor(chosen: string | undefined, inks: ReadonlyArray<string | undefined>, page: string): string {
  if (chosen) return chosen;
  const readable = (bg: string) => inks.every((ink) => ink === undefined || contrastRatio(ink, bg) >= MIN_BODY_CONTRAST);
  return [page, WHITE, BLACK].find(readable) ?? page;
}

function accentOn(surfaces: readonly string[], primary: string): string {
  return worstContrast(primary, surfaces) >= MIN_BODY_CONTRAST ? primary : readableOnAll(surfaces);
}

export interface NavTheme {
  primaryColor: string;
  backgroundColor: string;
}

export interface NavDrawnColors {
  text: string;
  active: string;
  background: string;
  /** What the bar can sit on: the colours its text has to be readable on. */
  surfaces: string[];
}

/** Colours the renderer draws the menu bar with. */
export function navColors(
  el: Pick<CanvasElement, 'navTextColor' | 'navActiveColor' | 'navBgColor'>,
  theme: NavTheme,
): NavDrawnColors {
  const page = PLAIN_HEX_RE.test(theme.backgroundColor) ? theme.backgroundColor : WHITE;
  const chosen = backgroundFor(el.navBgColor, [el.navTextColor, el.navActiveColor], page);
  const build = (background: string): NavDrawnColors => {
    const surfaces = surfacesOf(background, page);
    return {
      text: el.navTextColor ?? readableOnAll(surfaces),
      active: el.navActiveColor ?? accentOn(surfaces, theme.primaryColor),
      background,
      surfaces,
    };
  };
  let out = build(withMinAlpha(chosen));
  if (el.navTextColor === undefined && worstContrast(out.text, out.surfaces) < MIN_BODY_CONTRAST) out = build(opaque(chosen));
  return out;
}

/**
 * True when an author-set menu text or active colour is below 4.5:1 on the bar as the renderer draws it
 * (background alpha lifted to at least 0.85, checked over the page, black and white). Colours the author
 * left empty are derived by the renderer and never warn.
 */
export function weakNavContrast(
  el: Pick<CanvasElement, 'navTextColor' | 'navActiveColor' | 'navBgColor'>,
  theme: NavTheme,
): boolean {
  if (el.navTextColor === undefined && el.navActiveColor === undefined) return false;
  const drawn = navColors(el, theme);
  if (el.navTextColor !== undefined && worstContrast(el.navTextColor, drawn.surfaces) < MIN_BODY_CONTRAST) return true;
  if (el.navActiveColor !== undefined && worstContrast(el.navActiveColor, drawn.surfaces) < MIN_BODY_CONTRAST) return true;
  return false;
}

/** Shown under "Kekuatan latar" when the stored value is lower than the renderer's floor. */
export const BAR_ALPHA_HINT = 'Latar dipaksa minimal 85% supaya teks tetap terbaca';
