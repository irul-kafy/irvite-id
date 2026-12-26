import { formatCeremonyDate, formatCeremonyTimeRange } from '../datetime-formatter';
import { safeHttpsUrl } from './interaction-actions';

/** One entry of the couple's story ("Cerita"). */
export interface StoryItem {
  year: string;
  title: string;
  description: string;
}

/** One ceremony of the day ("Susunan acara"), already formatted for the guest. */
export interface ScheduleItem {
  title: string;
  /** Empty when `time` already names the days. */
  date: string;
  time: string;
  venue: string;
  address: string;
  mapsUrl: string | null;
}

/** Same limits as the event content form. */
const MAX_STORY = 6;
const MAX_SCHEDULE = 4;

/** Trimmed text of a content field; anything that is not text is empty. */
export const contentText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** The entries of a content list as records; a wrong shape is an empty list or record. */
export function contentList(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (item !== null && typeof item === 'object' ? (item as Record<string, unknown>) : {}));
}

export function readStory(value: unknown): StoryItem[] {
  return contentList(value)
    .map((item) => ({
      year: contentText(item.year),
      title: contentText(item.title),
      description: contentText(item.description),
    }))
    .filter((item) => item.title || item.description)
    .slice(0, MAX_STORY);
}

export function readSchedule(value: unknown, timeZone: string | null): ScheduleItem[] {
  return contentList(value)
    .map((item) => {
      const start = contentText(item.startDateTime);
      const date = formatCeremonyDate(start, timeZone);
      const time = formatCeremonyTimeRange(start, contentText(item.endDateTime), timeZone);
      return {
        title: contentText(item.title),
        // A range over two days names both days itself.
        date: date && time.startsWith(date) ? '' : date,
        time,
        venue: contentText(item.venue),
        address: contentText(item.address),
        mapsUrl: safeHttpsUrl(contentText(item.mapsUrl)),
      };
    })
    .filter((item) => item.title || item.venue)
    .slice(0, MAX_SCHEDULE);
}
