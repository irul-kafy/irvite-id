import test from 'node:test';
import assert from 'node:assert';
import {
  safeHttpsUrl,
  normalizeWhatsappPhone,
  buildWhatsappUrl,
  buildMapsUrl,
  buildIcs,
  legacyInteraction,
  effectiveInteraction,
  pressClassNames,
} from './interaction-actions';

test('safeHttpsUrl', () => {
  assert.strictEqual(safeHttpsUrl('https://a.com/x'), 'https://a.com/x');
  for (const bad of [
    'javascript:alert(1)', 'data:x', 'http://a.com', '//a.com', 'https://a b', '',
    'https://user:pw@a.com', 'https:///x', 'HTTPS://a.com', ' https://a.com', 'https://a.com\n',
  ]) {
    assert.strictEqual(safeHttpsUrl(bad), null, bad);
  }
});

test('normalizeWhatsappPhone', () => {
  assert.strictEqual(normalizeWhatsappPhone('+62 812-3456-7890'), '6281234567890');
  assert.strictEqual(normalizeWhatsappPhone('0812 3456 7890'), '6281234567890');
  assert.strictEqual(normalizeWhatsappPhone('12'), null);
  assert.strictEqual(normalizeWhatsappPhone(''), null);
});

test('phone prefixes', () => {
  assert.strictEqual(normalizeWhatsappPhone('0062 812 3456 7890'), '6281234567890');
  assert.strictEqual(normalizeWhatsappPhone('+62 0812 3456 7890'), '6281234567890');
});

test('builders never throw on lone surrogates', () => {
  assert.strictEqual(buildWhatsappUrl('0812345678', 'a\ud83d'), null);
  assert.strictEqual(buildMapsUrl('a\ud83d'), null);
  assert.ok(buildMapsUrl('x'.repeat(199) + '😀'));
});

test('buildWhatsappUrl', () => {
  assert.strictEqual(
    buildWhatsappUrl('0812345678', 'Halo & selamat'),
    'https://wa.me/62812345678?text=Halo%20%26%20selamat',
  );
  assert.strictEqual(buildWhatsappUrl('0812345678'), 'https://wa.me/62812345678');
  assert.strictEqual(buildWhatsappUrl('0812345678', ''), 'https://wa.me/62812345678');
  assert.strictEqual(buildWhatsappUrl('', 'x'), null);
});

test('buildMapsUrl', () => {
  assert.strictEqual(
    buildMapsUrl('Gedung A, Bandung'),
    'https://www.google.com/maps/search/?api=1&query=Gedung%20A%2C%20Bandung',
  );
});

test('buildIcs', () => {
  const ics = buildIcs({
    title: 'Nikah, A; B\\C\nbaris',
    startIso: '2026-12-19T03:00:00.000Z',
    endIso: '2026-12-19T05:30:00.000Z',
    location: 'Gedung A, Bandung',
    description: 'Catatan;\nbaru',
  });
  assert.ok(ics);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.endsWith('END:VCALENDAR'));
  assert.ok(ics.includes('\r\n'));
  assert.ok(ics.includes('PRODID:-//IRVITE//ID'));
  assert.ok(ics.includes('DTSTART:20261219T030000Z'));
  assert.ok(ics.includes('DTEND:20261219T053000Z'));
  assert.ok(ics.includes('SUMMARY:Nikah\\, A\\; B\\\\C\\nbaris'));
  assert.ok(ics.includes('LOCATION:Gedung A\\, Bandung'));
  assert.strictEqual(buildIcs({ title: 'x', startIso: null }), null);
  assert.strictEqual(buildIcs({ title: 'x', startIso: 'bukan tanggal' }), null);
  const noEnd = buildIcs({ title: 'x', startIso: '2026-12-19T03:00:00.000Z' });
  assert.ok(noEnd && noEnd.includes('DTEND:'));
});

test('legacyInteraction', () => {
  assert.deepStrictEqual(legacyInteraction('open-cover'), { action: 'openInvitation' });
  assert.strictEqual(legacyInteraction('scroll-rsvp'), null);
  assert.strictEqual(legacyInteraction('scroll-map'), null);
  assert.strictEqual(legacyInteraction('none'), null);
  assert.strictEqual(legacyInteraction(undefined), null);
});

test('effectiveInteraction', () => {
  const el = { interaction: { action: 'maps' as const, query: 'x' }, buttonAction: 'open-cover' };
  assert.deepStrictEqual(effectiveInteraction(el, 1), { action: 'openInvitation' });
  assert.deepStrictEqual(effectiveInteraction({ interaction: el.interaction }, 1), null);
  assert.deepStrictEqual(effectiveInteraction(el, 2), el.interaction);
  assert.deepStrictEqual(effectiveInteraction({ buttonAction: 'open-cover' }, 2), { action: 'openInvitation' });
  assert.strictEqual(effectiveInteraction({ buttonAction: 'none' }, 2), null);
  assert.strictEqual(effectiveInteraction({ buttonAction: 'scroll-rsvp' }, 2), null);
});

test('pressClassNames', () => {
  assert.strictEqual(
    pressClassNames({ action: 'maps', press: 'shrink', pressEffect: 'bounce' }),
    'gt-press gt-press--shrink gt-pressfx--bounce',
  );
  assert.strictEqual(pressClassNames({ action: 'maps', press: 'none', pressEffect: 'none' }), 'gt-press');
  assert.strictEqual(pressClassNames({ action: 'maps' }), 'gt-press');
  assert.strictEqual(pressClassNames({ action: 'maps', press: 'shadow' }), 'gt-press gt-press--shadow');
});
