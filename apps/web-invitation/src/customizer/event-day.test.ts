import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDemoFixture } from '../demo';
import { restoreDraftState } from './client-draft';
import { editCeremony, keepEventDay, missingEventDate } from './event-day';
import { buildDraftSubmissionPayload, extractInitialCustomizationState } from './template-customizer';
import type { CeremonyFormState, ClientCustomizationState } from './template-customizer';

const row = (title: string, startDateTime: string, endDateTime = ''): CeremonyFormState =>
  ({ title, startDateTime, endDateTime, venue: '', address: '', mapsUrl: '' });
const demo = (...ceremonies: CeremonyFormState[]): ClientCustomizationState => ({
  ...extractInitialCustomizationState(getDemoFixture('AETHERIA')!),
  ceremonies: ceremonies.length
    ? ceremonies
    : [row('Akad', '2027-04-04T08:00', '2027-04-04T10:00'), row('Resepsi', '2027-04-04T11:00', '2027-04-04T14:00')],
});
const start = (state: ClientCustomizationState, index: number, startDateTime: string) =>
  editCeremony(state, index, { startDateTime });
const times = (state: ClientCustomizationState) => state.ceremonies.map((c) => [c.startDateTime, c.endDateTime]);

describe('the day of the wedding comes from the client', () => {
  it('is missing in every untouched demo', () => {
    for (const theme of ['SEKAR_KEDATON', 'OPALINE_NOCTURNE', 'AETHERIA', 'RANAH_CINTA', 'SWARGA_DEWATA', 'ROYAL_VELVET']) {
      const missing = missingEventDate(extractInitialCustomizationState(getDemoFixture(theme)!));
      assert.equal(missing?.index, 0, theme);
    }
    assert.match(missingEventDate(demo())!.message, /4 April 2027 .*contoh/);
  });

  it('is there once the client picks a day, and the other ceremonies of that day follow', () => {
    const state = start(demo(), 0, '2027-06-12T09:00');
    assert.equal(missingEventDate(state), null);
    assert.deepEqual(times(state), [
      ['2027-06-12T09:00', '2027-06-12T10:00'],
      ['2027-06-12T11:00', '2027-06-12T14:00'],
    ]);
  });

  it('is not there when only the hour, another field or the second ceremony changed', () => {
    assert.ok(missingEventDate(start(demo(), 0, '2027-04-04T09:30')));
    assert.ok(missingEventDate(editCeremony(demo(), 0, { venue: 'Gedung Sate' })));
    assert.ok(missingEventDate(start(demo(), 1, '2027-06-12T11:00')));
  });

  it('can be the sample day when the client says so', () => {
    const state = keepEventDay(demo());
    assert.equal(missingEventDate(state), null);
    assert.deepEqual(times(state), times(demo()));
  });

  it('survives a day that is typed bit by bit', () => {
    let state = demo();
    for (const typed of ['', '0002-12-31T08:00', '0202-12-31T08:00']) {
      state = start(state, 0, typed);
      assert.ok(missingEventDate(state), typed);
    }
    state = start(state, 0, '2027-12-31T08:00');
    assert.equal(missingEventDate(state), null);
    assert.deepEqual(times(state), [
      ['2027-12-31T08:00', '2027-12-31T10:00'],
      ['2027-12-31T11:00', '2027-12-31T14:00'],
    ]);
  });

  it('leaves a ceremony on another day alone, and keeps an end after midnight after midnight', () => {
    let state = demo(row('Akad', '2027-04-04T19:00', '2027-04-05T01:00'), row('Resepsi', '2027-04-04T11:00'));
    state = start(state, 1, '2027-07-01T11:00');
    state = start(state, 0, '2027-06-30T19:00');
    assert.deepEqual(times(state), [['2027-06-30T19:00', '2027-07-01T01:00'], ['2027-07-01T11:00', '']]);
    state = start(state, 1, '2027-07-03T11:00');
    assert.equal(state.ceremonies[0].startDateTime, '2027-06-30T19:00');
  });

  it('does not move an end the client already put on another day', () => {
    let state = editCeremony(demo(), 0, { endDateTime: '2027-06-12T10:00' });
    state = start(state, 0, '2027-06-12T08:00');
    assert.equal(state.ceremonies[0].endDateTime, '2027-06-12T10:00');
  });

  it('never leaves an end of several days later before the new start', () => {
    const state = start(demo(row('Pesta adat', '2027-04-04T08:00', '2027-04-06T10:00')), 0, '2027-06-12T08:00');
    assert.deepEqual(times(state), [['2027-06-12T08:00', '2027-06-14T10:00']]);
  });

  it('is counted from the day before typing began, not from a day passed on the way', () => {
    const type = (from: ClientCustomizationState, ...typed: string[]) =>
      typed.reduce((s, day) => editCeremony(s, 0, { startDateTime: day }, from), from);
    const keys = ['', '2027-06-04T08:00', '2027-06-01T08:00', '2027-06-12T08:00', '0002-06-12T08:00', '2027-06-12T08:00'];
    const festive = demo(row('Pesta adat', '2027-04-04T08:00', '2027-04-06T10:00'), row('Syukuran', '2027-06-01T10:00'));
    assert.deepEqual(times(type(festive, ...keys)), [
      ['2027-06-12T08:00', '2027-06-14T10:00'],
      ['2027-06-01T10:00', ''],
    ]);
    const emptied = start(demo(), 0, '');
    assert.equal(type(emptied, ...keys.slice(1)).ceremonies[1].startDateTime, '2027-06-12T11:00');
  });

  it('asks again when a day is emptied, for the ceremony it belongs to', () => {
    const chosen = start(demo(), 0, '2027-06-12T09:00');
    assert.deepEqual(missingEventDate(start(chosen, 0, '')), { index: 0, message: 'Isi dulu tanggal dan jam Akad.' });
    assert.deepEqual(missingEventDate(start(chosen, 1, '')), { index: 1, message: 'Isi dulu tanggal dan jam Resepsi.' });
  });

  it('is remembered in a draft, and asked once for a draft from before', () => {
    const defaults = demo();
    const chosen = start(defaults, 0, '2027-06-12T09:00');
    assert.equal(missingEventDate(restoreDraftState(defaults, JSON.parse(JSON.stringify(chosen)))), null);
    const typing = start(demo(row('Akad', '2027-04-04T08:00'), row('Resepsi', '2027-04-04T11:00')), 0, '');
    const reopened = start(restoreDraftState(defaults, JSON.parse(JSON.stringify(typing))), 0, '2027-06-12T08:00');
    assert.equal(reopened.ceremonies[1].startDateTime, '2027-06-12T11:00');
    const old = { ceremonies: [row('Akad', '2026-10-18T08:00')] };
    assert.ok(missingEventDate(restoreDraftState(defaults, old)));
  });

  it('is never made up in what is saved', () => {
    const state = start(demo({ ...row('Akad', '2027-04-04T08:00'), venue: 'Gedung Sate' }), 0, '');
    const { eventDate, content } = buildDraftSubmissionPayload({
      themeCode: 'AETHERIA', clientName: '', clientWhatsapp: '', state,
    });
    assert.equal(eventDate, '');
    assert.deepEqual(content.ceremonies, []);
    const rows = [{ ...row('', ''), venue: 'Masjid Raya' }, { ...row('', '2027-06-12T11:00'), venue: 'Gedung Sate' }];
    const { content: later } = buildDraftSubmissionPayload({
      themeCode: 'AETHERIA', clientName: '', clientWhatsapp: '', state: demo(...rows),
    });
    assert.deepEqual((later.ceremonies as { title: string }[]).map((c) => c.title), ['Resepsi']);
  });
});
