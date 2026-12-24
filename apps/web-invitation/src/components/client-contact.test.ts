import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fillContactFromAccount } from './client-contact';

// Plays the part of a useState setter: it receives an updater and keeps the result.
function field(start: string) {
  const box = { value: start };
  return { box, set: (next: (now: string) => string) => void (box.value = next(box.value)) };
}

test('empty name and WhatsApp are filled from the account', () => {
  const name = field('');
  const phone = field('');
  fillContactFromAccount({ name: 'Ratna', phone: '+628111' }, name.set, phone.set);
  assert.deepStrictEqual([name.box.value, phone.box.value], ['Ratna', '+628111']);
});

test('what the client already typed is kept', () => {
  const name = field('Ibu Ratna');
  const phone = field('0899');
  fillContactFromAccount({ name: 'Ratna', phone: '+628111' }, name.set, phone.set);
  assert.deepStrictEqual([name.box.value, phone.box.value], ['Ibu Ratna', '0899']);
});

test('an account without a phone number leaves the field empty', () => {
  const phone = field('');
  fillContactFromAccount({ name: 'Ratna', phone: null }, field('').set, phone.set);
  assert.strictEqual(phone.box.value, '');
});

test('the studio fills the form both for a returning session and right after signing in', () => {
  const studio = readFileSync(new URL('./template-customizer-studio.tsx', import.meta.url), 'utf8');
  assert.strictEqual(studio.split('fillContactFromAccount(').length - 1, 2);
});
