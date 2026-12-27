/**
 * Built-in IRVITE ornament library for the studio (Fase C2).
 *
 * The SVGs live only in web-invitation `public/ornaments/library/`; web-admin cannot import
 * from that app, so this is a copy of its manifest.json (ornament-library.test.ts keeps it
 * equal). Picker thumbnails load the SVGs from the invitation origin, the same origin the
 * studio preview iframe uses (web-invitation sends CORS headers for that folder).
 * Pure: no DOM.
 */
import type { CSSProperties } from 'react';

export type OrnamentLibraryCategory = 'bunga' | 'daun' | 'garis' | 'bingkai' | 'ikon';

export type OrnamentLibraryItem = {
  key: string;
  label: string;
  category: OrnamentLibraryCategory;
  width: number;
  height: number;
};

/** Same rule as the API DTO, config-validator and the web-invitation normalizer. */
export const ORNAMENT_LIBRARY_KEY_PATTERN = /^[a-z0-9-]{1,60}$/;

export const ORNAMENT_LIBRARY: readonly OrnamentLibraryItem[] = [
  { key: 'bunga-kelopak', label: 'Kelopak Mekar', category: 'bunga', width: 100, height: 100 },
  { key: 'bunga-mawar', label: 'Mawar', category: 'bunga', width: 100, height: 100 },
  { key: 'bunga-mekar', label: 'Bunga Mekar', category: 'bunga', width: 100, height: 100 },
  { key: 'bunga-melati', label: 'Melati', category: 'bunga', width: 120, height: 104 },
  { key: 'bunga-ranting', label: 'Ranting Bunga', category: 'bunga', width: 80, height: 140 },
  { key: 'bunga-sudut', label: 'Rangkaian Sudut', category: 'bunga', width: 140, height: 140 },
  { key: 'bunga-teratai', label: 'Teratai', category: 'bunga', width: 120, height: 82 },
  { key: 'bunga-untaian', label: 'Untaian Bunga', category: 'bunga', width: 200, height: 78 },
  { key: 'daun-laurel', label: 'Setengah Karangan Laurel', category: 'daun', width: 150, height: 110 },
  { key: 'daun-pakis', label: 'Daun Pakis', category: 'daun', width: 76, height: 150 },
  { key: 'daun-ranting', label: 'Ranting Daun', category: 'daun', width: 80, height: 160 },
  { key: 'daun-sepasang', label: 'Sepasang Daun', category: 'daun', width: 100, height: 90 },
  { key: 'daun-tunggal', label: 'Daun Tunggal', category: 'daun', width: 60, height: 104 },
  { key: 'daun-zaitun', label: 'Ranting Zaitun', category: 'daun', width: 80, height: 150 },
  { key: 'garis-berlian', label: 'Garis Berlian', category: 'garis', width: 240, height: 40 },
  { key: 'garis-gelombang', label: 'Garis Gelombang', category: 'garis', width: 240, height: 30 },
  { key: 'garis-gulungan', label: 'Garis Gulungan', category: 'garis', width: 240, height: 44 },
  { key: 'garis-lengkung', label: 'Garis Lengkung', category: 'garis', width: 240, height: 40 },
  { key: 'garis-simpul', label: 'Garis Simpul', category: 'garis', width: 240, height: 40 },
  { key: 'garis-titik', label: 'Garis Titik', category: 'garis', width: 240, height: 30 },
  { key: 'bingkai-ganda', label: 'Bingkai Ganda', category: 'bingkai', width: 200, height: 140 },
  { key: 'bingkai-karangan', label: 'Karangan Bulat', category: 'bingkai', width: 200, height: 200 },
  { key: 'bingkai-lengkung', label: 'Bingkai Lengkung', category: 'bingkai', width: 160, height: 220 },
  { key: 'bingkai-oval', label: 'Bingkai Oval Bunga', category: 'bingkai', width: 200, height: 250 },
  { key: 'bingkai-sudut', label: 'Sudut Ornamen', category: 'bingkai', width: 140, height: 140 },
  { key: 'ikon-amplop', label: 'Amplop', category: 'ikon', width: 120, height: 88 },
  { key: 'ikon-cincin', label: 'Cincin', category: 'ikon', width: 108, height: 78 },
  { key: 'ikon-hati', label: 'Hati', category: 'ikon', width: 100, height: 90 },
  { key: 'ikon-kalender', label: 'Kalender', category: 'ikon', width: 100, height: 100 },
  { key: 'ikon-lokasi', label: 'Lokasi', category: 'ikon', width: 80, height: 110 },
];

export const ORNAMENT_CATEGORIES: readonly { key: OrnamentLibraryCategory; label: string }[] = [
  { key: 'bunga', label: 'Bunga' },
  { key: 'daun', label: 'Daun' },
  { key: 'garis', label: 'Garis' },
  { key: 'bingkai', label: 'Bingkai' },
  { key: 'ikon', label: 'Ikon' },
];

const BY_KEY: ReadonlyMap<string, OrnamentLibraryItem> = new Map(ORNAMENT_LIBRARY.map((item) => [item.key, item]));

export function ornamentLibraryItem(key: string): OrnamentLibraryItem | undefined {
  return BY_KEY.get(key);
}

/** Known library key (well-formed and in the manifest). */
export function isKnownOrnamentLibraryKey(value: unknown): value is string {
  return typeof value === 'string' && ORNAMENT_LIBRARY_KEY_PATTERN.test(value) && BY_KEY.has(value);
}

export function ornamentsInCategory(category: OrnamentLibraryCategory): OrnamentLibraryItem[] {
  return ORNAMENT_LIBRARY.filter((item) => item.category === category);
}

/** Absolute SVG URL on the invitation origin (no trailing slash). */
export function ornamentLibraryUrl(invitationOrigin: string, key: string): string {
  return `${invitationOrigin.replace(/\/+$/, '')}/ornaments/library/${key}.svg`;
}

/** Same mask as the renderer's, with the SVG loaded from the invitation origin. */
export function ornamentMaskStyle(item: OrnamentLibraryItem, color: string, invitationOrigin: string): CSSProperties {
  const url = `url("${ornamentLibraryUrl(invitationOrigin, item.key)}")`;
  return {
    display: 'block',
    width: '100%',
    aspectRatio: `${item.width} / ${item.height}`,
    backgroundColor: color,
    maskImage: url,
    WebkitMaskImage: url,
    maskSize: 'contain',
    WebkitMaskSize: 'contain',
    maskPosition: 'center',
    WebkitMaskPosition: 'center',
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
  };
}

/** Studio ink (--sx-ink): picker thumbnails use it when the theme colour would vanish on the white tile. */
export const ORNAMENT_THUMB_INK = '#1c2420';
/** Below this WCAG contrast ratio against white, a thumbnail is drawn in ink instead. */
const MIN_THUMB_CONTRAST = 1.5;

function hexToRgb(value: string): [number, number, number] | null {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  const parts = long ? [long[1], long[2], long[3]] : short ? [short[1] + short[1], short[2] + short[2], short[3] + short[3]] : null;
  return parts ? [parseInt(parts[0], 16), parseInt(parts[1], 16), parseInt(parts[2], 16)] : null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Thumbnail colour for the picker: the theme colour, or ink when it is too light (or not a hex colour). */
export function ornamentThumbColor(color: string): string {
  const rgb = hexToRgb(color.trim());
  if (!rgb) return ORNAMENT_THUMB_INK;
  const contrastOnWhite = 1.05 / (relativeLuminance(rgb) + 0.05);
  return contrastOnWhite < MIN_THUMB_CONTRAST ? ORNAMENT_THUMB_INK : color;
}
