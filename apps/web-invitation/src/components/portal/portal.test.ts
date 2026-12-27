import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardView } from './dashboard-view';
import { HelpView } from './help-view';
import { sendToPortal } from './portal-api';
import { portalEvent, portalOrder } from './portal-fixture';
import { portalMenu } from './portal-menu';

const dashboard = (over: Parameters<typeof portalEvent>[0] = {}) =>
  renderToStaticMarkup(createElement(DashboardView, { event: portalEvent(over), origin: 'https://irvite.test' }));

describe('sendToPortal', () => {
  const answer = (status: number, body: unknown = {}) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const request = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(status === 204 ? null : JSON.stringify(body), { status });
    }) as typeof fetch;
    return { calls, request };
  };

  it('sends JSON and returns the answer', async () => {
    const { calls, request } = answer(200, { slug: 'rina' });
    const result = await sendToPortal('ev-1/slug', { method: 'PATCH', body: { slug: 'rina' } }, request);
    assert.deepEqual(result, { ok: true, data: { slug: 'rina' } });
    assert.equal(calls[0].url, '/api/client/events/ev-1/slug');
    assert.equal(calls[0].init.body, '{"slug":"rina"}');
    assert.equal(new Headers(calls[0].init.headers).get('content-type'), 'application/json');
  });

  it('leaves the form boundary of a file to the browser', async () => {
    const { calls, request } = answer(201, { id: 'm-1' });
    const form = new FormData();
    await sendToPortal('ev-1/media', { method: 'POST', body: form }, request);
    assert.equal(calls[0].init.body, form);
    assert.equal(new Headers(calls[0].init.headers).get('content-type'), null);
  });

  it('accepts an answer without content', async () => {
    assert.deepEqual(await sendToPortal('ev-1/template', { method: 'PUT' }, answer(204).request), {
      ok: true,
      data: null,
    });
  });

  it('tells being signed out from a refusal and keeps its code', async () => {
    const out = await sendToPortal('ev-1', {}, answer(401, { message: 'x' }).request);
    assert.equal(!out.ok && out.signedOut, true);
    const taken = await sendToPortal('ev-1/slug', {}, answer(409, { message: 'Sudah dipakai.', code: 'SLUG_TAKEN' }).request);
    assert.deepEqual(taken, { ok: false, signedOut: false, status: 409, message: 'Sudah dipakai.', code: 'SLUG_TAKEN' });
  });

  it('never shows developer text', async () => {
    const messages = [
      await sendToPortal('x', {}, answer(400, { message: ['slug must be a string'] }).request),
      await sendToPortal('x', {}, answer(500, { message: 'Internal server error' }).request),
      await sendToPortal('x', {}, answer(429, { message: 'ThrottlerException: Too Many Requests' }).request),
      await sendToPortal('x', {}, answer(413, { message: 'File too large' }).request),
      await sendToPortal('x', {}, (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch),
    ].map((result) => (result.ok ? '' : result.message));
    assert.deepEqual(messages, [
      'Isian belum benar. Periksa lagi.',
      'Server sedang bermasalah. Coba lagi sebentar lagi.',
      'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.',
      'Berkasnya terlalu besar.',
      'Tidak terhubung ke server. Periksa internet Anda, lalu coba lagi.',
    ]);
  });
});

describe('the menu', () => {
  it('lists Dasbor, Tampilan, Isi, Tamu, and Bantuan in order', () => {
    const items = portalMenu(portalEvent());
    assert.deepEqual(
      items.map(({ key }) => key),
      ['dasbor', 'tampilan', 'isi', 'tamu', 'bantuan'],
    );
    const isi = items.find(({ key }) => key === 'isi');
    assert.equal(isi?.label, 'Isi');
    assert.equal(isi?.href, '/undangan-saya/ev-1/data');
    const tampilan = items.find(({ key }) => key === 'tampilan');
    assert.deepEqual(tampilan?.covers, []);
    const guests = items.find(({ key }) => key === 'tamu');
    assert.equal(guests?.href, '/undangan-saya/ev-1/tamu');
  });

  it('keeps Tamu inside the portal even when managePath is null', () => {
    assert.deepEqual(
      portalMenu(portalEvent({ managePath: null })).map(({ key }) => key),
      ['dasbor', 'tampilan', 'isi', 'tamu', 'bantuan'],
    );
  });
});

