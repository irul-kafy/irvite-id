/**
 * Undo for files. The history holds configs only, so a reset that also swaps files keeps those
 * swaps beside its own step, and they follow that step back and forth. Pure.
 */

import type { LocalAssetBlob, StudioAssetSlot } from '../components/studio/use-studio-assets';
import { assetKey } from './load-stored-assets';
import type { EditorSnapshot, TemplateConfigV1 } from './template-studio-model';

export interface FileSwap {
  slot: StudioAssetSlot;
  order: number;
  before: LocalAssetBlob | null;
  after: LocalAssetBlob | null;
}

interface FileMove {
  slot: StudioAssetSlot;
  order: number;
  from: LocalAssetBlob | null;
  to: LocalAssetBlob | null;
}

/** The file moves between two points of the history. `steps`: swaps by the config their step made. */
export function fileMoves(
  timeline: readonly EditorSnapshot[],
  from: EditorSnapshot,
  to: EditorSnapshot,
  steps: { get(config: TemplateConfigV1): readonly FileSwap[] | undefined },
): FileMove[] {
  const start = timeline.indexOf(from);
  const end = timeline.indexOf(to);
  if (start < 0 || end < 0) return [];
  const swapsOf = (index: number) =>
    timeline[index].config === timeline[index - 1].config ? [] : (steps.get(timeline[index].config) ?? []);
  const moves: FileMove[] = [];
  for (let i = start + 1; i <= end; i++) {
    for (const { slot, order, before, after } of swapsOf(i)) moves.push({ slot, order, from: before, to: after });
  }
  for (let i = start; i > end; i--) {
    for (const { slot, order, before, after } of swapsOf(i)) moves.push({ slot, order, from: after, to: before });
  }
  return moves;
}

/** What to put at each position. A file picked after the reset is not replaced. */
export function settleFiles(
  current: readonly LocalAssetBlob[],
  moves: readonly FileMove[],
): Array<{ slot: StudioAssetSlot; order: number; asset: LocalAssetBlob | null }> {
  const held = new Map<string, LocalAssetBlob | null>(current.map((a) => [assetKey(a.slot, a.order), a]));
  const changed = new Map<string, { slot: StudioAssetSlot; order: number; asset: LocalAssetBlob | null }>();
  for (const { slot, order, from, to } of moves) {
    const key = assetKey(slot, order);
    if (held.get(key)?.blob !== from?.blob) continue;
    held.set(key, to);
    changed.set(key, { slot, order, asset: to });
  }
  return [...changed.values()];
}
