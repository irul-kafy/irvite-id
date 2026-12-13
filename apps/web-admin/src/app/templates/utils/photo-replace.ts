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
