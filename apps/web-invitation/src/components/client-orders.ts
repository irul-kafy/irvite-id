import { getPackageDisplayLabel } from 'pricing';

export interface ClientOrder {
  referenceCode: string;
  /** Null when the event was removed. */
  title: string | null;
  packageCode: string;
  priceAmount: number;
  status: string;
  createdAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Menunggu konfirmasi',
  AWAITING_PAYMENT: 'Menunggu pembayaran',
  PAID: 'Lunas',
  IN_PROGRESS: 'Sedang dikerjakan',
  LIVE: 'Undangan aktif',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};

export function orderStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function orderDetailLine(order: ClientOrder): string {
  return [
    getPackageDisplayLabel(order.packageCode),
    order.priceAmount > 0 ? rupiah.format(order.priceAmount) : null,
    new Date(order.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** `null` when the list cannot be loaded, so it is not mistaken for having no orders. */
export async function loadClientOrders(request: typeof fetch = fetch): Promise<ClientOrder[] | null> {
  try {
    const res = await request('/api/client-auth/orders', { cache: 'no-store' });
    const data: unknown = res.ok ? await res.json() : null;
    return Array.isArray(data) ? (data as ClientOrder[]) : null;
  } catch {
    return null;
  }
}
