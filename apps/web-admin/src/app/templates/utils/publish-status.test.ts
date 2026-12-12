import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_PUBLISH_STATUS, withPublishStatus } from './publish-status';

test('publish status matches the API enum (AVAILABLE, not PUBLISHED)', () => {
  assert.equal(TEMPLATE_PUBLISH_STATUS, 'AVAILABLE');
  assert.deepEqual(withPublishStatus({ name: 'x' }, true), { name: 'x', status: 'AVAILABLE' });
  assert.deepEqual(withPublishStatus({ name: 'x' }, false), { name: 'x' });
});
