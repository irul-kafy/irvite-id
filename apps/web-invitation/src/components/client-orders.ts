import { getPackageDisplayLabel } from 'pricing';

export interface ClientOrder {
  referenceCode: string;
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
