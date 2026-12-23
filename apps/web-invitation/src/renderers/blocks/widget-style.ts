import type { CSSProperties } from 'react';
import type { NormalizedWidgetStyle } from '../../utils/config-normalizer';

/** Ranges of the Fase E2 widget style numbers. Same as the API DTO and the studio. */
export const WIDGET_STYLE_LIMITS = {
  borderWidth: { min: 0, max: 20 },
  cornerRadius: { min: 0, max: 80 },
} as const;

const WHITE = '#FFFFFF';
/** Pure black, not #1A1A1A: only black keeps at least 4.5:1 for every colour (a near-black falls to 4.2 on mid-tones such as red). */
const DARK_LABEL = '#000000';

/** WCAG 2.x minimum contrast for body text. */
export const MIN_BODY_CONTRAST = 4.5;

/** Where a widget sits: a dark or light template, and its page colour when that is a plain `#RRGGBB`. */
export interface WidgetStyleContext {
  dark: boolean;
  pageBackground?: string;
}

/** Surface of the royal-velvet QRIS card (a dark gradient). Used to check a custom text colour against it. */
const QRIS_SURFACE = '#2C0D16';
/** Assumed card surface of a dark template when the page colour is not a plain hex. */
const DARK_FALLBACK_SURFACE = '#18181B';

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_RE = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

function parseHex(hex: string): Rgba | null {
  const m = HEX_RE.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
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

/** WCAG 2.x contrast ratio (1 to 21) of two `#RRGGBB` colours. An alpha part is ignored: composite with `solidOver` first. */
export function contrastRatio(a: string, b: string): number {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return 1;
  const la = luminance(ca);
  const lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Label colour for text on the given colour: white or black, whichever has the higher WCAG contrast.
 * (A brightness cut-off picked white on mid-tones such as #B8860B at 3.25:1 where dark gives 5.35:1.)
 */
export function readableOn(hex: string): typeof DARK_LABEL | typeof WHITE {
  return contrastRatio(hex, DARK_LABEL) > contrastRatio(hex, WHITE) ? DARK_LABEL : WHITE;
}

/** Composites a `#RRGGBB` or `#RRGGBBAA` colour over an opaque `#RRGGBB` base and returns `#RRGGBB`. */
export function solidOver(color: string, base: string): string {
  const fg = parseHex(color);
  const bg = parseHex(base);
  if (!fg || !bg) return base;
  const mix = (f: number, b: number) => f * fg.a + b * (1 - fg.a);
  return toHex(mix(fg.r, bg.r), mix(fg.g, bg.g), mix(fg.b, bg.b));
}

/** Moves `from` a fraction `t` (0 to 1) towards `to`; both `#RRGGBB`. */
function mixHex(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a || !b) return from;
  return toHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

/** Colour the cards sit on when no widget background is set: the page on a dark template, white on a light one. */
function surfaceOf(ctx: WidgetStyleContext): string {
  if (!ctx.dark) return WHITE;
  return ctx.pageBackground !== undefined && /^#[0-9a-f]{6}$/i.test(ctx.pageBackground)
    ? ctx.pageBackground
    : DARK_FALLBACK_SURFACE;
}

/**
 * Fills in the missing half of a text/background pair so body text always has at least 4.5:1:
 * - background set, no text: the text becomes `readableOn` the background (over the page when it has alpha);
 * - text set, no background: when the text is too weak on the template's own surface, the cards get a
 *   neutral background (`readableOn` the text).
 * A pair the admin sets in full is never changed. Idempotent.
 */
export function resolveWidgetStyle(ws: NormalizedWidgetStyle, ctx: WidgetStyleContext): NormalizedWidgetStyle {
  const { textColor, backgroundColor } = ws;
  if (backgroundColor !== undefined) {
    if (textColor !== undefined) return ws;
    return { ...ws, textColor: readableOn(solidOver(backgroundColor, surfaceOf(ctx))) };
  }
  if (textColor !== undefined && contrastRatio(textColor, surfaceOf(ctx)) < MIN_BODY_CONTRAST) {
    return { ...ws, backgroundColor: readableOn(textColor) };
  }
  return ws;
}

/**
 * Class names and CSS variables of the wrapper around a styled widget. Only fields that are set add a class
 * and variables; `widget-style.css` maps them onto each widget's own classes. `fontClass` is the next/font
 * class of `fontFamily` (a class, not a family name, so it cannot be a variable).
 *
 * With `ctx` the style is first completed by `resolveWidgetStyle`, so a widget never gets one custom colour
 * mixed with a theme colour it cannot be read on. Derived variables:
 * - `--gt-ws-on-text`: label colour on the text colour (selected RSVP choice);
 * - `--gt-ws-on-accent`: label colour on the accent (buttons and badges);
 * - `--gt-ws-field-bg` / `--gt-ws-field-text`: opaque field and avatar colours on the card background;
 * - `--gt-ws-qris-bg`: neutral QRIS card background, only when the text cannot be read on the velvet card.
 */
export function widgetStyleProps(
  input: NormalizedWidgetStyle,
  fontClass: string,
  ctx?: WidgetStyleContext,
): { className: string; style: CSSProperties } {
  const ws = ctx ? resolveWidgetStyle(input, ctx) : input;
  const classes = ['gt-ws'];
  const vars: Record<string, string> = {};
  if (ws.textColor !== undefined) {
    classes.push('gt-ws--text');
    vars['--gt-ws-text'] = ws.textColor;
    vars['--gt-ws-on-text'] = readableOn(ws.textColor);
    if (ws.backgroundColor === undefined && contrastRatio(ws.textColor, QRIS_SURFACE) < MIN_BODY_CONTRAST) {
      vars['--gt-ws-qris-bg'] = readableOn(ws.textColor);
    }
  }
  if (ws.accentColor !== undefined) {
    classes.push('gt-ws--accent');
    vars['--gt-ws-accent'] = ws.accentColor;
    vars['--gt-ws-on-accent'] = readableOn(ws.accentColor);
  }
  if (ws.backgroundColor !== undefined) {
    classes.push('gt-ws--bg');
    vars['--gt-ws-bg'] = ws.backgroundColor;
    const card = solidOver(ws.backgroundColor, ctx ? surfaceOf(ctx) : WHITE);
    const field = mixHex(card, readableOn(card), 0.06);
    vars['--gt-ws-field-bg'] = field;
    vars['--gt-ws-field-text'] = readableOn(field);
  }
  if (ws.borderColor !== undefined) {
    classes.push('gt-ws--border-color');
    vars['--gt-ws-border-color'] = ws.borderColor;
  }
  if (ws.borderWidthPx !== undefined) {
    classes.push('gt-ws--border-width');
    vars['--gt-ws-border-width'] = `${ws.borderWidthPx}px`;
  }
  if (ws.cornerRadiusPx !== undefined) {
    classes.push('gt-ws--radius');
    vars['--gt-ws-radius'] = `${ws.cornerRadiusPx}px`;
  }
  if (ws.fontFamily !== undefined) {
    classes.push('gt-ws--font');
    if (fontClass) classes.push(fontClass);
  }
  return { className: classes.join(' '), style: vars as CSSProperties };
}
