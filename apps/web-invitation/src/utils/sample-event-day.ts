const DAY_MS = 86_400_000;
const JAKARTA_OFFSET_MS = 7 * 3_600_000;
const DAYS_AHEAD = 90;

/**
 * The day (YYYY-MM-DD) of every sample wedding: the first Sunday at least 90 days from today in
 * Jakarta, so a demo never shows a wedding that is over.
 *
 * Samples only, never the date of a real invitation. It reads the clock, so on a page call it on the
 * server and pass the day down: a browser that asks again may get another day than the server did.
 */
export function sampleEventDay(now: Date = new Date()): string {
  const today = Math.floor((now.getTime() + JAKARTA_OFFSET_MS) / DAY_MS);
  const earliest = new Date((today + DAYS_AHEAD) * DAY_MS);
  earliest.setUTCDate(earliest.getUTCDate() + ((7 - earliest.getUTCDay()) % 7));
  return earliest.toISOString().slice(0, 10);
}
