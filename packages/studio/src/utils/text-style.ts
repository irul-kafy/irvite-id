import type { CanvasElement } from './template-studio-model';

/** Text style fields of Fase E1. Same list and ranges as the API DTO and the invitation normalizer. */
export const TEXT_STYLE_FIELDS = [
  'letterSpacingPx',
  'lineHeight',
  'textTransform',
  'textDecoration',
  'textShadowColor',
  'textShadowX',
  'textShadowY',
  'textShadowBlur',
] as const;

export const TEXT_STYLE_LIMITS = {
  letterSpacing: { min: -5, max: 40, step: 0.5, def: 0 },
  lineHeight: { min: 0.8, max: 3, step: 0.05, def: 1.35 },
  shadowOffset: { min: -50, max: 50, step: 1 },
  shadowBlur: { min: 0, max: 80, step: 1 },
} as const;

export const TEXT_SHADOW_DEFAULT = {
  textShadowColor: '#00000059',
  textShadowX: 0,
  textShadowY: 2,
  textShadowBlur: 8,
} as const;

export const TEXT_TRANSFORMS = ['none', 'uppercase', 'lowercase', 'capitalize'] as const;
export const TEXT_DECORATIONS = ['none', 'underline', 'line-through'] as const;

const SHADOW_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;

export function fontSizeRange(revision: 1 | 2): { min: number; max: number } {
  return revision === 2 ? { min: 8, max: 160 } : { min: 10, max: 72 };
}

/** True when a preset text effect (anything but none) is set; it silences the custom shadow. */
export function hasActiveTextEffect(el: Pick<CanvasElement, 'textEffect'>): boolean {
  return el.textEffect !== undefined && el.textEffect !== 'none';
}

const inRange = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Validation messages (Indonesian) for the text style fields and the font size of one element. */
export function textStyleErrors(el: CanvasElement, revision: 1 | 2): string[] {
  const errors: string[] = [];
  const label = el.label;
  if (el.kind !== 'text') {
    if (TEXT_STYLE_FIELDS.some((k) => el[k] !== undefined)) {
      errors.push(`Elemen "${label}" memakai pengaturan teks padahal bukan teks`);
    }
  } else {
    if (revision !== 2 && TEXT_STYLE_FIELDS.some((k) => el[k] !== undefined)) {
      errors.push(`Pengaturan teks lanjutan pada "${el.label}" hanya untuk template revisi 2`);
    }
    const { letterSpacing, lineHeight, shadowOffset, shadowBlur } = TEXT_STYLE_LIMITS;
    if (el.letterSpacingPx !== undefined && !inRange(el.letterSpacingPx, letterSpacing.min, letterSpacing.max)) {
      errors.push(`Jarak huruf pada "${label}" harus -5–40 px`);
    }
    if (el.lineHeight !== undefined && !inRange(el.lineHeight, lineHeight.min, lineHeight.max)) {
      errors.push(`Tinggi baris pada "${label}" harus 0,8–3`);
    }
    if (el.textTransform !== undefined && !(TEXT_TRANSFORMS as readonly unknown[]).includes(el.textTransform)) {
      errors.push(`Huruf pada "${label}" tidak valid`);
    }
    if (el.textDecoration !== undefined && !(TEXT_DECORATIONS as readonly unknown[]).includes(el.textDecoration)) {
      errors.push(`Garis pada "${label}" tidak valid`);
    }
    if (el.textShadowColor !== undefined && !(typeof el.textShadowColor === 'string' && SHADOW_COLOR_PATTERN.test(el.textShadowColor))) {
      errors.push(`Warna bayangan pada "${label}" tidak valid`);
    }
    if (el.textShadowX !== undefined && !inRange(el.textShadowX, shadowOffset.min, shadowOffset.max)) {
      errors.push(`Geser mendatar bayangan pada "${label}" harus -50–50 px`);
    }
    if (el.textShadowY !== undefined && !inRange(el.textShadowY, shadowOffset.min, shadowOffset.max)) {
      errors.push(`Geser tegak bayangan pada "${label}" harus -50–50 px`);
    }
    if (el.textShadowBlur !== undefined && !inRange(el.textShadowBlur, shadowBlur.min, shadowBlur.max)) {
      errors.push(`Blur bayangan pada "${label}" harus 0–80 px`);
    }
  }
  if (el.fontSizePx !== undefined) {
    const { min, max } = fontSizeRange(revision);
    if (!inRange(el.fontSizePx, min, max)) {
      errors.push(`Ukuran teks pada "${label}" harus ${min}–${max} px`);
    }
  }
  return errors;
}

/** Splits `#RRGGBB[AA]` into its RGB part and the alpha as a 0..100 percentage (100 when absent). */
export function splitHexAlpha(hex: string): { rgb: string; alphaPct: number } {
  const rgb = hex.slice(0, 7);
  if (hex.length === 9) {
    const a = parseInt(hex.slice(7, 9), 16);
    if (Number.isFinite(a)) return { rgb, alphaPct: Math.round((a * 100) / 255) };
  }
  return { rgb, alphaPct: 100 };
}

/** `#RRGGBB` at 100 %, otherwise `#RRGGBBAA` (uppercase). */
export function joinHexAlpha(rgb: string, alphaPct: number): string {
  const base = rgb.slice(0, 7).toUpperCase();
  const pct = Math.min(100, Math.max(0, alphaPct));
  if (pct >= 100) return base;
  const byte = Math.round((pct * 255) / 100).toString(16).toUpperCase().padStart(2, '0');
  return `${base}${byte}`;
}