describe('Dasbor', () => {
  it('lists what is still to do and links to the place to do it', () => {
    const html = dashboard({ checklist: { mempelai: true, acara: false, desain: true, tamu: false, aktivasi: false } });
    assert.match(html, /2 dari 5 selesai/);
    assert.match(html, /href="\/undangan-saya\/ev-1\/data\?bagian=acara"/);
    assert.match(html, /href="\/undangan-saya\/ev-1\/aktifkan"/);
    assert.match(html, /href="\/undangan-saya\/ev-1\/tamu"/);
  });

  it('keeps Bagikan locked, with the reason, until the invitation is active', () => {
    const locked = dashboard();
    assert.match(locked, /Link bisa dibagikan setelah undangan aktif/);
    assert.doesNotMatch(locked, /https:\/\/irvite\.test\/e\/rina-budi/);

    const open = dashboard({ status: 'PUBLISHED', isLive: true, isActivated: true });
    assert.match(open, /https:\/\/irvite\.test\/e\/rina-budi/);
    assert.match(open, /Salin link/);
    assert.match(open, /https:\/\/wa\.me\/\?text=/);
    assert.doesNotMatch(open, /Link bisa dibagikan setelah/);
  });

  it('tells a client who has paid that the link waits for the admin', () => {
    const paid = dashboard({ isActivated: true, order: portalOrder({ status: 'PAID' }) });
    assert.match(paid, /Pembayaran sudah diterima\. Link bisa dibagikan setelah admin menerbitkan undangan\./);
    assert.doesNotMatch(paid, /Salin link|Pilih paket/);
  });

  it('says what keeps the invitation from being activated', () => {
    const html = dashboard({ activationNeeds: { code: 'DATE', message: 'Tanggal acara sudah lewat.' } });
    assert.match(html, /Tanggal acara sudah lewat\./);
    assert.match(html, /href="\/undangan-saya\/ev-1\/data\?bagian=acara"/);
  });

  it('shows a waiting order instead of asking to activate again', () => {
    const html = dashboard({ order: portalOrder() });
    assert.match(html, /IRV-AAAAAA/);
    assert.match(html, /Menunggu pembayaran/);
    assert.match(html, /Lihat pesanan/);
  });

  it('asks again after an order was cancelled', () => {
    const html = dashboard({ order: portalOrder({ status: 'CANCELLED' }) });
    assert.match(html, /Aktifkan undangan/);
    assert.doesNotMatch(html, /Lihat pesanan/);
  });

  it('explains an invitation that can only be read', () => {
    const html = dashboard({ status: 'PUBLISHED', readOnly: true, isActivated: true, activeUntil: '2026-01-01T00:00:00.000Z' });
    assert.match(html, /Masa aktif undangan sudah habis/);
    assert.doesNotMatch(html, /Salin link/);
  });

  it('opens for an invitation without a design', () => {
    const html = dashboard({ template: null, designLive: false, checklist: { ...portalEvent().checklist, desain: false } });
    assert.match(html, /Pilih desain/);
    assert.match(html, /href="\/undangan-saya\/ev-1\/tampilan"/);
  });

  it('counts the answers of the guests', () => {
    const pre = dashboard({ stats: { guests: 12, yes: 7, no: 2, unanswered: 3, wishes: 4, attended: 0 } });
    assert.match(pre, /<b>7<\/b><span>Akan hadir<\/span>/);
    assert.match(pre, /<b>4<\/b><span>Ucapan<\/span>/);
    assert.match(pre, /<b>12<\/b><span>Tamu diundang<\/span>/);
    const live = dashboard({ stats: { guests: 12, yes: 7, no: 2, unanswered: 3, wishes: 4, attended: 1 } });
    assert.match(live, /<b>1<\/b><span>Sudah datang<\/span>/);
    // Tahap 1 omits Hadiah tile (Tahap 5).
    assert.doesNotMatch(pre, /<span>Hadiah<\/span>/);
  });

  it('omits the old prt-hero card and starts directly with the activation strip', () => {
    const html = dashboard();
    assert.doesNotMatch(html, /class="prt-hero"/);
    assert.match(html, /^<section class="prt-strip">/);
  });
});

describe('Bantuan', () => {
  it('answers the common questions', () => {
    const html = renderToStaticMarkup(createElement(HelpView));
    assert.match(html, /Kapan undangan bisa dibuka tamu\?/);
  });
});
