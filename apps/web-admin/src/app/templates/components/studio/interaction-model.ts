import type {
  CanvasElement,
  ElementInteraction,
  InteractionAction,
  PressEffect,
  PressStyle,
  TemplateConfigV1,
} from '../../utils/template-studio-model';
import type { StudioBlock } from '../../utils/studio-blocks';

/** Pure helpers behind the inspector "Interaksi" section (Fase D1). */

export type InteractionChoice = InteractionAction | 'none';
export type InteractionChange = Partial<Omit<ElementInteraction, 'action'>> & { action?: InteractionChoice };

type ParamKey = 'blockId' | 'popupBlockId' | 'url' | 'phone' | 'message' | 'query' | 'text';

const PARAMS_BY_ACTION: Record<InteractionAction, readonly ParamKey[]> = {
  openInvitation: [],
  jumpToBlock: ['blockId'],
  openLink: ['url'],
  whatsapp: ['phone', 'message'],
  maps: ['query'],
  copyText: ['text'],
  zoomPhoto: [],
  addToCalendar: [],
  openPopup: ['popupBlockId'],
  toggleElements: [],
};

const ACTION_OPTIONS: ReadonlyArray<{ id: InteractionChoice; label: string }> = [
  { id: 'none', label: 'Tidak ada aksi' },
  { id: 'openInvitation', label: 'Buka undangan' },
  { id: 'jumpToBlock', label: 'Lompat ke bagian' },
  { id: 'openLink', label: 'Buka tautan' },
  { id: 'whatsapp', label: 'Chat WhatsApp' },
  { id: 'maps', label: 'Buka peta' },
  { id: 'copyText', label: 'Salin teks' },
  { id: 'zoomPhoto', label: 'Perbesar foto' },
  { id: 'addToCalendar', label: 'Tambah ke kalender' },
];

export const PRESS_OPTIONS: ReadonlyArray<{ id: PressStyle; label: string }> = [
  { id: 'none', label: 'Tidak ada' },
  { id: 'shrink', label: 'Mengecil' },
  { id: 'brighten', label: 'Menerang' },
  { id: 'shadow', label: 'Bayangan' },
];

export const EFFECT_OPTIONS: ReadonlyArray<{ id: PressEffect; label: string }> = [
  { id: 'none', label: 'Tidak ada' },
  { id: 'shake', label: 'Getar' },
  { id: 'pulse', label: 'Denyut' },
  { id: 'spin', label: 'Putar' },
  { id: 'bounce', label: 'Pantul' },
];

export const ACTION_HELP: Record<InteractionChoice, string> = {
  none: 'Elemen ini tidak melakukan apa-apa saat diklik.',
  openInvitation: 'Membuka sampul dan menampilkan isi undangan.',
  jumpToBlock: 'Menggulir halaman ke bagian yang dipilih.',
  openLink: 'Membuka alamat web di tab baru. Hanya alamat yang diawali https://.',
  whatsapp: 'Membuka chat WhatsApp ke nomor ini. Nomor 08… otomatis jadi 628….',
  maps: 'Membuka Google Maps. Kosongkan pencarian untuk memakai lokasi acara.',
  copyText: 'Menyalin teks ke papan klip tamu, misalnya nomor rekening.',
  zoomPhoto: 'Menampilkan foto ini dalam ukuran besar.',
  addToCalendar: 'Mengunduh jadwal acara ke kalender tamu.',
  openPopup: 'Membuka popup di atas undangan.',
  toggleElements: 'Menampilkan atau menyembunyikan elemen yang dipilih.',
};

/** Interactions never go on widgets (own controls) or videos (own play button). */
export function interactionAllowed(el: CanvasElement): boolean {
  return el.kind !== 'widget' && el.kind !== 'video';
}

/** Action choices for one element; "Perbesar foto" only for photo frames. */
export function actionOptionsFor(el: CanvasElement): ReadonlyArray<{ id: InteractionChoice; label: string }> {
  return ACTION_OPTIONS.filter((o) => o.id !== 'zoomPhoto' || el.kind === 'photoFrame');
}

/**
 * Apply one edit. Action `'none'` removes the interaction; a new action keeps only its own
 * params; `'none'` press styles and empty params are not stored.
 */
export function interactionPatch(
  current: ElementInteraction | undefined,
  change: InteractionChange,
): ElementInteraction | undefined {
  const action = change.action ?? current?.action;
  if (!action || action === 'none') return undefined;
  const merged: InteractionChange = { ...current, ...change };
  const out: ElementInteraction = { action };
  for (const key of PARAMS_BY_ACTION[action]) {
    const v = merged[key];
    if (typeof v === 'string' && v !== '') out[key] = v;
  }
  if (action === 'toggleElements' && Array.isArray(merged.targetIds) && merged.targetIds.length > 0) {
    out.targetIds = merged.targetIds;
  }
  if (merged.press && merged.press !== 'none') out.press = merged.press;
  if (merged.pressEffect && merged.pressEffect !== 'none') out.pressEffect = merged.pressEffect;
  return out;
}

type LegacyScroll = 'scroll-rsvp' | 'scroll-map';

const SCROLL_TARGETS: Record<LegacyScroll, { kind: StudioBlock['kind']; widgets: readonly string[] }> = {
  'scroll-rsvp': { kind: 'rsvp', widgets: ['rsvp', 'rsvpQr'] },
  'scroll-map': { kind: 'location', widgets: ['map'] },
};

/**
 * Mirror of web-invitation `findScrollTargetBlockId`: first visible block of the matching kind,
 * else the first visible block holding the matching widget.
 */
export function findLegacyScrollTargetBlockId(blocks: readonly StudioBlock[], action: LegacyScroll): string | null {
  const target = SCROLL_TARGETS[action];
  const visible = blocks.filter((b) => !b.hidden);
  const byKind = visible.find((b) => b.kind === target.kind);
  if (byKind) return byKind.id;
  const byWidget = visible.find((b) =>
    b.elements.some((e) => e.kind === 'widget' && e.widgetKey !== undefined && target.widgets.includes(e.widgetKey)),
  );
  return byWidget ? byWidget.id : null;
}

/** What an old `buttonAction` button does today, as an interaction (undefined = nothing). */
export function legacyButtonToInteraction(config: TemplateConfigV1, el: CanvasElement): ElementInteraction | undefined {
  if (el.kind !== 'button') return undefined;
  switch (el.buttonAction) {
    case 'open-cover':
      return { action: 'openInvitation' };
    case 'scroll-rsvp':
    case 'scroll-map': {
      const blockId = findLegacyScrollTargetBlockId(config.blocks ?? [], el.buttonAction);
      return blockId ? { action: 'jumpToBlock', blockId } : { action: 'jumpToBlock' };
    }
    default:
      return undefined;
  }
}

/** The interaction shown in the inspector: the stored one, else the legacy button mapping. */
export function effectiveInteraction(config: TemplateConfigV1, el: CanvasElement): ElementInteraction | undefined {
  return el.interaction ?? legacyButtonToInteraction(config, el);
}

/**
 * Element patch for one edit. A legacy `buttonAction` is set to `'none'` on the first edit so
 * the old action cannot come back once the interaction is removed.
 */
export function interactionEditPatch(
  config: TemplateConfigV1,
  el: CanvasElement,
  change: InteractionChange,
): Partial<CanvasElement> {
  const patch: Partial<CanvasElement> = { interaction: interactionPatch(effectiveInteraction(config, el), change) };
  if (el.buttonAction !== undefined && el.buttonAction !== 'none') patch.buttonAction = 'none';
  return patch;
}
