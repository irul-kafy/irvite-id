import type { NormalizedCanvasElement } from '../../utils/config-normalizer';
import { eventDatePart, formatCeremonyTime, parseEventLocalDateTime } from '../datetime-formatter';
import { contentList, contentText } from './event-lists';

/** Couple data a text element can bind to (Fase F4). Empty when the couple has not filled it in. */
export interface ContentBindings {
  partnerOneFullName: string;
  partnerTwoFullName: string;
  partnerOneFamily: string;
  partnerTwoFamily: string;
  statement: string;
  prayer: string;
  prayerSource: string;
  secondEventName: string;
  secondEventTime: string;
  secondEventVenue: string;
  secondEventAddress: string;
}

/** Resolved invitation values that text elements can bind to. */
export interface BindingContext extends ContentBindings {
  coupleTitle: string;
  partnerOneName: string;
  partnerTwoName: string;
  eventDate: string;
  eventTime: string;
  locationName: string;
  locationAddress: string;
  guestName?: string;
  introText: string;
  closingText?: string;
}

/** Bound texts the couple writes over several lines: their line breaks show. */
export const MULTILINE_BINDINGS: ReadonlySet<NormalizedCanvasElement['bindingKey']> = new Set([
  'partnerOneFamily',
  'partnerTwoFamily',
  'statement',
  'prayer',
  'secondEventAddress',
]);

export function contentBindings(
  content: Record<string, unknown>,
  timeZone: string | null,
  eventDate: string,
): ContentBindings {
  const second = contentList(content.ceremonies)[1] ?? {};
  const start = contentText(second.startDateTime);
  const day = eventDatePart(start, timeZone);
  const eventDay = eventDatePart(eventDate, timeZone);
  return {
    partnerOneFullName: contentText(content.partnerOneFullName),
    partnerTwoFullName: contentText(content.partnerTwoFullName),
    partnerOneFamily: contentText(content.partnerOneFamily),
    partnerTwoFamily: contentText(content.partnerTwoFamily),
    statement: contentText(content.statement),
    prayer: contentText(content.prayer),
    prayerSource: contentText(content.prayerSource),
    secondEventName: contentText(second.title),
    // On another day than the event date, the time alone would send guests on the wrong day.
    secondEventTime:
      day && eventDay && day !== eventDay
        ? (parseEventLocalDateTime(start, timeZone)?.fullFormatted ?? '')
        : formatCeremonyTime(start, timeZone),
    secondEventVenue: contentText(second.venue),
    secondEventAddress: contentText(second.address),
  };
}

type BindableElement = Pick<NormalizedCanvasElement, 'bindingKey' | 'text' | 'fallbackText'>;

/** Value of a data-bound text element; unbound elements show their own text. */
export function resolveBindingText(el: BindableElement, ctx: BindingContext): string {
  const orFallback = (value: string) => value || (el.fallbackText ?? el.text ?? '');
  switch (el.bindingKey) {
    case 'coupleTitle':
      return ctx.coupleTitle;
    case 'eventDate':
      return ctx.eventDate;
    case 'guestName':
      return ctx.guestName ? `Kepada Yth. ${ctx.guestName}` : 'Kepada Yth. Tamu Undangan';
    case 'introText':
      return ctx.introText || 'Dengan memohon rahmat dan ridho-Nya, kami mengundang Anda.';
    case 'closingText':
      return ctx.closingText || 'Terima kasih atas doa restu Anda.';
    case 'partnerOneName':
      return orFallback(ctx.partnerOneName);
    case 'partnerTwoName':
      return orFallback(ctx.partnerTwoName);
    case 'eventTime':
      return orFallback(ctx.eventTime);
    case 'locationName':
      return orFallback(ctx.locationName);
    case 'locationAddress':
      return orFallback(ctx.locationAddress);
    case 'partnerOneFullName':
    case 'partnerTwoFullName':
    case 'partnerOneFamily':
    case 'partnerTwoFamily':
    case 'statement':
    case 'prayer':
    case 'prayerSource':
    case 'secondEventName':
    case 'secondEventTime':
    case 'secondEventVenue':
    case 'secondEventAddress':
      return orFallback(ctx[el.bindingKey]);
    default:
      return el.text || '';
  }
}
