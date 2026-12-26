import { getGeneralContactUrl } from '@/utils/contact';
import { getPackageDisplayLabel } from 'pricing';
import type { ClientOrder } from '../client-orders';

/** An order with a package that waits for the team or the payment; asking again changes nothing. */
export function isWaitingOrder(order: ClientOrder | null): order is ClientOrder {
  if (!order) return false;
  return order.status === 'AWAITING_PAYMENT' || (order.status === 'DRAFT' && order.packageCode !== 'UNSELECTED');
}

/** Opens the chat with the admin; the client presses send. */
export function activationChatUrl(title: string, order: ClientOrder): string | null {
  const price = order.priceAmount > 0 ? ` (Rp ${order.priceAmount.toLocaleString('id-ID')})` : '';
  return getGeneralContactUrl(
    [
      'Halo IRVITE, saya ingin mengaktifkan undangan.',
      '',
      `Kode pesanan: ${order.referenceCode}`,
      `Undangan: ${title}`,
      `Paket: ${getPackageDisplayLabel(order.packageCode)}${price}`,
      '',
      'Mohon info pembayarannya.',
    ].join('\n'),
  );
}
