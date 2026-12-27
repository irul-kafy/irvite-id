import type { CanvasElement } from './template-studio-model';

/** Same rules as the API DTO/config-validator and the web-invitation normalizer. */
const ACTIONS = ['openInvitation', 'jumpToBlock', 'openLink', 'whatsapp', 'maps', 'copyText', 'zoomPhoto', 'addToCalendar', 'openPopup', 'toggleElements', 'music'] as const;
export const MUSIC_MODES = ['play', 'pause', 'toggle'] as const;
const PRESS_STYLES = ['none', 'shrink', 'brighten', 'shadow'] as const;
const PRESS_EFFECTS = ['none', 'shake', 'pulse', 'spin', 'bounce'] as const;
/** Interaction id references (blockId, popupBlockId, targetIds): same cap as element/block ids (64). */
const BLOCK_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const RAW_PHONE_PATTERN = /^[0-9+()\-\s]{6,25}$/;
const URL_MAX = 500;
export const TARGET_IDS_MAX = 10;
const MESSAGE_MAX = 500;
const QUERY_MAX = 200;
const TEXT_MAX = 500;

const ACTION_LABELS: Record<string, string> = { zoomPhoto: 'Perbesar foto' };

/** Only absolute, credential-free lowercase `https://` URLs without whitespace pass. */
export function isSafeHttpsUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.startsWith('https://')) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(raw)) return false;
  // `new URL` forgives `https:///x`, so require a real authority in the raw string.
  if (/^https:\/\/[/?#\\@]/.test(raw)) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || !url.hostname) return false;
  return !url.username && !url.password;
}

/** Mirrors the runtime: a leading 00 is stripped, 0 becomes 62, and the result has 8..15 digits. */
export function isValidWhatsappPhone(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  let digits = raw.replace(/[\s+()-]/g, '');
  if (!/^\d+$/.test(digits)) return false;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  if (digits.startsWith('620')) digits = `62${digits.slice(3)}`;
  return digits.length >= 8 && digits.length <= 15;
}

/**
 * Blocking errors (Indonesian) for one element's interaction. An empty url/phone is not an
 * error here: it is an unfinished action reported as a non-blocking readiness warning.
 */
export function interactionErrors(e: CanvasElement, revision: 1 | 2 = 2): string[] {
  const it = e.interaction as unknown;
  if (it === undefined) return [];
  const label = e.label;
  if (e.kind === 'widget' || e.kind === 'video' || e.kind === 'musicToggle' || e.kind === 'navMenu') {
    return [`Elemen "${label}" tidak mendukung aksi klik`];
  }
  if (it === null || typeof it !== 'object' || Array.isArray(it)) {
    return [`Aksi klik pada elemen "${label}" tidak valid`];
  }
  const i = it as Record<string, unknown>;
  const action = i.action;
  if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)) {
    return [`Aksi klik pada elemen "${label}" tidak dikenal`];
  }
  const errors: string[] = [];
  if (i.press !== undefined && !(PRESS_STYLES as readonly unknown[]).includes(i.press)) {
    errors.push(`Gaya tekan pada elemen "${label}" tidak valid`);
  }
  if (i.pressEffect !== undefined && !(PRESS_EFFECTS as readonly unknown[]).includes(i.pressEffect)) {
    errors.push(`Efek tekan pada elemen "${label}" tidak valid`);
  }
  switch (action) {
    case 'openLink': {
      const url = i.url;
      if (url !== undefined && url !== '' && (typeof url !== 'string' || url.length > URL_MAX || !isSafeHttpsUrl(url))) {
        errors.push(`Tautan "${typeof url === 'string' ? url.slice(0, 60) : ''}" tidak valid pada elemen "${label}"`);
      }
      break;
    }
    case 'whatsapp': {
      const phone = i.phone;
      if (phone !== undefined && phone !== '' && (typeof phone !== 'string' || !RAW_PHONE_PATTERN.test(phone))) {
        errors.push(`Nomor WhatsApp tidak valid pada elemen "${label}"`);
      }
      if (i.message !== undefined && (typeof i.message !== 'string' || i.message.length > MESSAGE_MAX)) {
        errors.push(`Pesan WhatsApp pada elemen "${label}" maksimal ${MESSAGE_MAX} karakter`);
      }
      break;
    }
    case 'maps': {
      if (i.query !== undefined && (typeof i.query !== 'string' || i.query.length > QUERY_MAX)) {
        errors.push(`Pencarian peta pada elemen "${label}" maksimal ${QUERY_MAX} karakter`);
      }
      break;
    }
    case 'copyText': {
      const text = i.text;
      if (text !== undefined && text !== '' && (typeof text !== 'string' || text.length > TEXT_MAX)) {
        errors.push(`Teks salin pada elemen "${label}" maksimal ${TEXT_MAX} karakter`);
      }
      break;
    }
    case 'jumpToBlock': {
      if (i.blockId !== undefined && i.blockId !== '' && (typeof i.blockId !== 'string' || !BLOCK_ID_PATTERN.test(i.blockId))) {
        errors.push(`Tujuan lompat pada elemen "${label}" tidak valid`);
      }
      break;
    }
    case 'openPopup': {
      if (i.popupBlockId !== undefined && i.popupBlockId !== '' && (typeof i.popupBlockId !== 'string' || !BLOCK_ID_PATTERN.test(i.popupBlockId))) {
        errors.push(`Popup yang dibuka elemen "${label}" tidak valid`);
      }
      break;
    }
    case 'toggleElements': {
      const ids = i.targetIds;
      if (ids !== undefined) {
        if (!Array.isArray(ids) || ids.length > TARGET_IDS_MAX) {
          errors.push(`Elemen "${label}" bisa menampilkan atau menyembunyikan maksimal ${TARGET_IDS_MAX} elemen`);
        } else if (ids.some((id) => typeof id !== 'string' || !BLOCK_ID_PATTERN.test(id))) {
          errors.push(`Target tampil/sembunyi pada elemen "${label}" tidak valid`);
        }
      }
      break;
    }
    case 'music': {
      if (!(MUSIC_MODES as readonly unknown[]).includes(i.musicMode)) {
        errors.push(`Mode musik pada elemen "${label}" belum dipilih`);
      }
      if (revision !== 2) errors.push(`Aksi musik pada elemen "${label}" hanya untuk template revisi 2`);
      break;
    }
    case 'zoomPhoto': {
      if (e.kind !== 'photoFrame') {
        errors.push(`Aksi "${ACTION_LABELS.zoomPhoto}" hanya untuk bingkai foto (elemen "${label}")`);
      }
      break;
    }
    default:
      break;
  }
  return errors;
}
