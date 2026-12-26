import { BadRequestException } from '@nestjs/common';

/** What a text column of `events` holds; MySQL refuses anything longer. */
export const EVENT_TEXT_LENGTH = 191;

export const DEFAULT_TIME_ZONE = 'Asia/Jakarta';
/** Indonesia has no daylight saving time, so each zone has one offset. */
const ZONE_OFFSETS: Record<string, string> = {
  [DEFAULT_TIME_ZONE]: '+07:00',
  'Asia/Makassar': '+08:00',
  'Asia/Jayapura': '+09:00',
};
export const TIME_ZONES = Object.keys(ZONE_OFFSETS);
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/** A date guests and the database can work with, or a readable refusal. */
export function parseEventDate(value: string): Date {
  const date = new Date(value);
  const year = date.getUTCFullYear();
  if (isNaN(date.getTime()) || year < 2000 || year > 2100) {
    throw new BadRequestException('Tanggal acara tidak valid.');
  }
  return date;
}

/**
 * The date and place of the first ceremony, which are also those of the
 * invitation. Ceremonies store the local time of the invitation's time zone.
 */
export function firstCeremony(
  content: Record<string, unknown>,
): { eventDate: Date; locationDetails: string } | null {
  const [first] = Array.isArray(content.ceremonies)
    ? (content.ceremonies as Record<string, unknown>[])
    : [];
  const start =
    typeof first?.startDateTime === 'string' ? first.startDateTime.trim() : '';
  const zone = typeof content.timeZone === 'string' ? content.timeZone : '';
  const eventDate = new Date(
    HAS_OFFSET.test(start) || !start.includes('T')
      ? start
      : start + (ZONE_OFFSETS[zone] ?? ZONE_OFFSETS[DEFAULT_TIME_ZONE]),
  );
  if (isNaN(eventDate.getTime())) return null;

  const place = [first.venue, first.address]
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.trim())
    .filter(Boolean);
  return {
    eventDate,
    locationDetails: [...new Set(place)].join(', ').slice(0, EVENT_TEXT_LENGTH),
  };
}
