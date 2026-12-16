import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadTimeoutMs } from './upload-limits';

const MB = 1024 * 1024;

test('uploadTimeoutMs grows with the upload size and is capped', () => {
  assert.equal(uploadTimeoutMs(0), 60_000);
  assert.equal(uploadTimeoutMs(30 * MB), 120_000);
  assert.ok(uploadTimeoutMs(152 * MB) > 300_000);
  assert.equal(uploadTimeoutMs(10_000 * MB), 600_000);
});
