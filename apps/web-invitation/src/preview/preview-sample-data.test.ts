import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPreviewData, sampleContent } from './preview-sample-data';
import { contentBindings } from '../renderers/blocks/bindings';
import { readSchedule, readStory } from '../renderers/blocks/event-lists';
import { readGiftAccounts } from '../renderers/blocks/gift-accounts';

test('the template studio sample fills every couple field', () => {
  const content = sampleContent();
  for (const [key, value] of Object.entries(contentBindings(content, 'Asia/Jakarta', buildPreviewData().event.eventDate))) {
    assert.ok(value.length > 0, key);
  }
  assert.ok(readStory(content.story).length >= 2);
  assert.equal(readSchedule(content.ceremonies, 'Asia/Jakarta').length, 2);
  assert.ok(readGiftAccounts(content.giftAccounts).length >= 1);
});

test('the sample follows the names and place typed in "Data contoh"', () => {
  const content = sampleContent({ partnerOneName: ' Sinta ', partnerTwoName: 'Raka', locationLabel: 'Balai Kartini' });
  assert.match(content.partnerOneFullName as string, /^Sinta /);
  assert.match(content.partnerTwoFullName as string, /^Raka /);
  assert.equal(readSchedule(content.ceremonies, null)[0].venue, 'Balai Kartini');
  // The nicknames stay with config.sampleData; content would win over it.
  assert.ok(!('partnerOneName' in content) && !('partnerTwoName' in content));
});

test('empty "Data contoh" fields keep the built-in sample', () => {
  assert.deepEqual(sampleContent({ partnerOneName: '  ', locationLabel: '' }), sampleContent());
});

test('the shared preview data carries no couple content, so an event never inherits it', () => {
  assert.equal(buildPreviewData().event.content, undefined);
});

test('the sample wedding is on one day, still to come unless a day is given', () => {
  const daysOf = (day?: string) => [
    buildPreviewData(day).event.eventDate,
    ...(sampleContent({}, day).ceremonies as { startDateTime: string; endDateTime: string }[]).flatMap((c) => [c.startDateTime, c.endDateTime]),
  ].map((value) => value.slice(0, 10));
  assert.deepEqual(new Set(daysOf('2031-05-04')), new Set(['2031-05-04']));
  const [day, ...others] = new Set(daysOf());
  assert.deepEqual(others, []);
  assert.ok(Date.parse(day) > Date.now(), day);
});

test('the sample counts down to the start of its first ceremony', () => {
  const [first] = sampleContent({}, '2031-05-04').ceremonies as { startDateTime: string }[];
  assert.equal(Date.parse(buildPreviewData('2031-05-04').event.eventDate), Date.parse(`${first.startDateTime}:00+07:00`));
});
