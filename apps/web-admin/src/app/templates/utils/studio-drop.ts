import { ELEMENT_PRESET_KINDS, type ElementPresetKind } from './element-presets';
import { BLOCK_LIMITS } from './studio-blocks';

/** dataTransfer type carrying the preset kind of a dragged Tambah tile. */
export const PRESET_DRAG_TYPE = 'application/x-irvite-preset';
/** dataTransfer type carrying the order (as a string) of a dragged Aset photo. */
export const ASSET_DRAG_TYPE = 'application/x-irvite-asset';

export type DropPayload = { kind: 'preset'; preset: ElementPresetKind } | { kind: 'photo'; order: number };

/**
 * Presets a drop may carry. The Video tile is click-only (it is not draggable): a dropped
 * 'video' preset would point at video order 0, which may not exist.
 */
export function isPresetKind(value: unknown): value is ElementPresetKind {
  return typeof value === 'string' && value !== 'video' && (ELEMENT_PRESET_KINDS as readonly string[]).includes(value);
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

interface PendingDropOptions<T> {
  timeoutMs: number;
  /** Called with the item when no hit result arrived in time. */
  onFallback: (item: T) => void;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (handle: number) => void;
}

/** One drop waiting for the preview's hit-test answer; falls back to `onFallback` after `timeoutMs`. */
export function createPendingDrop<T>({ timeoutMs, onFallback, setTimer, clearTimer }: PendingDropOptions<T>) {
  const set = setTimer ?? ((fn: () => void, ms: number) => window.setTimeout(fn, ms));
  const clear = clearTimer ?? ((h: number) => window.clearTimeout(h));
  let pending: { item: T; timer: number } | null = null;

  const take = (): T | null => {
    if (!pending) return null;
    clear(pending.timer);
    const { item } = pending;
    pending = null;
    return item;
  };

  return {
    /** Replaces any earlier pending item. */
    start(item: T) {
      take();
      const timer = set(() => {
        const timedOut = take();
        if (timedOut !== null) onFallback(timedOut);
      }, timeoutMs);
      pending = { item, timer };
    },
    /** The pending item (cancelling its fallback), or null. */
    take,
  };
}
