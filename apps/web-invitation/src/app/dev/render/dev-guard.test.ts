import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertDevOnly } from './dev-guard';

test('assertDevOnly calls notFound in production', () => {
  assert.throws(
    () => assertDevOnly('production'),
    (err: unknown) => String((err as { digest?: string }).digest ?? '').includes('404'),
  );
});

test('assertDevOnly lets development and test through', () => {
  assert.doesNotThrow(() => assertDevOnly('development'));
  assert.doesNotThrow(() => assertDevOnly('test'));
});

test('the page runs the guard before rendering anything', () => {
  const source = readFileSync(join(__dirname, 'page.tsx'), 'utf8');
  assert.match(source, /assertDevOnly\(\);\s*return/);
});
