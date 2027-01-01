import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sampleEventDay } from './sample-event-day';

const DAY = 86_400_000;

describe('the day of a sample wedding', () => {
  it('is a Sunday about three months ahead, on every day of a leap year and the year after', () => {
    for (let now = Date.UTC(2028, 0, 1, 5); now < Date.UTC(2030, 0, 1); now += DAY) {
      const day = sampleEventDay(new Date(now));
      assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(new Date(`${day}T00:00:00Z`).getUTCDay(), 0, day);
      const ahead = (Date.parse(`${day}T00:00:00Z`) - Date.parse(new Date(now).toISOString().slice(0, 10))) / DAY;
      assert.ok(ahead >= 90 && ahead <= 96, `${new Date(now).toISOString()} -> ${day} (${ahead})`);
    }
  });

  it('follows the calendar of Jakarta, whatever the clock of the server or phone', () => {
    const zone = process.env.TZ;
    // 20:00 UTC on Sunday 3 January is already Monday in Jakarta.
    const now = new Date('2027-01-03T20:00:00Z');
    try {
      const days = ['UTC', 'Asia/Jakarta', 'America/New_York'].map((tz) => {
        process.env.TZ = tz;
        return sampleEventDay(now);
      });
      assert.deepEqual(days, Array(3).fill(sampleEventDay(new Date('2027-01-04T05:00:00Z'))));
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('uses the clock of now when no moment is given', () => {
    assert.ok(Date.parse(`${sampleEventDay()}T00:00:00+07:00`) > Date.now());
  });
});
