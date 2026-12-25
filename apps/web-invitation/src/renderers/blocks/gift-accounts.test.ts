import { test } from 'node:test';
import assert from 'node:assert';
import { readGiftAccounts } from './gift-accounts';

test('reads accountHolder first, then the older field names', () => {
  const base = { bankName: 'BCA', accountNumber: '123' };
  const names = readGiftAccounts([
    { ...base, accountHolder: 'Amira' },
    { ...base, accountName: 'Reza' },
    { ...base, owner: 'Ibu Ratna' },
    { ...base, accountHolder: '  ' },
    { bankName: 'BCA' },
  ]).map((account) => account.accountName);
  assert.deepStrictEqual(names, ['Amira', 'Reza', 'Ibu Ratna', 'Nama Pemilik']);
});

test('ignores anything that is not a list of accounts', () => {
  assert.deepStrictEqual(readGiftAccounts(undefined), []);
  assert.deepStrictEqual(readGiftAccounts([null, 'x', { bankName: 1 }]), []);
});
