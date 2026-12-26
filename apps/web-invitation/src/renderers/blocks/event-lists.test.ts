import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readSchedule, readStory } from './event-lists';

describe('readStory', () => {
  it('reads and trims the couple story in order', () => {
    assert.deepEqual(
      readStory([
        { year: ' 2020 ', title: ' Bertemu ', description: ' Di kampus. ' },
        { year: '2024', title: 'Lamaran', description: 'Bersama keluarga.' },
      ]),
      [
        { year: '2020', title: 'Bertemu', description: 'Di kampus.' },
        { year: '2024', title: 'Lamaran', description: 'Bersama keluarga.' },
      ],
    );
  });

  it('drops anything that is not an item with a title or text', () => {
    for (const value of [undefined, null, 'x', {}, 3]) assert.deepEqual(readStory(value), []);
    assert.deepEqual(readStory([null, 'x', [], { year: '2020' }, { title: '  ', description: '' }, { title: 7 }]), []);
  });

  it('keeps an item without a year', () => {
    assert.deepEqual(readStory([{ title: 'Bertemu' }]), [{ year: '', title: 'Bertemu', description: '' }]);
  });

  it('stops at six items', () => {
    assert.equal(readStory(Array.from({ length: 9 }, (_, i) => ({ title: `Cerita ${i}` }))).length, 6);
  });
});

describe('readSchedule', () => {
  const akad = {
    title: 'Akad Nikah',
    startDateTime: '2026-10-18T08:00',
    endDateTime: '2026-10-18T10:00',
    venue: 'Masjid Agung',
    address: 'Jl. Merdeka 1',
    mapsUrl: 'https://maps.app.goo.gl/abc',
  };

  it('formats the date and time range at the event', () => {
    assert.deepEqual(readSchedule([akad], 'Asia/Makassar'), [
      {
        title: 'Akad Nikah',
        date: 'Minggu, 18 Oktober 2026',
        time: '08:00 – 10:00 WITA',
        venue: 'Masjid Agung',
        address: 'Jl. Merdeka 1',
        mapsUrl: 'https://maps.app.goo.gl/abc',
      },
    ]);
  });

  it('shows the start alone without an end', () => {
    assert.equal(readSchedule([{ ...akad, endDateTime: '' }], null)[0].time, '08:00 WIB');
  });

  it('writes each date once when it ends on another day', () => {
    const [item] = readSchedule([{ ...akad, startDateTime: '2026-10-18T20:00', endDateTime: '2026-10-19T01:00' }], null);
    assert.equal(item.date, '');
    assert.equal(item.time, 'Minggu, 18 Oktober 2026, 20:00 WIB – Senin, 19 Oktober 2026, 01:00 WIB');
  });

  it('only keeps an https map link', () => {
    for (const mapsUrl of ['javascript:alert(1)', 'http://maps.google.com', 'maps.app.goo.gl/abc', '', null, 5]) {
      assert.equal(readSchedule([{ ...akad, mapsUrl }], null)[0].mapsUrl, null);
    }
  });

  it('survives a wrong shape and drops empty items', () => {
    for (const value of [undefined, null, 'x', {}, 3]) assert.deepEqual(readSchedule(value, null), []);
    assert.deepEqual(readSchedule([null, 'x', {}, { title: ' ', venue: '' }, { address: 'Jl. A' }], null), []);
    assert.deepEqual(readSchedule([{ title: 'Resepsi', startDateTime: 'besok' }], null), [
      { title: 'Resepsi', date: '', time: '', venue: '', address: '', mapsUrl: null },
    ]);
  });

  it('stops at four items', () => {
    assert.equal(readSchedule(Array.from({ length: 6 }, () => akad), null).length, 4);
  });
});
