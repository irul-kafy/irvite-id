/**
 * Datetime Formatter for Event-Local Timezone-Neutral Ceremony Datetimes
 * Asia/Jakarta -> WIB, Asia/Makassar -> WITA, Asia/Jayapura -> WIT
 */

export interface FormattedEventDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  timeZoneLabel: string;
  formattedDate: string;
  formattedDateShort: string;
  formattedTime: string;
  fullFormatted: string;
}

const TIME_ZONE_LABELS: Record<string, string> = {
  'Asia/Jakarta': 'WIB',
  'Asia/Makassar': 'WITA',
  'Asia/Jayapura': 'WIT',
};

const TIME_ZONE_OFFSET_HOURS: Record<string, number> = {
  'Asia/Jakarta': 7,
  'Asia/Makassar': 8,
  'Asia/Jayapura': 9,
};

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const DATE_TIME_WITH_OFFSET = /T.*(?:Z|[+-]\d{2}:?\d{2})$/i;

function offsetHours(timeZone?: string | null): number {
  return (timeZone && TIME_ZONE_OFFSET_HOURS[timeZone]) || 7;
}

/**
 * Orders store a ceremony time without an offset: the clock at the event. Date.parse would read it as
 * the clock of the phone (or of the server), so give it the offset of the event first.
 */
export function withEventOffset(value: string, timeZone?: string | null): string {
  const trimmed = value.trim();
  if (!LOCAL_DATE_TIME.test(trimmed)) return trimmed;
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  return `${withSeconds}+0${offsetHours(timeZone)}:00`;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_NAMES_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export function resolveTimeZoneLabel(timeZone?: string | null): string {
  if (!timeZone) return 'WIB';
  return TIME_ZONE_LABELS[timeZone] || 'WIB';
}

export function parseEventLocalDateTime(
  dateTimeStr: string | null | undefined,
  timeZone?: string | null,
): FormattedEventDateTime | null {
  if (!dateTimeStr || typeof dateTimeStr !== 'string') return null;

  // An instant (UTC or with an offset) becomes the clock at the event
  let local = dateTimeStr.trim();
  if (DATE_TIME_WITH_OFFSET.test(local)) {
    const epoch = Date.parse(local);
    if (!Number.isFinite(epoch)) return null;
    local = new Date(epoch + offsetHours(timeZone) * 3600000).toISOString();
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(local);
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  const timeZoneLabel = resolveTimeZoneLabel(timeZone);

  // Deterministic weekday using UTC to avoid any browser timezone drift
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = DAY_NAMES_ID[utcDate.getUTCDay()];
  const monthName = MONTH_NAMES_ID[month - 1];

  const pad = (n: number) => n.toString().padStart(2, '0');
  const formattedTime = `${pad(hour)}:${pad(minute)} ${timeZoneLabel}`;
  const formattedDate = `${dayOfWeek}, ${day} ${monthName} ${year}`;
  const formattedDateShort = `${pad(day)} . ${pad(month)} . ${year}`;
  const fullFormatted = `${formattedDate}, ${formattedTime}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    timeZoneLabel,
    formattedDate,
    formattedDateShort,
    formattedTime,
    fullFormatted,
  };
}

/** The calendar day at the event as YYYY-MM-DD; empty when the value is not a date. */
export function eventDatePart(value: string | null | undefined, timeZone?: string | null): string {
  const parsed = parseEventLocalDateTime(value, timeZone);
  if (!parsed) return /^\d{4}-\d{2}-\d{2}$/.exec(value?.trim() ?? '')?.[0] ?? '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${parsed.year}-${pad(parsed.month)}-${pad(parsed.day)}`;
}

export function formatCeremonyDate(dateTimeStr: string | null | undefined, timeZone?: string | null): string {
  const parsed = parseEventLocalDateTime(dateTimeStr, timeZone);
  return parsed ? parsed.formattedDate : '';
}

export function formatCeremonyDateShort(dateTimeStr: string | null | undefined, timeZone?: string | null): string {
  const parsed = parseEventLocalDateTime(dateTimeStr, timeZone);
  return parsed ? parsed.formattedDateShort : '';
}

export function formatCeremonyTime(dateTimeStr: string | null | undefined, timeZone?: string | null): string {
  const parsed = parseEventLocalDateTime(dateTimeStr, timeZone);
  return parsed ? parsed.formattedTime : '';
}

export function formatCeremonyTimeRange(
  startStr: string | null | undefined,
  endStr?: string | null | undefined,
  timeZone?: string | null,
): string {
  const start = parseEventLocalDateTime(startStr, timeZone);
  if (!start) return '';

  if (!endStr) {
    return start.formattedTime;
  }

  const end = parseEventLocalDateTime(endStr, timeZone);
  if (!end) {
    return start.formattedTime;
  }

  const startEpoch = parseTargetEpoch(startStr, timeZone);
  const endEpoch = parseTargetEpoch(endStr, timeZone);
  if (startEpoch !== null && endEpoch !== null && endEpoch < startEpoch) {
    return start.formattedTime;
  }

  const pad = (n: number) => n.toString().padStart(2, '0');

  // Same day
  if (start.year === end.year && start.month === end.month && start.day === end.day) {
    return `${pad(start.hour)}:${pad(start.minute)} – ${pad(end.hour)}:${pad(end.minute)} ${start.timeZoneLabel}`;
  }

  // Cross date: unambiguous full format
  return `${start.formattedDate}, ${pad(start.hour)}:${pad(start.minute)} ${start.timeZoneLabel} – ${end.formattedDate}, ${pad(end.hour)}:${pad(end.minute)} ${end.timeZoneLabel}`;
}

export function parseTargetEpoch(dateTimeStr: string | null | undefined, timeZone?: string | null): number | null {
  if (!dateTimeStr || typeof dateTimeStr !== 'string') return null;
  const epoch = Date.parse(withEventOffset(dateTimeStr, timeZone));
  return Number.isFinite(epoch) ? epoch : null;
}
