import test from 'node:test';
import assert from 'node:assert/strict';
import { NETWORK_ERROR_MESSAGE, userFacingError } from './user-facing-error';

test('userFacingError hides the browser network text behind an Indonesian message', () => {
  assert.equal(userFacingError(new TypeError('Failed to fetch'), 'Gagal.'), NETWORK_ERROR_MESSAGE);
  assert.equal(userFacingError(new TypeError('Load failed'), 'Gagal.'), NETWORK_ERROR_MESSAGE);
  assert.equal(userFacingError(new TypeError('NetworkError when attempting to fetch resource.'), 'Gagal.'), NETWORK_ERROR_MESSAGE);
  assert.equal(userFacingError(new TypeError('network error'), 'Gagal.'), NETWORK_ERROR_MESSAGE);
});

test('userFacingError does not call a code bug a lost connection', () => {
  const bug = new TypeError("Cannot read properties of undefined (reading 'id')");
  assert.equal(userFacingError(bug, 'Gagal menyimpan.'), 'Gagal menyimpan.');
});

test('userFacingError keeps messages the studio wrote itself', () => {
  assert.equal(userFacingError(new Error('Kode template sudah dipakai.'), 'Gagal.'), 'Kode template sudah dipakai.');
});

test('userFacingError falls back for anything that is not an Error', () => {
  assert.equal(userFacingError('boom', 'Gagal menyimpan.'), 'Gagal menyimpan.');
  assert.equal(userFacingError(new Error(''), 'Gagal menyimpan.'), 'Gagal menyimpan.');
});
