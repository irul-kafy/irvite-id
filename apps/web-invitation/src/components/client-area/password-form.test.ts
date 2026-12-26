import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblem, readResetToken, sendPassword } from './password-rules';

describe('a new password', () => {
  it('is long enough and typed the same twice', () => {
    assert.equal(passwordProblem('12345', '12345'), 'Kata sandi baru minimal 6 karakter.');
    assert.equal(passwordProblem('rahasia1', 'rahasia2'), 'Ulangi kata sandi belum sama.');
    assert.equal(passwordProblem('rahasia1', 'rahasia1'), null);
  });
});

describe('sending a password', () => {
  const reply = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

  it('tells success, being signed out and a refusal apart', async () => {
    assert.deepEqual(await sendPassword('/x', {}, reply(200, { ok: true })), { ok: true });
    assert.deepEqual(await sendPassword('/x', {}, reply(400, { message: 'Kata sandi lama salah.' })), {
      ok: false,
      signedOut: false,
      message: 'Kata sandi lama salah.',
    });
    const ended = await sendPassword('/x', {}, reply(401, { message: 'x' }));
    assert.equal(!ended.ok && ended.signedOut, true);
  });

  it('never shows a raw error', async () => {
    const offline = await sendPassword('/x', {}, (async () => {
      throw new Error('fetch failed');
    }) as typeof fetch);
    assert.deepEqual(offline, { ok: false, signedOut: false, message: 'Gagal menghubungi server. Coba lagi.' });
    const strange = await sendPassword('/x', {}, reply(500, { message: 'Internal server error' }));
    assert.equal(!strange.ok && strange.message, 'Gagal menghubungi server. Coba lagi.');
  });
});

describe('the reset link', () => {
  it('carries its token after the #', () => {
    assert.equal(readResetToken('#token=abc-DEF_123456789012345'), 'abc-DEF_123456789012345');
    for (const hash of ['', '#', '#token=', '#token=<b>', '#lain=1']) assert.equal(readResetToken(hash), null);
  });
});
