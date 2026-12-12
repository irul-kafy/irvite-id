import type { NormalizedCanvasElement } from '../../utils/config-normalizer';

/** Resolved invitation values that text elements can bind to. */
export interface BindingContext {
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
    default:
      return el.text || '';
  }
}
