import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadClientOrders, orderDetailLine, orderStatusLabel, type ClientOrder } from './client-orders';
import { ClientOrdersView } from './client-orders-section';

const order: ClientOrder = {
  referenceCode: 'IRV-AAAAAA',
  title: 'Pernikahan Dimas & Laras',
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

describe('loading the orders', () => {
  const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

  it('returns the list', async () => {
    assert.deepEqual(await loadClientOrders(reply(200, [order])), [order]);
  });

  it('reports a failure instead of an empty list', async () => {
    assert.equal(await loadClientOrders(reply(500, { message: 'x' })), null);
    assert.equal(await loadClientOrders(reply(200, { message: 'x' })), null);
    assert.equal(
      await loadClientOrders(async () => {
        throw new Error('offline');
      }),
      null,
    );
  });
});

describe('Pesanan Saya', () => {
  const render = (orders: ClientOrder[] | null | undefined) =>
    plain(renderToStaticMarkup(ClientOrdersView({ orders })));

  it('shows each order with its code, couple, detail and status', () => {
    const html = render([order]);
    for (const text of [
      'Pesanan Saya (1)',
      'IRV-AAAAAA',
      'Pernikahan Dimas &amp; Laras',
      'Signature · Rp 499.000 · 24 Des 2026',
      'Menunggu konfirmasi',
    ]) {
      assert.ok(html.includes(text), `"${text}" tidak tampil`);
    }
  });

  it('keeps an order whose event is gone', () => {
    assert.ok(render([{ ...order, title: null }]).includes('IRV-AAAAAA'));
  });

  it('says when there is no order yet', () => {
    assert.ok(render([]).includes('Belum ada pesanan. Pesanan yang Anda kirim setelah masuk akun akan tampil di sini.'));
  });

  it('says when the orders cannot be loaded', () => {
    assert.ok(render(null).includes('Pesanan belum bisa dimuat. Muat ulang halaman.'));
  });

  it('says it is loading before the answer arrives', () => {
    assert.ok(render(undefined).includes('Memuat pesanan...'));
  });
});
