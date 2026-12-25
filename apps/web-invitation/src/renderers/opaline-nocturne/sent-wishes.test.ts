import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { withSentWishes } from './sent-wishes';

const wish = (id: string) => ({ id, name: `Tamu ${id}`, message: 'Selamat' });

test('a wish just sent is listed first', () => {
  assert.deepEqual(withSentWishes([wish('baru')], [wish('lama')]).map((w) => w.id), ['baru', 'lama']);
});

test('a sent wish that the server already lists is shown once', () => {
  assert.deepEqual(withSentWishes([wish('baru')], [wish('baru'), wish('lama')]).map((w) => w.id), ['baru', 'lama']);
});

test('the adapted list, new on every render, never goes into an effect', () => {
  const source = readFileSync(path.join(__dirname, 'opaline-nocturne.tsx'), 'utf8');
  assert.doesNotMatch(source, /\[invitationData[.\]]/);
});

test('royal velvet uses React names for SVG attributes', () => {
  const source = readFileSync(path.join(__dirname, '../royal-velvet/royal-velvet.tsx'), 'utf8');
  assert.doesNotMatch(source, /\sstroke-line(cap|join)=/);
});
