import type { CSSProperties } from 'react';
import type { NormalizedCanvasElement } from '../../utils/config-normalizer';

type TextStyleSource = Partial<
  Pick<
    NormalizedCanvasElement,
    | 'letterSpacingPx'
    | 'lineHeight'
    | 'textTransform'
    | 'textDecoration'
    | 'textShadowColor'
    | 'textShadowX'
    | 'textShadowY'
    | 'textShadowBlur'
    | 'textEffect'
  >
>;

/** Same defaults as the studio inspector when the shadow toggle is turned on. */
export const TEXT_SHADOW_DEFAULT = {
  textShadowColor: '#00000059',
  textShadowX: 0,
  textShadowY: 2,
  textShadowBlur: 8,
} as const;

export const TEXT_STYLE_LIMITS = {
  letterSpacing: { min: -5, max: 40 },
  lineHeight: { min: 0.8, max: 3 },
  shadowOffset: { min: -50, max: 50 },
  shadowBlur: { min: 0, max: 80 },
} as const;

/** Text font size range: revision 2 allows 8-160 px, revision 1 stays 10-72 px. */
export function fontSizeLimits(revision: 1 | 2): { min: number; max: number } {
  return revision === 2 ? { min: 8, max: 160 } : { min: 10, max: 72 };
}

/** Whole-px font size clamped to the revision range. */
export function clampFontSize(px: number, revision: 1 | 2): number {
  const { min, max } = fontSizeLimits(revision);
  return Math.min(max, Math.max(min, Math.round(px)));
}

const WEIGHT_NUMBERS: Record<string, number> = { medium: 500, semibold: 600 };

/**
 * font-weight value for a text element. Revision 2 maps "medium" and "semibold" to numbers
 * because they are not valid CSS keywords; "normal" and "bold" are valid and stay as stored,
 * so existing output is unchanged. Revision 1 stays as stored.
 */
export function fontWeightCss(weight: string | undefined, revision: 1 | 2): string | number | undefined {
  if (revision !== 2) return weight;
  return weight === undefined ? undefined : (WEIGHT_NUMBERS[weight] ?? weight);
}

const HEX_COLOR = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;

/**
 * Inline CSS for the Fase E1 text style fields. Only keys that apply are returned,
 * so an element without the fields adds nothing to the markup. Revision 1 ignores them.
 */
export function textStyleCss(el: TextStyleSource, revision: 1 | 2): CSSProperties {
  if (revision !== 2) return {};
  const css: CSSProperties = {};
  if (el.letterSpacingPx !== undefined) css.letterSpacing = `${el.letterSpacingPx}px`;
  if (el.lineHeight !== undefined) css.lineHeight = el.lineHeight;
  if (el.textTransform !== undefined && el.textTransform !== 'none') css.textTransform = el.textTransform;
  if (el.textDecoration !== undefined && el.textDecoration !== 'none') css.textDecoration = el.textDecoration;
  const presetEffect = el.textEffect !== undefined && el.textEffect !== 'none';
  if (!presetEffect && el.textShadowColor && HEX_COLOR.test(el.textShadowColor)) {
    const x = el.textShadowX ?? TEXT_SHADOW_DEFAULT.textShadowX;
    const y = el.textShadowY ?? TEXT_SHADOW_DEFAULT.textShadowY;
    const blur = el.textShadowBlur ?? TEXT_SHADOW_DEFAULT.textShadowBlur;
    css.textShadow = `${x}px ${y}px ${blur}px ${el.textShadowColor}`;
  }
  return css;
}
