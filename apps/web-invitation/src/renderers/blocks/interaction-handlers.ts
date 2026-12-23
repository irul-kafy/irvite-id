import type { InteractionAction, MusicMode, NormalizedInteraction } from '../../utils/config-normalizer';
import { buildIcs, buildMapsUrl, buildWhatsappUrl, safeHttpsUrl } from './interaction-actions';

/** Event data an interaction can use (calendar file, default map search). */
export interface InteractionEventInfo {
  title: string;
  /** ISO start, or null when the event has no usable date. */
  startIso: string | null;
  endIso?: string | null;
  /** Date-only event (no ceremony time): the calendar file gets an all-day event. */
  allDay?: boolean;
  /** Venue and address joined; empty when unknown. */
  location: string;
}

export type ToastTone = 'success' | 'error';

/** Duration of the cover exit transition; the cover unmounts when it ends. */
export const COVER_EXIT_MS = 680;

/**
 * Opens the cover: `start` runs right away, still inside the guest's click (the browser allows sound only
 * then); `opened` runs once the exit transition has ended.
 */
export function runCoverOpen(steps: {
  start?(): void;
  setExiting(exiting: boolean): void;
  opened(): void;
  schedule?(fn: () => void, ms: number): void;
}): void {
  steps.start?.();
  steps.setExiting(true);
  const schedule = steps.schedule ?? ((fn: () => void, ms: number) => void setTimeout(fn, ms));
  schedule(() => {
    steps.opened();
    steps.setExiting(false);
  }, COVER_EXIT_MS);
}

/** A jump from a closed cover scrolls once the cover is gone and the page has re-rendered. */
export const JUMP_AFTER_COVER_MS = COVER_EXIT_MS + 120;

/**
 * Calendar dates for an interaction: the ceremony start (and end) when known, else the event date as an
 * all-day event, else none.
 */
export function interactionEventDates(
  ceremonyStartEpoch: number | null,
  ceremonyEndEpoch: number | null,
  eventDate: string | null | undefined,
): { startIso: string | null; endIso: string | null; allDay: boolean } {
  if (ceremonyStartEpoch !== null) {
    return {
      startIso: new Date(ceremonyStartEpoch).toISOString(),
      endIso: ceremonyEndEpoch !== null ? new Date(ceremonyEndEpoch).toISOString() : null,
      allDay: false,
    };
  }
  if (eventDate && Number.isFinite(Date.parse(eventDate))) {
    return { startIso: eventDate, endIso: null, allDay: true };
  }
  return { startIso: null, endIso: null, allDay: false };
}

/** Side effects the invitation page provides; injected so the action logic stays testable. */
export interface InteractionRuntime {
  openCover(): void;
  toast(message: string, tone: ToastTone): void;
  zoomPhoto(): void;
  openUrl(url: string): void;
  jumpToBlock(blockId: string): void;
  /** Revision 2: opens a popup block over the page (replacing any open one). */
  openPopup(popupBlockId: string, trigger: HTMLElement | null): void;
  /** Revision 2: flips show/hide for each element id; unknown ids are ignored. */
  toggleElements(ids: string[]): void;
  /** Revision 2: plays, pauses or toggles the background music. */
  music(mode: MusicMode): void;
  copyText(text: string): Promise<boolean>;
  downloadFile(name: string, content: string, mimeType: string): void;
  event: InteractionEventInfo;
  /** The public cover is still showing: a jump opens it first. */
  coverClosed?: boolean;
  /** The element that was pressed: focus returns to it when a popup closes. */
  trigger?: HTMLElement | null;
  /** Timer used to delay the jump until the cover is gone; defaults to `setTimeout`. */
  schedule?(fn: () => void, ms: number): void;
}

const ACTION_LABELS: Record<InteractionAction, string> = {
  openInvitation: 'Buka undangan',
  jumpToBlock: 'Ke bagian lain',
  openLink: 'Buka tautan',
  whatsapp: 'Kirim WhatsApp',
  maps: 'Buka peta',
  copyText: 'Salin teks',
  zoomPhoto: 'Perbesar foto',
  addToCalendar: 'Simpan ke kalender',
  openPopup: 'Buka popup',
  toggleElements: 'Tampilkan atau sembunyikan',
  music: 'Putar atau jeda musik',
};

/** Accessible name for the press wrapper: the action, plus the element text when it has one. */
export function interactionLabel(interaction: NormalizedInteraction, text?: string): string {
  const base = ACTION_LABELS[interaction.action];
  const t = text?.trim();
  return t ? `${base}: ${t.slice(0, 80)}` : base;
}

