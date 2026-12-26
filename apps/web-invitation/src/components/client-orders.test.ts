import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { orderDetailLine, orderStatusLabel, type ClientOrder } from './client-orders';

const order: ClientOrder = {
  referenceCode: 'IRV-AAAAAA',
  packageCode: 'SIGNATURE',
  priceAmount: 499000,
  status: 'DRAFT',
  createdAt: '2026-12-24T03:00:00.000Z',
};

// id-ID currency uses a non-breaking space after "Rp".
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('order status for the client', () => {
  it('uses words a customer understands', () => {
    assert.deepEqual(
      ['DRAFT', 'AWAITING_PAYMENT', 'PAID', 'IN_PROGRESS', 'LIVE', 'COMPLETED', 'CANCELLED'].map(orderStatusLabel),
      [
        'Menunggu konfirmasi',
        'Menunggu pembayaran',
        'Lunas',
        'Sedang dikerjakan',
        'Undangan aktif',
        'Selesai',
        'Dibatalkan',
      ],
    );
  });

  it('shows an unknown status as it is', () => {
    assert.equal(orderStatusLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
  });
});

describe('order detail line', () => {
  it('names the package, price and date', () => {
    assert.equal(plain(orderDetailLine(order)), 'Signature · Rp 499.000 · 24 Des 2026');
  });

  it('leaves the price out while no package is chosen', () => {
    assert.equal(
      orderDetailLine({ ...order, packageCode: 'UNSELECTED', priceAmount: 0 }),
      'Paket belum dipilih · 24 Des 2026',
    );
  });
});
