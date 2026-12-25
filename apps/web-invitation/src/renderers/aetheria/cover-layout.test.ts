import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const css = readFileSync(
  path.resolve(process.cwd(), 'src/renderers/aetheria/InvitationTemplate.module.css'),
  'utf8',
);
/** Height of the "AETHERIA" line at the top of the cover on a phone, measured in the browser. */
const TOP_LINE_HEIGHT = 21;

for (const query of ['@media(max-width:600px)', '@container (max-width: 600px)']) {
  test(`the cover text starts below the top line: ${query}`, () => {
    const rules = css.split('\n').find((line) => line.startsWith(query)) ?? '';
    const top = Number(rules.match(/\.coverTop\{top:(\d+)px/)?.[1]);
    const copy = Number(rules.match(/\.coverCopy\{padding-top:(\d+)px/)?.[1]);
    assert.ok(copy >= top + TOP_LINE_HEIGHT, `text at ${copy}px, top line ends at ${top + TOP_LINE_HEIGHT}px`);
  });
}