/** Runs one action. Invalid or missing parameters are a silent no-op; never throws. */
export async function runInteraction(interaction: NormalizedInteraction, rt: InteractionRuntime): Promise<void> {
  switch (interaction.action) {
    case 'openInvitation':
      rt.openCover();
      return;
    case 'jumpToBlock': {
      const blockId = interaction.blockId;
      if (!blockId) return;
      if (rt.coverClosed) {
        // The target sits behind the cover: open it, then scroll once it has gone.
        rt.openCover();
        const schedule = rt.schedule ?? ((fn: () => void, ms: number) => void setTimeout(fn, ms));
        schedule(() => rt.jumpToBlock(blockId), JUMP_AFTER_COVER_MS);
        return;
      }
      rt.jumpToBlock(blockId);
      return;
    }
    case 'openLink': {
      const url = interaction.url ? safeHttpsUrl(interaction.url) : null;
      if (url) rt.openUrl(url);
      return;
    }
    case 'whatsapp': {
      const url = interaction.phone ? buildWhatsappUrl(interaction.phone, interaction.message) : null;
      if (url && safeHttpsUrl(url)) rt.openUrl(url);
      return;
    }
    case 'maps': {
      const query = interaction.query?.trim() || rt.event.location.trim();
      if (!query) return;
      const url = buildMapsUrl(query);
      if (url && safeHttpsUrl(url)) rt.openUrl(url);
      return;
    }
    case 'copyText': {
      if (!interaction.text) return;
      let ok = false;
      try {
        ok = await rt.copyText(interaction.text);
      } catch {
        ok = false;
      }
      if (ok) rt.toast('Tersalin', 'success');
      else rt.toast('Tidak dapat menyalin', 'error');
      return;
    }
    case 'zoomPhoto':
      rt.zoomPhoto();
      return;
    case 'openPopup':
      if (interaction.popupBlockId) rt.openPopup(interaction.popupBlockId, rt.trigger ?? null);
      return;
    case 'toggleElements':
      if (interaction.targetIds && interaction.targetIds.length > 0) rt.toggleElements(interaction.targetIds);
      return;
    case 'music':
      if (interaction.musicMode) rt.music(interaction.musicMode);
      return;
    case 'addToCalendar': {
      const ics = buildIcs({
        title: rt.event.title,
        startIso: rt.event.startIso,
        endIso: rt.event.endIso,
        allDay: rt.event.allDay,
        location: rt.event.location || undefined,
      });
      if (!ics) {
        rt.toast('Tanggal acara belum diisi', 'error');
        return;
      }
      rt.downloadFile('undangan.ics', ics, 'text/calendar;charset=utf-8');
      return;
    }
    default:
      return;
  }
}

/** The popup currently open and the element that opened the first one (focus goes back there). */
export interface OpenPopup {
  id: string;
  trigger: HTMLElement | null;
}

/**
 * Next popup state for `openPopup`. One popup at a time: a new one replaces the current one and keeps the
 * original trigger. An id that is not a (visible) popup block is a no-op.
 */
export function openPopupState(
  current: OpenPopup | null,
  id: string,
  trigger: HTMLElement | null,
  popupIds: readonly string[],
): OpenPopup | null {
  if (!popupIds.includes(id)) return current;
  if (current?.id === id) return current;
  return { id, trigger: current ? current.trigger : trigger };
}

/** The open popup if its id is still a valid (visible) popup block, otherwise null (deleted, hidden or kind changed). */
export function keepValidOpenPopup(current: OpenPopup | null, popupIds: readonly string[]): OpenPopup | null {
  return current && popupIds.includes(current.id) ? current : null;
}

/** Flips membership of each known id in `ids`; unknown ids are ignored. Returns a new set. */
export function toggleElementIds(
  current: ReadonlySet<string>,
  ids: readonly string[],
  known: ReadonlySet<string>,
): Set<string> {
  const next = new Set(current);
  for (const id of new Set(ids)) {
    if (!known.has(id)) continue;
    if (next.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** Smooth-scrolls to `#blk-<id>`. A missing, hidden or popup block is a no-op. */
export function scrollToBlock(
  blockId: string,
  doc: Pick<Document, 'getElementById'> = document,
  { reducedMotion = false }: { reducedMotion?: boolean } = {},
): boolean {
  const node = doc.getElementById(`blk-${blockId}`);
  if (!node || node.classList.contains('gt-block--hidden') || node.classList.contains('gt-block--popup')) return false;
  node.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  return true;
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function openUrlInNewTab(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Clipboard API first, then the `execCommand('copy')` fallback for older or non-secure contexts. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Some browsers start the download asynchronously; revoking at 0 ms can cancel it. */
export const ICS_REVOKE_DELAY_MS = 4000;

/** Downloads text as a file via a temporary object URL, revoked a few seconds later. */
export function downloadTextFile(name: string, content: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), ICS_REVOKE_DELAY_MS);
}
