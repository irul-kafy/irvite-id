import type { PortalEvent, PortalField, PortalGroup } from './portal-api';

export type FormRow = Record<string, string>;
/** What the fields hold: one text each, or the rows of a list. */
export type FormValues = Record<string, string | FormRow[]>;

export interface GroupBody {
  values: Record<string, unknown>;
  eventDate?: string;
  locationDetails?: string;
}

const HOME_ZONE = 'Asia/Jakarta';
const HAS_OFFSET = /T.*(?:Z|[+-]\d{2}:?\d{2})$/i;

/** A date field takes local time; a moment with an offset is turned into the time at the event. */
function localTime(value: string, timeZone: string): string {
  if (!HAS_OFFSET.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('sv-SE', { timeZone }).replace(' ', 'T').slice(0, 16);
}

export function toFormValues(fields: PortalField[], content: Record<string, unknown>): FormValues {
  const timeZone = typeof content.timeZone === 'string' ? content.timeZone : HOME_ZONE;
  const text = (field: PortalField, value: unknown): string => {
    if (typeof value !== 'string') return field.type === 'select' && field.required ? (field.options?.[0]?.value ?? '') : '';
    return field.type === 'datetime' ? localTime(value, timeZone) : value;
  };
  return Object.fromEntries(
    fields.map((field) => {
      const value = content[field.key];
      if (field.type !== 'repeater') return [field.key, text(field, value)];
      const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
      return [
        field.key,
        rows.map((row) => Object.fromEntries((field.fields ?? []).map((child) => [child.key, text(child, row?.[child.key])]))),
      ];
    }),
  );
}

/** What is sent: trimmed, without empty answers and empty rows. */
export function toContentValues(fields: PortalField[], values: FormValues): Record<string, unknown> {
  const filled = (entries: [string, unknown][]) => entries.filter(([, value]) => value !== '');
  const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  return Object.fromEntries(
    fields.flatMap((field): [string, unknown][] => {
      const value = values[field.key];
      if (field.type !== 'repeater') return filled([[field.key, trimmed(value)]]);
      const rows = (Array.isArray(value) ? value : [])
        .map((row) => filled((field.fields ?? []).map((child) => [child.key, trimmed(row[child.key])])))
        .filter((row) => row.length > 0)
        .map((row) => Object.fromEntries(row));
      return rows.length > 0 ? [[field.key, rows]] : [];
    }),
  );
}

/** Acara also holds the plain date and place, used until there is a ceremony. */
export const groupValues = (event: PortalEvent, group: PortalGroup): FormValues => ({
  ...toFormValues(group.fields, event.content),
  ...(group.key === 'acara' && {
    eventDate: new Date(event.eventDate).toLocaleDateString('en-CA', { timeZone: HOME_ZONE }),
    locationDetails: event.locationDetails ?? '',
  }),
});

export function groupBody(group: PortalGroup, values: FormValues): GroupBody {
  const answers = toContentValues(group.fields, values);
  if (group.key !== 'acara' || answers.ceremonies) return { values: answers };
  return {
    values: answers,
    // An emptied date keeps the one the invitation has.
    ...(values.eventDate ? { eventDate: String(values.eventDate) } : {}),
    locationDetails: String(values.locationDetails ?? '').trim(),
  };
}

const TIME_AND_PLACE = ['startDateTime', 'endDateTime', 'venue', 'address'];

/** Whether guests who already know the time or place have to hear about this. */
export function scheduleChanged(before: GroupBody, after: GroupBody): boolean {
  const schedule = ({ values, eventDate, locationDetails }: GroupBody) =>
    JSON.stringify([
      values.timeZone,
      eventDate,
      locationDetails,
      Array.isArray(values.ceremonies)
        ? (values.ceremonies as FormRow[]).map((row) => TIME_AND_PLACE.map((key) => row[key] ?? ''))
        : [],
    ]);
  return schedule(before) !== schedule(after);
}
