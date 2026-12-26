import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPasswordResetUrl,
  buildPasswordResetWhatsApp,
  buildStaleDraftWhatsApp,
  contactLine,
  requestClientAccounts,
} from './client-accounts';
import { proxy, config } from '../../proxy';
import { NextRequest } from 'next/server';

describe('the password reset link', () => {
  const url = buildPasswordResetUrl('https://irvite.test', 'abc-DEF_1');

  it('carries the token after the #, where servers never see it', () => {
    assert.equal(url, 'https://irvite.test/atur-ulang-sandi#token=abc-DEF_1');
  });

  it('is written into a WhatsApp message for that client', () => {
    const link = new URL(buildPasswordResetWhatsApp('081234567890', 'Sifa', url) ?? '');
    assert.equal(link.origin + link.pathname, 'https://wa.me/6281234567890');
    const text = link.searchParams.get('text') ?? '';
    for (const part of ['Sifa', url, '30 menit', 'satu kali']) assert.ok(text.includes(part), part);
  });

  it('has no WhatsApp button for an account without a number', () => {
    assert.equal(buildPasswordResetWhatsApp(null, 'Sifa', url), null);
  });
});

describe('the message about an old draft', () => {
  it('names the client and the invitation, for a client with a number', () => {
    const link = new URL(buildStaleDraftWhatsApp('081234567890', 'Sifa', 'Pernikahan Sifa & Adi') ?? '');
    assert.equal(link.pathname, '/6281234567890');
    const text = link.searchParams.get('text') ?? '';
    for (const part of ['Sifa', 'Pernikahan Sifa & Adi']) assert.ok(text.includes(part), part);
    assert.equal(buildStaleDraftWhatsApp(null, 'Sifa', 'x'), null);
  });
});

describe('asking the admin server', () => {
  const reply = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

  it('gives the data, or words to show', async () => {
    assert.deepEqual(await requestClientAccounts('', undefined, reply(200, { a: 1 })), { ok: true, data: { a: 1 } });
    assert.deepEqual(await requestClientAccounts('', undefined, reply(400, { message: 'Nonaktif.' })), {
      ok: false, status: 400, message: 'Nonaktif.',
    });
    const broken = await requestClientAccounts('', undefined, reply(500, { message: 'Internal Server Error' }));
    assert.equal(!broken.ok && broken.message, 'Terjadi gangguan di server. Coba lagi.');
    const offline = await requestClientAccounts('', undefined, (async () => {
      throw new Error('x');
    }) as typeof fetch);
    assert.equal(!offline.ok && offline.status, 0);
  });
});

describe('the contact of an account', () => {
  it('names what is known', () => {
    assert.equal(contactLine({ phone: '62812', email: 'a@b.c' }), '+62812 · a@b.c');
    assert.equal(contactLine({ phone: null, email: 'a@b.c' }), 'a@b.c');
    assert.equal(contactLine({ phone: null, email: null }), 'Tanpa kontak');
  });
});

describe('where Akun Klien appears', () => {
  it('needs an admin session', () => {
    assert.ok(config.matcher.includes('/client-accounts/:path*'));
    const res = proxy(new NextRequest('http://localhost:3001/client-accounts'));
    assert.match(res.headers.get('location') ?? '', /\/login$/);
  });

  it('is in the menu of a super admin only', () => {
    const shell = readFileSync(new URL('../../components/admin-shell.tsx', import.meta.url), 'utf8');
    assert.match(shell, /href: '\/client-accounts'/);
    assert.match(shell, /item\.id === 'staff' \|\| item\.id === 'client-accounts'\) \{\s+return userRole === 'SUPER_ADMIN'/);
  });

  it('never keeps the reset token in the browser', () => {
    const page = readFileSync(new URL('./client-accounts-client.tsx', import.meta.url), 'utf8');
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(page));
  });
});
