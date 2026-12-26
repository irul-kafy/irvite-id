import { BadRequestException } from '@nestjs/common';
import { firstCeremony, parseEventDate } from './event-schedule';

describe('the date and place of an invitation', () => {
  const ceremonies = (over = {}) => [
    {
      title: 'Akad',
      startDateTime: '2027-05-01T08:00',
      venue: 'Masjid Raya',
      address: 'Jl. Merdeka 1',
      ...over,
    },
    { title: 'Resepsi', startDateTime: '2027-05-01T11:00', venue: 'Gedung' },
  ];

  it.each([
    ['Asia/Jakarta', '2027-05-01T01:00:00.000Z'],
    ['Asia/Makassar', '2027-05-01T00:00:00.000Z'],
    ['Asia/Jayapura', '2027-04-30T23:00:00.000Z'],
    [undefined, '2027-05-01T01:00:00.000Z'],
  ])('reads the first ceremony in %s time', (timeZone, expected) => {
    const first = firstCeremony({ timeZone, ceremonies: ceremonies() });
    expect(first?.eventDate.toISOString()).toBe(expected);
    expect(first?.locationDetails).toBe('Masjid Raya, Jl. Merdeka 1');
  });

  it('keeps a time that already names its offset', () => {
    const first = firstCeremony({
      ceremonies: ceremonies({ startDateTime: '2027-05-01T08:00:00+09:00' }),
    });
    expect(first?.eventDate.toISOString()).toBe('2027-04-30T23:00:00.000Z');
  });

  it('does not repeat an address that is the venue', () => {
    const first = firstCeremony({
      ceremonies: ceremonies({ address: 'Masjid Raya' }),
    });
    expect(first?.locationDetails).toBe('Masjid Raya');
  });

  it('knows nothing without a ceremony', () => {
    expect(firstCeremony({})).toBeNull();
    expect(firstCeremony({ ceremonies: [] })).toBeNull();
    expect(
      firstCeremony({ ceremonies: ceremonies({ startDateTime: 'nanti' }) }),
    ).toBeNull();
  });

  it('accepts only a real date', () => {
    expect(parseEventDate('2027-05-01').toISOString()).toBe(
      '2027-05-01T00:00:00.000Z',
    );
    for (const wrong of ['besok', '', '0001-01-01', '9999-01-01']) {
      expect(() => parseEventDate(wrong)).toThrow(BadRequestException);
    }
  });
});
