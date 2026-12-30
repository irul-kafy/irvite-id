import type { CanvasElement, WidgetStyle } from './template-studio-model';
import { STUDIO_FONT_FAMILY_VALUES } from './studio-fonts';

/** Ranges of the Fase E2 widget style numbers. Same as the API DTO and the invitation normalizer. */
export const WIDGET_STYLE_LIMITS = {
  borderWidth: { min: 0, max: 20, step: 1 },
  cornerRadius: { min: 0, max: 80, step: 1 },
} as const;

const SOLID_COLOR = /^#[0-9A-Fa-f]{6}$/;
const COLOR_WITH_ALPHA = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;
const WIDGET_FONTS: readonly unknown[] = STUDIO_FONT_FAMILY_VALUES;

/** True for a data widget that can carry a widgetStyle (everything but the gallery; legacy rsvpQr counts as rsvp). */
export function isStyleableWidget(el: Pick<CanvasElement, 'kind' | 'widgetKey'>): boolean {
  return el.kind === 'widget' && el.widgetKey !== undefined && el.widgetKey !== 'gallery';
}

const inRange = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

const isColor = (v: unknown, pattern: RegExp): boolean => typeof v === 'string' && pattern.test(v);

/** Validation messages (Indonesian) for the widget style of one element. Same checks and order as the API. */
export function widgetStyleErrors(el: CanvasElement, revision: 1 | 2): string[] {
  const ws: unknown = el.widgetStyle;
  if (ws === undefined) return [];
  const label = el.label;
  if (revision !== 2) return [`Gaya widget pada "${label}" hanya untuk template revisi 2`];
  if (!isStyleableWidget(el)) return [`Elemen "${label}" tidak bisa memakai gaya widget`];
  if (ws === null || typeof ws !== 'object' || Array.isArray(ws)) return [`Gaya widget pada "${label}" tidak valid`];
  const style = ws as WidgetStyle;
  const errors: string[] = [];
  if (style.textColor !== undefined && !isColor(style.textColor, SOLID_COLOR)) {
    errors.push(`Warna teks widget pada "${label}" tidak valid`);
  }
  if (style.accentColor !== undefined && !isColor(style.accentColor, SOLID_COLOR)) {
    errors.push(`Warna aksen widget pada "${label}" tidak valid`);
  }
  if (style.backgroundColor !== undefined && !isColor(style.backgroundColor, COLOR_WITH_ALPHA)) {
    errors.push(`Warna latar widget pada "${label}" tidak valid`);
  }
  if (style.borderColor !== undefined && !isColor(style.borderColor, COLOR_WITH_ALPHA)) {
    errors.push(`Warna garis widget pada "${label}" tidak valid`);
  }
  const { borderWidth, cornerRadius } = WIDGET_STYLE_LIMITS;
  if (style.borderWidthPx !== undefined && !inRange(style.borderWidthPx, borderWidth.min, borderWidth.max)) {
    errors.push(`Tebal garis widget pada "${label}" harus 0–20 px`);
  }
  if (style.cornerRadiusPx !== undefined && !inRange(style.cornerRadiusPx, cornerRadius.min, cornerRadius.max)) {
    errors.push(`Sudut widget pada "${label}" harus 0–80 px`);
  }
  if (style.fontFamily !== undefined && !WIDGET_FONTS.includes(style.fontFamily)) {
    errors.push(`Font widget pada "${label}" tidak valid`);
  }
  return errors;
}

/**
 * Merges a patch into the current widget style as a new object. Keys set to `undefined` are removed, and
 * `undefined` is returned when nothing is left, so the last option turned off removes the whole widgetStyle.
 */
export function patchWidgetStyle(current: WidgetStyle | undefined, patch: Partial<WidgetStyle>): WidgetStyle | undefined {
  const merged: Record<string, unknown> = { ...current, ...patch };
  for (const key of Object.keys(merged)) {
    if (merged[key] === undefined) delete merged[key];
  }
  return Object.keys(merged).length > 0 ? (merged as WidgetStyle) : undefined;
}
