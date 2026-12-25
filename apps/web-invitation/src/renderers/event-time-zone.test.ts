/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
require.extensions['.css'] = (module: any) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
};

// next/font only works inside the Next build
const fontPath = require.resolve('next/font/google');
require.cache[fontPath] = {
  id: fontPath,
  filename: fontPath,
  loaded: true,
  exports: new Proxy({}, { get: () => () => ({ className: 'font', variable: 'font', style: { fontFamily: 'font' } }) }),
} as any;

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getDemoFixture } from '../demo';
import { eventDatePart, formatCeremonyDate, formatCeremonyTime, parseTargetEpoch, withEventOffset } from './datetime-formatter';

const realZone = process.env.TZ;
const DEVICES = ['UTC', 'Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'America/New_York'];
const THEMES = ['ROYAL_VELVET', 'SWARGA_DEWATA', 'SEKAR_KEDATON', 'AETHERIA', 'OPALINE_NOCTURNE', 'RANAH_CINTA'];

const onDevice = <T>(zone: string, run: () => T): T => {
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (realZone === undefined) delete process.env.TZ;
    else process.env.TZ = realZone;
  }
};

/** An order as the site stores it: ceremony times without an offset, the event date as an instant. */
const order = (theme: string, timeZone: string, start: string, end: string, eventDate: string) => {
  const fixture = structuredClone(getDemoFixture(theme)) as any;
  fixture.event.eventDate = eventDate;
  fixture.event.content = {
    ...fixture.event.content,
    timeZone,
    ceremonies: [{ title: 'Akad', startDateTime: start, endDateTime: end, venue: 'Gedung', address: 'Jalan' }],
  };
  fixture.wishes = {
    ...fixture.wishes,
    items: [{ id: 'w1', name: 'Tamu', message: 'Selamat', createdAt: '2026-12-24T20:30:00.000Z' }],
  };
  return fixture;
};

let RenderTheme: typeof import('./registry').RenderTheme;
before(async () => {
  RenderTheme = (await import('./registry')).RenderTheme;
});
after(() => {
  if (realZone === undefined) delete process.env.TZ;
  else process.env.TZ = realZone;
});

const text = (theme: string, data: any, zone: string) =>
  onDevice(zone, () =>
    renderToStaticMarkup(React.createElement(RenderTheme, { themeCode: theme, data, mode: 'PUBLIC' } as any)),
  )
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, '|')
    .replace(/\|+/g, '|');

describe('the event time is the clock at the event, on every device', () => {
  for (const theme of THEMES) {
    it(`${theme}: a WITA event at 08:00 and an evening event read the same everywhere`, () => {
      for (const [start, end, eventDate] of [
        ['2027-06-20T08:00', '2027-06-20T10:00', '2027-06-20T00:00:00.000Z'],
        ['2027-06-20T19:30', '2027-06-20T23:30', '2027-06-20T11:30:00.000Z'],
        ['2027-06-20T05:30', '2027-06-20T07:00', '2027-06-19T21:30:00.000Z'],
      ]) {
        const data = order(theme, 'Asia/Makassar', start, end, eventDate);
        const seen = DEVICES.map((zone) => text(theme, data, zone));
        seen.forEach((page, i) => assert.equal(page, seen[0], `${DEVICES[i]} differs from ${DEVICES[0]} at ${start}`));
        const clock = start.slice(11);
        // The other three show the schedule only after the cover is opened
        if (['ROYAL_VELVET', 'SWARGA_DEWATA', 'RANAH_CINTA'].includes(theme)) {
          assert.match(seen[0], new RegExp(clock.replace(':', '[.:]')), `shows ${clock}`);
        }
        assert.match(seen[0], /20 Juni 2027|20 JUNI 2027|20 \. 06 \. 2027|2027-06-20/);
        assert.doesNotMatch(seen[0], /(19|21) (Juni|JUNI) 2027/);
        assert.doesNotMatch(seen[0], /WIB/, 'a WITA event is not labelled WIB');
      }
    });
  }
});

describe('studio and generic pages', () => {
  it('show the day at the event for a time before 07:00', () => {
    const data = order('ROYAL_VELVET', 'Asia/Makassar', '2027-06-20T05:30', '', '2027-06-19T21:30:00.000Z');
    data.template = { ...data.template, themeCode: 'GENERIC' };
    const seen = DEVICES.map((zone) => text('GENERIC', data, zone));
    assert.match(seen[0], /20 Juni 2027/);
    for (const page of seen) assert.doesNotMatch(page, /19 Juni 2027/);
  });
});

describe('calendar button', () => {
  it('Opaline Nocturne passes the zone of the event', () => {
    const { Events } = require('./opaline-nocturne/components/Events') as typeof import('./opaline-nocturne/components/Events');
    const events = [{ id: 'e', title: 'Akad', date: '2027-06-20', startTime: '08:00', venue: 'V', address: 'A' }];
    const tree = JSON.stringify(Events({ events, locale: 'id-ID', timeZone: 'Asia/Makassar' }), (key, value) =>
      key === '_owner' ? undefined : value,
    );
    assert.match(tree, /"startDateTime":"2027-06-20T08:00"[^}]*"timeZone":"Asia\/Makassar"/);
  });
});

describe('event time helpers', () => {
  it('adds the offset of the event only when there is none', () => {
    assert.equal(withEventOffset('2027-06-20T08:00', 'Asia/Makassar'), '2027-06-20T08:00:00+08:00');
    assert.equal(withEventOffset('2027-06-20T08:00:30', null), '2027-06-20T08:00:30+07:00');
    assert.equal(withEventOffset('2027-06-20T08:00:00+07:00', 'Asia/Makassar'), '2027-06-20T08:00:00+07:00');
    assert.equal(withEventOffset('2027-06-20T01:00:00.000Z', 'Asia/Jakarta'), '2027-06-20T01:00:00.000Z');
    assert.equal(withEventOffset('2027-06-20', 'Asia/Jakarta'), '2027-06-20');
    assert.equal(withEventOffset('besok', 'Asia/Jakarta'), 'besok');
  });

  it('gives the calendar day at the event', () => {
    assert.equal(eventDatePart('2027-06-19T21:30:00.000Z', 'Asia/Makassar'), '2027-06-20');
    assert.equal(eventDatePart('2027-06-20', 'Asia/Jakarta'), '2027-06-20');
    assert.equal(eventDatePart('', 'Asia/Jakarta'), '');
  });

  it('reads an instant as the clock at the event', () => {
    assert.equal(formatCeremonyTime('2027-06-19T21:30:00.000Z', 'Asia/Makassar'), '05:30 WITA');
    assert.equal(formatCeremonyDate('2027-06-19T21:30:00.000Z', 'Asia/Makassar'), 'Minggu, 20 Juni 2027');
    assert.equal(formatCeremonyTime('2027-06-20T08:00:00+07:00', 'Asia/Jakarta'), '08:00 WIB');
    assert.equal(formatCeremonyTime('2027-06-20T08:00', 'Asia/Jayapura'), '08:00 WIT');
  });

  it('counts down to a UTC instant as given', () => {
    assert.equal(parseTargetEpoch('2027-06-20T01:00:00.000Z', 'Asia/Jakarta'), Date.UTC(2027, 5, 20, 1));
    assert.equal(parseTargetEpoch('2027-06-20T08:00', 'Asia/Makassar'), Date.UTC(2027, 5, 20, 0));
  });
});
