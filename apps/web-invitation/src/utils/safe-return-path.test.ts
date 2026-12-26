import test from 'node:test';
import assert from 'node:assert';
import {
  clearCreateDraft,
  loadCreateDraft,
  resolveSafeReturnPath,
  saveCreateDraft,
} from './safe-return-path';

test('resolveSafeReturnPath and create-invitation draft helpers', async (t) => {
  await t.test('accepts safe internal relative paths including query strings', () => {
    assert.strictEqual(resolveSafeReturnPath('/undangan-saya'), '/undangan-saya');
    assert.strictEqual(
      resolveSafeReturnPath('/undangan-saya/baru?design=sekar-kedaton'),
      '/undangan-saya/baru?design=sekar-kedaton',
    );
    assert.strictEqual(
      resolveSafeReturnPath('/templates/sekar-kedaton/demo'),
      '/templates/sekar-kedaton/demo',
    );
  });

  await t.test('rejects protocol-relative, external URLs, backslashes, javascript:, and control chars', () => {
    assert.strictEqual(resolveSafeReturnPath('//evil.example.com'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('https://evil.example.com/x'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('http://evil.example.com'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('javascript:alert(1)'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('/\\evil.example.com'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('/ok\nheader'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('undangan-saya'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath(''), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath(undefined), '/undangan-saya');
  });

  await t.test('does not loop back to /masuk', () => {
    assert.strictEqual(resolveSafeReturnPath('/masuk'), '/undangan-saya');
    assert.strictEqual(resolveSafeReturnPath('/masuk?kembali=/harga'), '/undangan-saya');
  });

  await t.test('persists and clears create-invitation draft in a storage-like object', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    };

    saveCreateDraft(storage, {
      partnerOneName: 'Nadia',
      partnerTwoName: 'Rafi',
      eventDate: '2027-06-20',
      themeCode: 'SEKAR_KEDATON',
    });

    assert.deepStrictEqual(loadCreateDraft(storage), {
      partnerOneName: 'Nadia',
      partnerTwoName: 'Rafi',
      eventDate: '2027-06-20',
      themeCode: 'SEKAR_KEDATON',
    });

    clearCreateDraft(storage);
    assert.strictEqual(loadCreateDraft(storage), null);
  });
});
