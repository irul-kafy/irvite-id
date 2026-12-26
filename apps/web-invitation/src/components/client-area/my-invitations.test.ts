import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { invitationStatus, loadMyInvitations, type ClientEventItem, type MyInvitations } from './my-invitations';
import { MyInvitationsView } from './my-invitations-view';

const order = {
  referenceCode: 'IRV-AAAAAA',
  packageCode: 'SIGNATURE',
  priceAmount: 499000,
  status: 'DRAFT',
  createdAt: '2026-12-24T03:00:00.000Z',
};
const item: ClientEventItem = {
  id: 'ev-1',
  title: 'Pernikahan Dimas & Laras',
  slug: 'dimas-laras',
  status: 'DRAFT',
  isLive: false,
  eventDate: '2027-05-01T00:00:00.000Z',
  activeUntil: '2027-10-28T00:00:00.000Z',
  templateName: 'Ivory Garden',
  managePath: '/kelola/ev-1~kunci',
  order,
};

describe('the status of an invitation', () => {
  const cases: [string, Partial<ClientEventItem>, string, string][] = [
    ['live', { status: 'PUBLISHED', isLive: true }, 'Undangan aktif', 'live'],
    ['expired', { status: 'PUBLISHED', isLive: false }, 'Masa aktif habis', 'off'],
    ['archived', { status: 'ARCHIVED' }, 'Diarsipkan', 'off'],
    ['just ordered', {}, 'Menunggu konfirmasi', 'wait'],
    ['waiting for payment', { order: { ...order, status: 'AWAITING_PAYMENT' } }, 'Menunggu pembayaran', 'wait'],
    ['cancelled', { order: { ...order, status: 'CANCELLED' } }, 'Dibatalkan', 'off'],
    // The order may already be done while the team still prepares the page.
    ['ordered as live, not published', { order: { ...order, status: 'LIVE' } }, 'Sedang dikerjakan', 'wait'],
    ['without an order', { order: null }, 'Belum aktif', 'wait'],
  ];
  for (const [name, over, label, tone] of cases) {
    it(name, () => assert.deepEqual(invitationStatus({ ...item, ...over }), { label, tone }));
  }
});

describe('loading the invitations', () => {
  const reply = (events: [number, unknown], drafts: [number, unknown] = [200, []]) =>
    (async (url: string) => {
      const [status, body] = String(url).includes('drafts') ? drafts : events;
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;

  it('returns invitations, other orders and drafts', async () => {
    const draft = { id: 'd-1' };
    assert.deepEqual(await loadMyInvitations(reply([200, { events: [item], orphanOrders: [order] }], [200, [draft]])), {
      phase: 'ready',
      events: [item],
      orphanOrders: [order],
      drafts: [draft],
    });
  });

  it('tells being signed out from a problem', async () => {
    assert.deepEqual(await loadMyInvitations(reply([401, {}])), { phase: 'signed-out' });
    assert.deepEqual(await loadMyInvitations(reply([500, {}])), { phase: 'failed' });
    assert.deepEqual(await loadMyInvitations(reply([200, { message: 'x' }])), { phase: 'failed' });
    assert.deepEqual(
      await loadMyInvitations((async () => {
        throw new Error('offline');
      }) as typeof fetch),
      { phase: 'failed' },
    );
  });

  it('still shows the invitations when only the drafts fail', async () => {
    const result = await loadMyInvitations(reply([200, { events: [item], orphanOrders: [] }], [500, {}]));
    assert.equal(result.phase === 'ready' && result.drafts, null);
  });
});

describe('Undangan Saya', () => {
  const render = (state: MyInvitations | { phase: 'loading' }) =>
    renderToStaticMarkup(
      createElement(MyInvitationsView, { state, onSignIn: () => {}, onRetry: () => {}, onDeleteDraft: async () => true }),
    ).replace(/\u00a0/g, ' ');
  const ready = (over: Partial<Extract<MyInvitations, { phase: 'ready' }>> = {}) =>
    render({ phase: 'ready', events: [], orphanOrders: [], drafts: [], ...over });

  it('shows an ordered invitation with its guests page, but no public link yet', () => {
    const html = ready({ events: [item] });
    for (const text of ['Pernikahan Dimas &amp; Laras', '1 Mei 2027', 'Ivory Garden', 'IRV-AAAAAA', 'Rp 499.000', 'Menunggu konfirmasi', 'href="/kelola/ev-1~kunci"', 'Kelola tamu']) {
      assert.ok(html.includes(text), text);
    }
    assert.ok(!html.includes('/e/dimas-laras'));
  });

  it('opens the portal of every invitation', () => {
    assert.ok(ready({ events: [{ ...item, managePath: null }] }).includes('href="/undangan-saya/ev-1"'));
  });

  it('links a live invitation', () => {
    const html = ready({ events: [{ ...item, status: 'PUBLISHED', isLive: true }] });
    assert.ok(html.includes('href="/e/dimas-laras"'));
    assert.ok(html.includes('Aktif sampai 28 Oktober 2027'));
  });

  it('has no guests button when the page is switched off', () => {
    assert.ok(!ready({ events: [{ ...item, managePath: null }] }).includes('Kelola tamu'));
  });

  it('keeps orders whose invitation is gone', () => {
    const html = ready({ orphanOrders: [{ ...order, referenceCode: 'IRV-BBBBBB' }] });
    assert.ok(html.includes('IRV-BBBBBB'));
    assert.ok(html.includes('Pesanan lain'));
  });

  it('opens a saved draft in its own template', () => {
    const draft = { id: 'd-1', templateSlug: 'ivory-garden', title: 'A & B', themeCode: 'IVORY', updatedAt: '2026-12-24T03:00:00.000Z' };
    assert.ok(ready({ drafts: [draft] }).includes('/templates/ivory-garden/demo?customize=1&amp;draft=d-1'));
    assert.ok(
      ready({ drafts: [{ ...draft, templateSlug: 'custom-9' }] }).includes('/templates/custom/9?customize=1&amp;draft=d-1'),
    );
  });

  it('invites a new client to make the first one', () => {
    const html = ready();
    assert.ok(html.includes('Belum ada undangan'));
    assert.ok(html.includes('href="/undangan-saya/baru"'));
    assert.ok(!html.includes('Pesanan lain') && !html.includes('Draft'));
  });

  it('has words for loading, being signed out and failing', () => {
    assert.ok(render({ phase: 'loading' }).includes('Memuat undangan'));
    assert.ok(render({ phase: 'signed-out' }).includes('Masuk / Daftar'));
    const failed = render({ phase: 'failed' });
    assert.ok(failed.includes('role="alert"') && failed.includes('Coba lagi'));
    assert.ok(!failed.includes('Belum ada undangan'));
  });
});
