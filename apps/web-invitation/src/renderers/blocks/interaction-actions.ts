import type { NormalizedInteraction } from '../../utils/config-normalizer';

type ElementInteraction = NormalizedInteraction;

/** Only absolute, credential-free `https://` URLs without whitespace pass; everything else is null. */
export function safeHttpsUrl(raw: string): string | null {
  if (typeof raw !== 'string' || !raw.startsWith('https://')) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(raw)) return null;
  // `new URL` forgives `https:///x` (host becomes x), so require a real authority in the raw string.
  if (/^https:\/\/[\/?#\\@]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !url.hostname) return null;
  if (url.username || url.password) return null;
  return raw;
}

/** Digits only; a leading 0 becomes 62; 8..15 digits or null. */
export function normalizeWhatsappPhone(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  if (digits.startsWith('620')) digits = `62${digits.slice(3)}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function buildWhatsappUrl(phone: string, message?: string): string | null {
  const normalized = normalizeWhatsappPhone(phone);
  if (!normalized) return null;
  const base = `https://wa.me/${normalized}`;
  if (!message) return base;
  try {
    return `${base}?text=${encodeURIComponent(message)}`;
  } catch {
    // encodeURIComponent throws on a lone surrogate.
    return null;
  }
}

export function buildMapsUrl(query: string): string | null {
  try {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  } catch {
    return null;
  }
}

function icsEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function icsStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function parseIso(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function icsDate(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

/**
 * Builds a VCALENDAR with one event. `allDay` makes a date-only event (`VALUE=DATE`, the UTC date of
 * `startIso`, ending the next day) instead of a timed one; `endIso` is ignored then.
 */
export function buildIcs(ev: {
  title: string;
  startIso: string | null;
  endIso?: string | null;
  allDay?: boolean;
  location?: string;
  description?: string;
}): string | null {
  const start = parseIso(ev.startIso);
  if (!start) return null;
  const stamp = icsStamp(start);
  let dateLines: string[];
  if (ev.allDay) {
    const day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
    const nextDay = new Date(day.getTime() + 24 * 60 * 60 * 1000);
    dateLines = [`DTSTART;VALUE=DATE:${icsDate(day)}`, `DTEND;VALUE=DATE:${icsDate(nextDay)}`];
  } else {
    const parsedEnd = parseIso(ev.endIso);
    const end = parsedEnd && parsedEnd.getTime() > start.getTime()
      ? parsedEnd
      : new Date(start.getTime() + 2 * 60 * 60 * 1000);
    dateLines = [`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`];
  }
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//IRVITE//ID',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${stamp}-${ev.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 40) || 'event'}@irvite.id`,
    `DTSTAMP:${stamp}`,
    ...dateLines,
    `SUMMARY:${icsEscape(ev.title)}`,
  ];
  if (ev.location) lines.push(`LOCATION:${icsEscape(ev.location)}`);
  if (ev.description) lines.push(`DESCRIPTION:${icsEscape(ev.description)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

export function pressClassNames(i: ElementInteraction): string {
  const parts = ['gt-press'];
  if (i.press && i.press !== 'none') parts.push(`gt-press--${i.press}`);
  if (i.pressEffect && i.pressEffect !== 'none') parts.push(`gt-pressfx--${i.pressEffect}`);
  return parts.join(' ');
}
