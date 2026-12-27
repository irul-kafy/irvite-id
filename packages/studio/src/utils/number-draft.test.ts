import test from 'node:test';
import assert from 'node:assert';
import { finalNumberCommit, liveNumberCommit } from './number-draft';

test('liveNumberCommit waits on partial / out-of-range values', () => {
  // Typing "300" into a 120..2400 box: "3" and "30" are not committed.
  assert.deepStrictEqual(['3', '30', '300'].map((t) => liveNumberCommit(t, 120, 2400)), [null, null, 300]);
  // Typing "10" into a 5..780 box: "1" waits, "10" commits.
  assert.deepStrictEqual(['1', '10'].map((t) => liveNumberCommit(t, 5, 780)), [null, 10]);
  assert.strictEqual(liveNumberCommit('', 0, 10), null);
  assert.strictEqual(liveNumberCommit('-', -200, 10), null);
  assert.strictEqual(liveNumberCommit('-50', -200, 10), -50);
  assert.strictEqual(liveNumberCommit('99999', 0, 2400), null);
  assert.strictEqual(liveNumberCommit('12.6', 0, 100), 13);
});

test('finalNumberCommit clamps the draft or keeps the current value', () => {
  assert.strictEqual(finalNumberCommit('3', 120, 2400, 600), 120);
  assert.strictEqual(finalNumberCommit('99999', 120, 2400, 600), 2400);
  assert.strictEqual(finalNumberCommit('', 120, 2400, 600), 600);
  assert.strictEqual(finalNumberCommit('abc', 120, 2400, 600), 600);
  assert.strictEqual(finalNumberCommit('300', 120, 2400, 600), 300);
});
