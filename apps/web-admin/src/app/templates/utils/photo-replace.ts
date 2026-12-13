import type { CanvasElement } from './template-studio-model';

/**
 * Patch that swaps the photo inside a photoFrame. Position, size and shape stay;
 * the focal point is cleared so the new photo starts centred. `order === null`
 * means the main invitation photo. Null when nothing would change.
 */
export function replacePhotoOrder(element: CanvasElement, order: number | null): Partial<CanvasElement> | null {
  if (element.kind !== 'photoFrame') return null;
  if ((order ?? undefined) === element.imageAssetOrder) return null;
  return { imageAssetOrder: order ?? undefined, focalX: undefined, focalY: undefined };
}

/**
 * Replace mode is explicit: only "Ganti foto" arms it (`targetId`), and it holds
 * only while that same photoFrame stays selected with the Aset tab open.
 */
export function isReplaceMode(
  targetId: string | null,
  selected: { id: string; kind: CanvasElement['kind'] } | null,
  railTab: string,
): boolean {
  return targetId !== null && selected !== null && selected.kind === 'photoFrame' && selected.id === targetId && railTab === 'aset';
}

/** The target to keep after a selection / rail change: null once the mode no longer applies. */
export function keepReplaceTarget(targetId: string | null, selectedId: string | null, railTab: string): string | null {
  return targetId !== null && selectedId === targetId && railTab === 'aset' ? targetId : null;
}
