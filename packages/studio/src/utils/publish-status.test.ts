import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_PUBLISH_STATUS, withPublishStatus } from './publish-status';

test('publish status matches the API enum (AVAILABLE, not PUBLISHED)', () => {
  assert.equal(TEMPLATE_PUBLISH_STATUS, 'AVAILABLE');
  assert.deepEqual(withPublishStatus({ name: 'x' }, true), { name: 'x', status: 'AVAILABLE' });
  assert.deepEqual(withPublishStatus({ name: 'x' }, false), { name: 'x' });
});

test('createPublishOutcome', async () => {
  const { createPublishOutcome } = await import('./publish-status');
  assert.equal(createPublishOutcome({ publishRequested: false, isSuperAdmin: true, createdId: 'a' }), 'saved');
  assert.equal(createPublishOutcome({ publishRequested: false, isSuperAdmin: true, createdId: undefined }), 'saved');
  assert.equal(createPublishOutcome({ publishRequested: true, isSuperAdmin: false, createdId: 'a' }), 'saved');
  assert.equal(createPublishOutcome({ publishRequested: true, isSuperAdmin: true, createdId: 'a' }), 'publish');
  assert.equal(createPublishOutcome({ publishRequested: true, isSuperAdmin: true, createdId: undefined }), 'missing-id');
});
