/**
 * Keys of the built-in ornament library (web-invitation public/ornaments/library/manifest.json).
 * Copied because the API cannot read web-invitation's public folder at runtime;
 * ornament-library-keys.spec.ts keeps it equal to the manifest.
 */
export const ORNAMENT_LIBRARY_KEYS = [
  'bunga-kelopak',
  'bunga-mawar',
  'bunga-mekar',
  'bunga-melati',
  'bunga-ranting',
  'bunga-sudut',
  'bunga-teratai',
  'bunga-untaian',
  'daun-laurel',
  'daun-pakis',
  'daun-ranting',
  'daun-sepasang',
  'daun-tunggal',
  'daun-zaitun',
  'garis-berlian',
  'garis-gelombang',
  'garis-gulungan',
  'garis-lengkung',
  'garis-simpul',
  'garis-titik',
  'bingkai-ganda',
  'bingkai-karangan',
  'bingkai-lengkung',
  'bingkai-oval',
  'bingkai-sudut',
  'ikon-amplop',
  'ikon-cincin',
  'ikon-hati',
  'ikon-kalender',
  'ikon-lokasi',
] as const;

/** Same rule as web-invitation and the web-admin studio model. */
export const ORNAMENT_LIBRARY_KEY_PATTERN = /^[a-z0-9-]{1,60}$/;

const KEY_SET: ReadonlySet<string> = new Set(ORNAMENT_LIBRARY_KEYS);

export function isKnownOrnamentLibraryKey(key: string): boolean {
  return KEY_SET.has(key);
}
