import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PublicInvitationResponse } from '../types/public-invitation';
import { PREVIEW_UNIQUE_CODE } from '../preview/preview-sample-data';

require.extensions['.css'] = (module) => {
  module.exports = { card: 'card', radio: 'radio', choiceText: 'choiceText', submit: 'submit', select: 'select' };
};

let RsvpForm: typeof import('./rsvp-form').RsvpForm;
let demoRsvpAnswer: typeof import('./rsvp-form').demoRsvpAnswer;
before(async () => { ({ RsvpForm, demoRsvpAnswer } = await import('./rsvp-form')); });
function render(
  response: PublicInvitationResponse['rsvp']['response'],
  canRespond = true,
  pax = 1,
  maxPax = 3,
  extra?: Pick<PublicInvitationResponse['rsvp'], 'mealOptions' | 'mealChoice' | 'isGroup' | 'memberName'>,
) {
  return renderToStaticMarkup(React.createElement(RsvpForm, {
    uniqueCode: 'test-only-not-a-real-invitation', maxPax,
    initialRsvp: { response, canRespond, pax, ...extra },
  }));
}

describe('Shared RSVP presentation', () => {
  it('renders accessible existing choices and does not create a new RSVP workflow', () => {
    const html = render('PENDING');
    assert.match(html, /aria-label="Form konfirmasi kehadiran"/);
    assert.match(html, /class="card"/);
    assert.equal((html.match(/type="radio"/g) || []).length, 2);
    assert.match(html, /type="submit" disabled=""/);
    assert.doesNotMatch(html, /Berhasil!|<select/);
  });
  it('renders only the existing allowed pax range for an attending guest', () => {
    const html = render('YES', true, 2, 3);
    assert.equal((html.match(/<option /g) || []).length, 3);
    assert.match(html, /<option value="2" selected=""/);
    assert.match(html, /role="status"/);
  });
  it('does not expose pax selection when declined or limited to one person', () => {
    assert.doesNotMatch(render('NO'), /<select/);
    assert.doesNotMatch(render('YES', true, 1, 1), /<select/);
  });
  it('keeps closed RSVP read-only with the persisted response', () => {
    const html = render('YES', false, 2);
    assert.match(html, /RSVP sudah ditutup/);
    assert.match(html, /untuk 2 orang/);
    assert.doesNotMatch(html, /<form|<input|<button/);
  });
  it('ships explicit focus, checked, mobile, and reduced-motion styles without Tailwind', () => {
    const css = readFileSync(path.join(__dirname, 'rsvp-form.module.css'), 'utf8');
    assert.match(css, /\.radio:checked \+ \.choiceText/);
    assert.match(css, /\.radio:focus-visible \+ \.choiceText/);
    assert.match(css, /min-height: 48px/);
    assert.match(css, /max-width: 360px/);
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.doesNotMatch(css, /@apply|@tailwind/);
  });
  it('writes its messages in dark text on the cards with a light background', () => {
    const css = readFileSync(path.join(__dirname, 'rsvp-form.module.css'), 'utf8');
    for (const message of ['success', 'error']) {
      const rule = new RegExp(`([^}]*)\\.sekarKedaton \\.${message}\\s*\\{\\s*color: (#\\w+)`).exec(css);
      assert.ok(rule, message);
      assert.match(rule[1], new RegExp(`\\.light \\.${message}`));
    }
  });
  it('hides meal selector when event has no mealOptions or guest declined', () => {
    assert.doesNotMatch(render('YES', true, 1, 2, { mealOptions: [] }), /id="mealChoice"/);
    assert.doesNotMatch(render('NO', true, 1, 2, { mealOptions: ['Ayam', 'Vegetarian'] }), /id="mealChoice"/);
  });
  it('renders optional meal selector for attending guest when mealOptions exist', () => {
    const html = render('YES', true, 2, 3, {
      mealOptions: ['Paket Ayam', 'Vegetarian'],
      mealChoice: 'Vegetarian',
    });
    assert.match(html, /Pilihan Menu \(Opsional\)/);
    assert.match(html, /id="mealChoice"/);
    assert.match(html, /<option value="Paket Ayam">Paket Ayam<\/option>/);
    assert.match(html, /<option value="Vegetarian" selected="">Vegetarian<\/option>/);
  });
  it('notes previous meal choice if removed from event mealOptions and shows meal in closed RSVP', () => {
    const removed = render('YES', true, 1, 2, {
      mealOptions: ['Paket Ikan'],
      mealChoice: 'Paket Ayam',
    });
    assert.match(removed, /Pilihan sebelumnya: Paket Ayam/);

    const closed = render('YES', false, 2, 3, { mealChoice: 'Paket Ayam' });
    assert.match(closed, /untuk 2 orang \(Menu: Paket Ayam\)\./);
  });
  it('renders memberName input for group RSVP links and omits it for personal RSVP', () => {
    assert.doesNotMatch(render('PENDING'), /id="memberName"/);
    const groupHtml = render('PENDING', true, 1, 2, { isGroup: true });
    assert.match(groupHtml, /Nama Lengkap Anda/);
    assert.match(groupHtml, /id="memberName"/);
  });
  it('answers on the page itself in a demo, and never for a real invitation', () => {
    const rsvp = { response: 'PENDING' as const, pax: null, canRespond: true };
    for (const code of ['preview-tamu', 'simulasi-tamu', PREVIEW_UNIQUE_CODE]) {
      assert.deepEqual(demoRsvpAnswer(code, rsvp, { response: 'YES', pax: 2 }), { response: 'YES', pax: 2, canRespond: true });
      assert.deepEqual(demoRsvpAnswer(code, rsvp, { response: 'NO' }), { response: 'NO', pax: null, canRespond: true });
    }
    assert.equal(demoRsvpAnswer('aB3dE6fG', rsvp, { response: 'YES', pax: 2 }), null);
  });
});
