import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// A route in a folder named like an ignored one ("uploads/") works on this computer but never
// reaches GitHub, so it is missing in production.
test('git ignores no source file of any app', () => {
  const root = path.resolve(process.cwd(), '../..');
  const ignored = execFileSync(
    'git',
    [
      'ls-files', '--others', '--ignored', '--exclude-standard', '--',
      ':(glob)apps/*/src/**/*.ts', ':(glob)apps/*/src/**/*.tsx', ':(glob)apps/*/src/**/*.css',
    ],
    { cwd: root, encoding: 'utf8' },
  );
  assert.deepEqual(ignored.split('\n').filter(Boolean), []);
});
