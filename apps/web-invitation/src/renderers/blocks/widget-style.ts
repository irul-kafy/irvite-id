import type { CSSProperties } from 'react';
import type { NormalizedWidgetStyle } from '../../utils/config-normalizer';

/** Ranges of the Fase E2 widget style numbers. Same as the API DTO and the studio. */
export const WIDGET_STYLE_LIMITS = {
  borderWidth: { min: 0, max: 20 },
  cornerRadius: { min: 0, max: 80 },
} as const;

/** Same luminance cut-off as `isDarkColor` in the generic theme. */
const DARK_BELOW = 140;

/** Text colour that stays readable on the given `#RRGGBB` accent: dark on light accents, white on dark ones. */
export function readableOn(hex: string): '#1A1A1A' | '#FFFFFF' {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b >= DARK_BELOW ? '#1A1A1A' : '#FFFFFF';
}

/**
 * Class names and CSS variables of the wrapper around a styled widget. Only fields that are set add a class
 * and variables; `widget-style.css` maps them onto each widget's own classes. `fontClass` is the next/font
 * class of `fontFamily` (a class, not a family name, so it cannot be a variable).
 */
export function widgetStyleProps(
  ws: NormalizedWidgetStyle,
  fontClass: string,
): { className: string; style: CSSProperties } {
  const classes = ['gt-ws'];
  const vars: Record<string, string> = {};
  if (ws.textColor !== undefined) {
    classes.push('gt-ws--text');
    vars['--gt-ws-text'] = ws.textColor;
  }
  if (ws.accentColor !== undefined) {
    classes.push('gt-ws--accent');
    vars['--gt-ws-accent'] = ws.accentColor;
    vars['--gt-ws-on-accent'] = readableOn(ws.accentColor);
  }
  if (ws.backgroundColor !== undefined) {
    classes.push('gt-ws--bg');
    vars['--gt-ws-bg'] = ws.backgroundColor;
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
