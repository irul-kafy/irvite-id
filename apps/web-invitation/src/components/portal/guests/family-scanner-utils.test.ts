import test from 'node:test';
import assert from 'node:assert/strict';
import { formatScannerSourceLabel, parseFamilyQrCode } from './family-scanner-utils';

const CODE = 'AbCdEfGhIjKlMnOpQrStUv';

test('parseFamilyQrCode accepts raw 22-char code and trusted /i/<code> URLs', () => {
  assert.equal(parseFamilyQrCode(CODE), CODE);
  assert.equal(parseFamilyQrCode(`  ${CODE}  `), CODE);
  assert.equal(parseFamilyQrCode(`https://irvite.id/i/${CODE}`), CODE);
  assert.equal(parseFamilyQrCode(`https://irvite-id.vercel.app/i/${CODE}`), CODE);
  assert.equal(parseFamilyQrCode(`http://localhost:3002/i/${CODE}`), CODE);
  assert.equal(
    parseFamilyQrCode(`https://custom.example/i/${CODE}`, 'https://custom.example'),
    CODE,
  );
});

test('parseFamilyQrCode rejects foreign domains, queries, hashes, credentials, and bad codes', () => {
  assert.equal(parseFamilyQrCode(''), null);
  assert.equal(parseFamilyQrCode('too-short'), null);
  assert.equal(parseFamilyQrCode(`https://evil.example/i/${CODE}`), null);
  assert.equal(parseFamilyQrCode(`https://irvite.id/i/${CODE}?x=1`), null);
  assert.equal(parseFamilyQrCode(`https://irvite.id/i/${CODE}#top`), null);
  assert.equal(parseFamilyQrCode(`https://user:pass@irvite.id/i/${CODE}`), null);
  assert.equal(parseFamilyQrCode(`https://irvite.id/e/${CODE}`), null);
  assert.equal(parseFamilyQrCode(`https://irvite.id/i/short`), null);
});

test('formatScannerSourceLabel returns Indonesian labels only', () => {
  assert.equal(formatScannerSourceLabel('FAMILY'), 'Keluarga');
  assert.equal(formatScannerSourceLabel('STAFF'), 'Petugas');
  assert.equal(formatScannerSourceLabel(null), null);
  assert.equal(formatScannerSourceLabel(undefined), null);
});
