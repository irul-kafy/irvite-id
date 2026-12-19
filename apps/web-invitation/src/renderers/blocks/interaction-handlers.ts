import type { InteractionAction, NormalizedInteraction } from '../../utils/config-normalizer';
import { buildIcs, buildMapsUrl, buildWhatsappUrl, safeHttpsUrl } from './interaction-actions';

/** Event data an interaction can use (calendar file, default map search). */
export interface InteractionEventInfo {
  title: string;
  /** ISO start, or null when the event has no usable date. */
  startIso: string | null;
  endIso?: string | null;
  /** Venue and address joined; empty when unknown. */
  location: string;
}

export type ToastTone = 'success' | 'error';

/** Side effects the invitation page provides; injected so the action logic stays testable. */
export interface InteractionRuntime {
  openCover(): void;
  toast(message: string, tone: ToastTone): void;
  zoomPhoto(): void;
  openUrl(url: string): void;
  jumpToBlock(blockId: string): void;
  copyText(text: string): Promise<boolean>;
  downloadFile(name: string, content: string, mimeType: string): void;
  event: InteractionEventInfo;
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
    case 'jumpToBlock':
      if (interaction.blockId) rt.jumpToBlock(interaction.blockId);
      return;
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
    case 'addToCalendar': {
      const ics = buildIcs({
        title: rt.event.title,
        startIso: rt.event.startIso,
        endIso: rt.event.endIso,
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

/** Smooth-scrolls to `#blk-<id>`. A missing or hidden block is a no-op. */
export function scrollToBlock(blockId: string, doc: Pick<Document, 'getElementById'> = document): boolean {
  const node = doc.getElementById(`blk-${blockId}`);
  if (!node || node.classList.contains('gt-block--hidden')) return false;
  node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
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
