import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCronRequest, MIN_CRON_SECRET_LENGTH } from './cron-secret';

const SECRET = 'c'.repeat(MIN_CRON_SECRET_LENGTH);
const headers = (init: Record<string, string>) => new Headers(init);

test('cron check fails closed (503) when CRON_SECRET is unset or short', () => {
  assert.deepEqual(
    checkCronRequest({}, headers({ 'x-cron-secret': 'irvite-cron-default-secret' })),
    { ok: false, status: 503 },
  );
  assert.deepEqual(
    checkCronRequest({ CRON_SECRET: 'short' }, headers({ 'x-cron-secret': 'short' })),
    { ok: false, status: 503 },
  );
});

test('cron check rejects missing or wrong secrets with 401', () => {
  const env = { CRON_SECRET: SECRET };
  assert.deepEqual(checkCronRequest(env, headers({})), { ok: false, status: 401 });
  assert.deepEqual(
    checkCronRequest(env, headers({ authorization: 'Bearer wrong' })),
    { ok: false, status: 401 },
  );
});

test('cron check accepts header or bearer and returns the configured secret', () => {
  const env = { CRON_SECRET: SECRET };
  assert.deepEqual(checkCronRequest(env, headers({ 'x-cron-secret': SECRET })), {
    ok: true,
    secret: SECRET,
  });
  assert.deepEqual(
    checkCronRequest(env, headers({ authorization: `Bearer ${SECRET}` })),
    { ok: true, secret: SECRET },
  );
});
