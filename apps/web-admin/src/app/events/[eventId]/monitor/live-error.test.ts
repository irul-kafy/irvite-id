import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { liveBlockedMessage } from './live-error';

test('an unpublished event is explained in Indonesian', () => {
  assert.equal(
    liveBlockedMessage(409, 'Event is not PUBLISHED'),
    'Acara ini belum dipublikasikan. Monitor kehadiran aktif setelah acara dipublikasikan.',
  );
});

test('an expired event is explained in Indonesian', () => {
  assert.equal(
    liveBlockedMessage(409, 'Event has expired'),
    'Masa aktif acara ini sudah berakhir, jadi monitor kehadiran tidak tersedia.',
  );
});

test('other failures keep the general message', () => {
  assert.equal(liveBlockedMessage(500, 'Event is not PUBLISHED'), null);
  assert.equal(liveBlockedMessage(409, 'Concurrent check-in conflict, please retry'), null);
  assert.equal(liveBlockedMessage(409, undefined), null);
  assert.equal(liveBlockedMessage(409, 'toString'), null);
});

test('the monitor page shows the reason and stops polling while blocked', () => {
  const page = readFileSync(path.join(__dirname, 'page.tsx'), 'utf8');
  assert.match(page, /liveBlockedMessage\(res\.status, body\?\.message\)/);
  assert.match(page, /if \(blockedRef\.current\) return;/);
});
