import { getGeneralContactUrl } from '@/utils/contact';
import {
  calculateOrderPrice,
  getPackageDisplayLabel,
  type MasterPricingConfig,
  type OrderPricingOptionsInput,
  type SelectablePackageCode,
} from 'pricing';
import type { ClientOrder } from '../client-orders';
import { contentHref, portalHome } from './portal-menu';

/** Where a client fixes what still keeps the invitation from being activated. */
export const NEED_PLACES = {
  DESIGN: { label: 'Pilih desain', href: (id: string) => `${portalHome(id)}/tampilan` },
  NAMES: { label: 'Isi nama mempelai', href: (id: string) => contentHref(id, 'mempelai') },
  DATE: { label: 'Perbarui tanggal', href: (id: string) => contentHref(id, 'acara') },
} as const;

/** The same calculation as the server's, which decides the price in the end. */
export const packageTotal = (
  packageCode: SelectablePackageCode,
  options: OrderPricingOptionsInput,
  masterConfig: MasterPricingConfig,
): number => calculateOrderPrice({ packageCode, options, capacityTier: options.capacityTier, masterConfig }).total;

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
