import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { submitOrder } from './submit-order';

const payload = { themeCode: 'IVORY', photos: [{ slot: 'a' }] };

const server = (...answers: [number, unknown][]) => {
  const sent: { photos: unknown[] }[] = [];
  const request = (async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    const [status, body] = answers[Math.min(sent.length, answers.length) - 1];
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { sent, request };
};

describe('sending an order', () => {
  it('returns the reference and how many photos were kept', async () => {
    const { request } = server([201, { referenceCode: 'IRV-1', savedPhotosCount: 1 }]);
    assert.deepEqual(await submitOrder(payload, request), {
      kind: 'saved',
      referenceCode: 'IRV-1',
      savedPhotosCount: 1,
    });
  });

  // Photos must never cost the client their order.
  it('tries again without photos when the server refuses them', async () => {
    const { request, sent } = server([413, {}], [201, { referenceCode: 'IRV-2', savedPhotosCount: 5 }]);
    assert.deepEqual(await submitOrder(payload, request), {
      kind: 'saved',
      referenceCode: 'IRV-2',
      savedPhotosCount: 0,
    });
    assert.deepEqual(sent.map((body) => body.photos.length), [1, 0]);
  });

  it('asks to sign in when the session has ended, without a second try', async () => {
    const { request, sent } = server([401, {}]);
    assert.deepEqual(await submitOrder(payload, request), { kind: 'signed-out' });
    assert.equal(sent.length, 1);
  });

  it('shows the limit of unfinished invitations, without a second try', async () => {
    const { request, sent } = server([400, { code: 'DRAFT_LIMIT', message: 'Sudah 5.' }]);
    assert.deepEqual(await submitOrder(payload, request), { kind: 'refused', message: 'Sudah 5.' });
    assert.equal(sent.length, 1);
  });

  it('is not saved when the server cannot be reached', async () => {
    assert.deepEqual(await submitOrder(payload, server([500, {}]).request), { kind: 'not-saved' });
    const offline = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    assert.deepEqual(await submitOrder(payload, offline), { kind: 'not-saved' });
  });
});
