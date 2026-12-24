import test from 'node:test';
import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// The admin shell turns dark while several screens keep fixed light surfaces.
// These checks keep text readable on both.
const APP_DIR = fileURLToPath(new URL('.', import.meta.url));

function sources(dir: string): { file: string; code: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    if (!entry.name.endsWith('.tsx')) return [];
    return [{ file: relative(APP_DIR, path).replaceAll('\\', '/'), code: readFileSync(path, 'utf8') }];
  });
}

const read = (file: string) => readFileSync(join(APP_DIR, file), 'utf8');

const WHITE_SURFACE = /background(?:Color)?:\s*(?:[^,\n]*\?\s*)?'(?:#fff|#ffffff|white)'/;
const CONTAINER = /maxWidth|flexDirection/;
const OWN_INK = /(?<![\w-])color:/;

test('a white box or dialog sets its own text colour instead of inheriting the theme one', () => {
  const missing = sources(APP_DIR).flatMap(({ file, code }) =>
    [...code.matchAll(/\{[^{}]*\}/g)]
      .filter(([style]) => WHITE_SURFACE.test(style) && CONTAINER.test(style) && !OWN_INK.test(style))
      .map((match) => `${file}:${code.slice(0, match.index).split('\n').length}`),
  );
  assert.deepStrictEqual(missing, []);
});

test('the title of the clear-content dialog does not use the theme colour on its white box', () => {
  const title = read('events/[eventId]/components/template-content-editor.tsx').match(
    /<h3 style=\{\{[^}]*\}\}>\s*Kosongkan Konten Template\?/,
  );
  assert.ok(title, 'dialog title not found');
  assert.match(title[0], /color: '#0f172a'/);
});

test('no component paints the brand colour as a background, because it turns cream in dark mode', () => {
  const offenders = sources(APP_DIR)
    .filter(({ code }) => /background[^\n]*var\(--admin-brand[,)]/.test(code))
    .map(({ file }) => file);
  assert.deepStrictEqual(offenders, []);
});

test('the selected pricing tab follows the theme ink', () => {
  const code = read('pricing/page.tsx');
  assert.match(code, /color: selected \? 'var\(--admin-brand\)'/);
  assert.match(code, /'3px solid var\(--admin-brand\)'/);
});

test('green and red buttons keep white text readable on the dark theme', () => {
  const css = read('globals.css');
  assert.match(css, /html\.dark \.btn-success\s*\{[^}]*background:\s*#047857/);
  assert.match(css, /html\.dark \.btn-danger\s*\{[^}]*background:\s*#dc2626/);
});

test('the hidden-template badge is dark enough for white text', () => {
  assert.doesNotMatch(read('templates/page.tsx'), /#eab308/);
});

test('event screens do not fall back to a fixed light panel behind theme text', () => {
  const offenders = sources(join(APP_DIR, 'events'))
    .filter(({ code }) => /var\(--admin-surface-raised,\s*#/.test(code))
    .map(({ file }) => file);
  assert.deepStrictEqual(offenders, []);
});
