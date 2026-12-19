/**
 * Built-in IRVITE ornament library (Fase C2): single-colour SVGs in
 * `public/ornaments/library/`, drawn as a CSS mask so `el.color` recolours them.
 * Pure: no DOM.
 */
import type { CSSProperties } from 'react';
import manifest from '../../../public/ornaments/library/manifest.json';

export type OrnamentLibraryCategory = 'bunga' | 'daun' | 'garis' | 'bingkai' | 'ikon';

export type OrnamentLibraryItem = {
  key: string;
  label: string;
  category: OrnamentLibraryCategory;
  width: number;
  height: number;
};

/** Same rule as the API DTO, config-validator and the web-admin studio model. */
export const ORNAMENT_LIBRARY_KEY_PATTERN = /^[a-z0-9-]{1,60}$/;

/** Path of the library on the invitation origin. */
export const ORNAMENT_LIBRARY_PATH = '/ornaments/library';

export const ORNAMENT_LIBRARY: readonly OrnamentLibraryItem[] = manifest as OrnamentLibraryItem[];

const BY_KEY: ReadonlyMap<string, OrnamentLibraryItem> = new Map(ORNAMENT_LIBRARY.map((item) => [item.key, item]));

/** Well-formed library key (it may still be unknown to this build's manifest). */
export function isOrnamentLibraryKey(value: unknown): value is string {
  return typeof value === 'string' && ORNAMENT_LIBRARY_KEY_PATTERN.test(value);
}

export function ornamentLibraryItem(key: string): OrnamentLibraryItem | undefined {
  return BY_KEY.get(key);
}

/**
 * Mask box for a library ornament: the SVG is the mask, `color` fills it. `contain` keeps
 * the artwork's ratio whatever the box size, so resizing never distorts it.
 */
export function ornamentMaskStyle(item: OrnamentLibraryItem, color: string): CSSProperties {
  const url = `url(${ORNAMENT_LIBRARY_PATH}/${item.key}.svg)`;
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
