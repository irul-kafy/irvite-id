import { ELEMENT_PRESET_KINDS, type ElementPresetKind } from './element-presets';
import { BLOCK_LIMITS } from './studio-blocks';

/** dataTransfer type carrying the preset kind of a dragged Tambah tile. */
export const PRESET_DRAG_TYPE = 'application/x-irvite-preset';
/** dataTransfer type carrying the order (as a string) of a dragged Aset photo. */
export const ASSET_DRAG_TYPE = 'application/x-irvite-asset';

export type DropPayload = { kind: 'preset'; preset: ElementPresetKind } | { kind: 'photo'; order: number };

export function isPresetKind(value: unknown): value is ElementPresetKind {
  return typeof value === 'string' && (ELEMENT_PRESET_KINDS as readonly string[]).includes(value);
}

/** What a drop carries: an Aset photo (wins when both are present) or a Tambah preset. */
export function parseDropPayload(dt: { getData(type: string): string }): DropPayload | null {
  const asset = dt.getData(ASSET_DRAG_TYPE);
  if (asset) {
    if (!/^\d+$/.test(asset)) return null;
    const order = Number(asset);
    return order < BLOCK_LIMITS.maxImageAssets ? { kind: 'photo', order } : null;
  }
  const preset = dt.getData(PRESET_DRAG_TYPE);
  return isPresetKind(preset) ? { kind: 'preset', preset } : null;
}
