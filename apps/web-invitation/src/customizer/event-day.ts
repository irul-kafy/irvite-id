import type { CeremonyFormState, ClientCustomizationState } from './template-customizer';

const DAY_MS = 86_400_000;

/** The day of a filled-in time; empty while a year is still being typed. */
const dayOf = (time: string): string => (/^20\d\d-\d\d-\d\dT\d\d:\d\d/.test(time) ? time.slice(0, 10) : '');

/**
 * An end on the old day, or after the midnight that follows it, moves along with the start. A later
 * one may already be the client's own, so it moves only when it would come before the new start.
 */
function endFrom(end: string, oldDay: string, newDay: string): string {
  const nights = (Date.parse(dayOf(end)) - Date.parse(oldDay)) / DAY_MS;
  if (!(nights >= 0) || (nights > 1 && dayOf(end) >= newDay)) return end;
  return new Date(Date.parse(newDay) + nights * DAY_MS).toISOString().slice(0, 10) + end.slice(10);
}

/**
 * Changes one ceremony. The day of the first one is the day of the wedding: choosing it replaces
 * the sample day of the demo, and the other ceremonies of that day follow. A day typed digit by
 * digit passes other days on the way, so `beforeTyping` is what the new day is counted from.
 */
export function editCeremony(
  state: ClientCustomizationState,
  index: number,
  patch: Partial<CeremonyFormState>,
  beforeTyping?: Pick<ClientCustomizationState, 'ceremonies' | 'eventDay'> | null,
): ClientCustomizationState {
  if (beforeTyping && patch.startDateTime !== undefined) {
    const { ceremonies, eventDay } = beforeTyping;
    return editCeremony({ ...state, ceremonies, eventDay }, index, patch);
  }
  const before = state.ceremonies[index];
  const ceremonies = state.ceremonies.map((c, i) => (i === index ? { ...c, ...patch } : c));
  if (patch.startDateTime === undefined) return { ...state, ceremonies };

  const isFirst = index === 0;
  const newDay = dayOf(patch.startDateTime);
  const oldDay =
    dayOf(before.startDateTime) || (isFirst && state.eventDay) || dayOf(before.endDateTime);
  if (!newDay || newDay === oldDay) {
    // Typing a date empties the field halfway: remember which day the others are still on.
    return { ...state, ceremonies, ...(isFirst && oldDay ? { eventDay: oldDay } : {}) };
  }
  return {
    ...state,
    ceremonies: ceremonies.map((c, i) => {
      if (i === index) return { ...c, endDateTime: endFrom(c.endDateTime, oldDay, newDay) };
      if (!isFirst || !oldDay || dayOf(c.startDateTime) !== oldDay) return c;
      return {
        ...c,
        startDateTime: newDay + c.startDateTime.slice(10),
        endDateTime: endFrom(c.endDateTime, oldDay, newDay),
      };
    }),
    ...(isFirst ? { eventDay: newDay, eventDayChosen: true } : {}),
  };
}

/** The client says the day shown is the real one. */
export const keepEventDay = (state: ClientCustomizationState): ClientCustomizationState => ({
  ...state,
  eventDayChosen: true,
});

/** Which ceremony still needs a day from the client before this can be saved as an invitation. */
export function missingEventDate(
  state: ClientCustomizationState,
): { index: number; message: string } | null {
  const index = state.ceremonies.findIndex((c) => !dayOf(c.startDateTime));
  if (index >= 0) {
    return { index, message: `Isi dulu tanggal dan jam ${state.ceremonies[index].title.trim() || 'acara ini'}.` };
  }
  if (state.eventDayChosen) return null;
  const day = state.ceremonies[0] ? dayOf(state.ceremonies[0].startDateTime) : '';
  const shown = day
    ? new Date(day).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
  return { index: 0, message: `Isi dulu tanggal acara Anda.${shown ? ` ${shown} di sini baru contoh.` : ''}` };
}
