import test from 'node:test';
import assert from 'node:assert';
import {
  safeHttpsUrl,
  normalizeWhatsappPhone,
  buildWhatsappUrl,
  buildMapsUrl,
  buildIcs,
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

test('buildIcs all-day: VALUE=DATE start and the next day as end', () => {
  const ics = buildIcs({ title: 'Nikah', startIso: '2026-12-31T00:00:00.000Z', allDay: true });
  assert.ok(ics);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261231'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20270101'));
  assert.ok(!ics.includes('DTSTART:'));
  const dateLines = ics.split('\r\n').filter((l) => l.startsWith('DTSTART') || l.startsWith('DTEND'));
  assert.equal(dateLines.length, 2);
  assert.ok(dateLines.every((l) => !l.includes('T000000Z')), 'no midnight-UTC timed event');
  // The end hint is ignored in all-day mode.
  const withEnd = buildIcs({ title: 'x', startIso: '2026-12-19T00:00:00.000Z', endIso: '2026-12-25T00:00:00.000Z', allDay: true });
  assert.ok(withEnd && withEnd.includes('DTEND;VALUE=DATE:20261220'));
  assert.strictEqual(buildIcs({ title: 'x', startIso: null, allDay: true }), null);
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
