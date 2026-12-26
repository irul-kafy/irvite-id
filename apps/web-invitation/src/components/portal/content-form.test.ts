import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { groupBody, groupValues, scheduleChanged, toContentValues, toFormValues } from './content-form';
import type { PortalField, PortalGroup } from './portal-api';
import { portalEvent } from './portal-fixture';

const fields: PortalField[] = [
  {
    key: 'timeZone',
    label: 'Zona waktu',
    type: 'select',
    required: true,
    options: [
      { label: 'WIB', value: 'Asia/Jakarta' },
      { label: 'WITA', value: 'Asia/Makassar' },
    ],
  },
  {
    key: 'ceremonies',
    label: 'Rangkaian acara',
    type: 'repeater',
    maxItems: 4,
    fields: [
      { key: 'title', label: 'Nama acara', type: 'text' },
      { key: 'startDateTime', label: 'Waktu mulai', type: 'datetime' },
      { key: 'venue', label: 'Tempat acara', type: 'text' },
    ],
  },
  { key: 'closing', label: 'Teks penutup', type: 'textarea' },
];
const content = {
  timeZone: 'Asia/Makassar',
  ceremonies: [{ title: 'Akad', startDateTime: '2027-05-01T08:00', venue: 'Masjid' }],
};
const acara: PortalGroup = { key: 'acara', fields, slots: [] };

describe('the Isi data form', () => {
  it('gives back what it was given', () => {
    assert.deepEqual(toContentValues(fields, toFormValues(fields, content)), content);
  });

  it('drops empty rows and surrounding spaces, and leaves empty answers out', () => {
    const values = toFormValues(fields, content);
    values.closing = '   ';
    values.ceremonies = [
      { title: ' Akad ', startDateTime: '2027-05-01T08:00', venue: 'Masjid' },
      { title: ' ', startDateTime: '', venue: '' },
    ];
    assert.deepEqual(toContentValues(fields, values), content);
  });

  it('chooses the first option of a required choice nobody answered yet', () => {
    assert.equal(toFormValues(fields, {}).timeZone, 'Asia/Jakarta');
  });

  // Older data may carry an offset; the field shows the time at the place of the event.
  it('shows a moment in the time zone of the invitation', () => {
    const values = toFormValues(fields, {
      timeZone: 'Asia/Makassar',
      ceremonies: [{ title: 'Akad', startDateTime: '2027-05-01T00:00:00.000Z' }],
    });
    assert.deepEqual(values.ceremonies, [{ title: 'Akad', startDateTime: '2027-05-01T08:00', venue: '' }]);
  });

  it('sends the plain date and place only while there is no ceremony', () => {
    const empty = portalEvent({ content: {}, locationDetails: 'Bandung' });
    const values = groupValues(empty, acara);
    assert.equal(values.eventDate, '2027-05-01');
    assert.deepEqual(groupBody(acara, values), {
      values: { timeZone: 'Asia/Jakarta' },
      eventDate: '2027-05-01',
      locationDetails: 'Bandung',
    });
    assert.deepEqual(groupBody(acara, groupValues(portalEvent({ content }), acara)), { values: content });
  });

  it('notices a new time or place, not another name of the ceremony', () => {
    const before = groupBody(acara, groupValues(portalEvent({ content }), acara));
    const with_ = (over: object) => ({ values: { ...content, ceremonies: [{ ...content.ceremonies[0], ...over }] } });
    assert.equal(scheduleChanged(before, with_({ title: 'Akad Nikah' })), false);
    assert.equal(scheduleChanged(before, with_({ startDateTime: '2027-05-02T08:00' })), true);
    assert.equal(scheduleChanged(before, with_({ venue: 'Gedung' })), true);
  });
});
