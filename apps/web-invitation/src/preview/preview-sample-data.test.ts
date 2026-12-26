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
