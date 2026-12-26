import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(__dirname, 'royal-velvet.tsx'), 'utf8');
const css = readFileSync(join(__dirname, 'royal-velvet.module.css'), 'utf8');

/** Every value passed to className, with the `${...}` parts of template strings removed. */
function plainClassNames(code: string): string[] {
  const quoted = [...code.matchAll(/className="([^"]*)"/g)].map((m) => m[1]);
  const templates = [...code.matchAll(/className=\{`([^`]*)`\}/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, ' '));
  return [...quoted, ...templates].flatMap((value) => value.split(/\s+/)).filter(Boolean);
}

test('Royal Velvet does not use utility classes, web-invitation has no Tailwind to style them', () => {
  assert.deepEqual([...new Set(plainClassNames(source))], []);
});

test('every class Royal Velvet takes from its stylesheet exists there', () => {
  const used = new Set([...source.matchAll(/styles\.(\w+)/g)].map((m) => m[1]));
  const defined = new Set([...css.matchAll(/\.([a-zA-Z]\w*)/g)].map((m) => m[1]));
  assert.ok(used.size > 0);
  assert.deepEqual([...used].filter((name) => !defined.has(name)), []);
});
