import { parseEventLocalDateTime } from './datetime-formatter';

/**
 * What a coded design may say about a real invitation when the couple left a field empty.
 *
 * The designs carry sample people, places and accounts for their demo pages. On a real invitation those would be
 * read as facts by the guests, so an adapter uses them only for a preview and otherwise what is in this file.
 */
export const BRIDE = 'Mempelai Wanita';
export const GROOM = 'Mempelai Pria';
export const CEREMONY_TITLE = 'Hari Pernikahan';

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** The clock at the event as HH:MM; empty when only the date is known, which is stored as midnight UTC. */
export function eventClock(eventDate: string | null | undefined, timeZone?: string | null): string {
  const value = text(eventDate);
  if (/T00:00(:00(\.0+)?)?Z$/.test(value)) return '';
  const parsed = parseEventLocalDateTime(value, timeZone);
  if (!parsed) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(parsed.hour)}:${pad(parsed.minute)}`;
}

/** Where a ceremony is. The place of the invitation is that of its first ceremony, so only that one may use it. */
export function ceremonyPlace(
  ceremony: Record<string, unknown>,
  index: number,
  eventLocation: string,
): { venue: string; address: string } {
  const venue = text(ceremony.venue);
  const address = text(ceremony.address);
  const shared = index === 0 ? eventLocation : '';
  if (!venue) return { venue: shared, address };
  return { venue, address: address || (shared === venue ? '' : shared) };
}

/** Rows a guest can transfer to. */
export function accountsWithNumber(rows: unknown): Record<string, unknown>[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && Boolean(text(row.accountNumber)),
  );
}
