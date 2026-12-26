import type {
  MediaSlotDefinition,
  TemplateDefinition,
} from '../templates/definitions';

/** The picture WhatsApp shows with the link; every design has it. */
export const WA_PREVIEW_SLOT = 'wa-preview';

export const PLATFORM_SLOTS: Record<string, MediaSlotDefinition> = {
  [WA_PREVIEW_SLOT]: {
    key: WA_PREVIEW_SLOT,
    label: 'Gambar pratinjau WhatsApp',
    mediaType: 'THUMBNAIL',
    multiple: false,
    maxItems: 1,
  },
};

/**
 * The files the design has no place for, or more of than it shows. Pass the media
 * in display order.
 */
export function unusedMediaOf<T extends { slot: string }>(
  media: T[],
  definition: TemplateDefinition | undefined,
): T[] {
  const room = new Map(
    (definition?.mediaSlots ?? []).map((slot) => [
      slot.key,
      slot.maxItems ?? (slot.multiple ? Infinity : 1),
    ]),
  );
  return media.filter(({ slot }) => {
    if (slot === 'general' || PLATFORM_SLOTS[slot]) return false;
    const left = room.get(slot) ?? 0;
    room.set(slot, left - 1);
    return left <= 0;
  });
}
