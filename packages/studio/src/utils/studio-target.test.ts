import test from 'node:test';
import assert from 'node:assert/strict';
import { studioEndpoints } from './studio-target';

test('a template keeps the addresses it always had', () => {
  const e = studioEndpoints({ kind: 'template', templateId: 'abc 1' });
  assert.equal(e.tickets, '/api/templates/uploads/tickets');
  assert.equal(e.assets, '/api/templates/abc%201/assets');
  assert.equal(e.assetFile('x/1'), '/api/template-assets/x%2F1');
  assert.equal(e.scope, 'abc 1');
  assert.deepEqual(e.ticketFields, { templateId: 'abc 1' });
});

test('a template that is not saved yet has nowhere to upload', () => {
  for (const templateId of [undefined, '', '  ']) {
    const e = studioEndpoints({ kind: 'template', templateId });
    assert.equal(e.assets, null);
    assert.equal(e.scope, 'package');
    assert.deepEqual(e.ticketFields, {});
  }
});

test('an event stores everything under its own design', () => {
  const e = studioEndpoints({ kind: 'event', eventId: 'ev1' });
  assert.equal(e.tickets, '/api/events/ev1/design/uploads/tickets');
  assert.equal(e.assets, '/api/events/ev1/design/assets');
  assert.equal(e.assetFile('a1'), '/api/events/ev1/design/assets/a1/file');
  assert.equal(e.scope, 'event:ev1');
  assert.deepEqual(e.ticketFields, {});
});

test('an event can use a custom apiPrefix such as the client portal proxy', () => {
  const e = studioEndpoints({ kind: 'event', eventId: 'ev 1', apiPrefix: '/api/client/events/' });
  assert.equal(e.tickets, '/api/client/events/ev%201/design/uploads/tickets');
  assert.equal(e.assets, '/api/client/events/ev%201/design/assets');
  assert.equal(e.assetFile('a1'), '/api/client/events/ev%201/design/assets/a1/file');
  assert.equal(e.scope, 'event:ev 1');
  assert.deepEqual(e.ticketFields, {});
});
