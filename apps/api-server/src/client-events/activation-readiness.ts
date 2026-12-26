import { DEFAULT_TIME_ZONE } from '../events/event-schedule';

export interface ActivationNeed {
  code: 'DESIGN' | 'NAMES' | 'DATE';
  message: string;
}

/** en-CA writes dates as 2027-05-01, which also sorts by date. */
const dayOf = (date: Date) =>
  date.toLocaleDateString('en-CA', { timeZone: DEFAULT_TIME_ZONE });

/** The first thing that still keeps a client from ordering, or null. */
export function whatActivationNeeds(
  event: {
    designLive: boolean;
    content: Record<string, unknown>;
    eventDate: Date;
  },
  now = new Date(),
): ActivationNeed | null {
  if (!event.designLive) {
    return {
      code: 'DESIGN',
      message: 'Pilih desain undangan dulu di menu Tampilan.',
    };
  }
  if (!event.content.partnerOneName || !event.content.partnerTwoName) {
    return { code: 'NAMES', message: 'Isi nama kedua mempelai dulu.' };
  }
  if (dayOf(event.eventDate) < dayOf(now)) {
    return {
      code: 'DATE',
      message: 'Tanggal acara sudah lewat. Perbarui dulu di bagian Acara.',
    };
  }
  return null;
}
