export interface ConfigAssetRef {
  slot: 'image' | 'ornament' | 'video';
  order: number;
}

type Json = Record<string, unknown>;

/** Only plain objects that guests can see: `hidden` things never render for them. */
function visibleItems(value: unknown): Json[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Json =>
      item !== null &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      (item as Json).hidden !== true,
  );
}

/**
 * The file positions a design shows to guests. `sampleImageOrders` is left out: those
 * photos only stand in for the gallery inside the studio.
 */
export function configAssetRefs(config: unknown): ConfigAssetRef[] {
  if (!config || typeof config !== 'object') return [];
  const refs = new Map<string, ConfigAssetRef>();
  const add = (slot: ConfigAssetRef['slot'], order: unknown) => {
    if (typeof order === 'number')
      refs.set(`${slot}:${order}`, { slot, order });
  };
  const addElements = (elements: unknown) => {
    for (const element of visibleItems(elements)) {
      if (element.kind === 'video') add('video', element.videoAssetOrder);
      else if (element.imageAssetOrder !== undefined) {
        add('image', element.imageAssetOrder);
      } else if (element.libraryKey === undefined) {
        add('ornament', element.assetOrder);
      }
    }
  };

  const { animatedLayers, canvasElements, blocks } = config as Json;
  for (const layer of visibleItems(animatedLayers)) {
    add('ornament', layer.assetOrder);
  }
  addElements(canvasElements);
  for (const block of visibleItems(blocks)) {
    const background = (block.background ?? {}) as Json;
    if (background.type === 'image') add('image', background.imageAssetOrder);
    if (background.type === 'video') add('video', background.videoAssetOrder);
    addElements(block.elements);
  }
  return [...refs.values()];
}
