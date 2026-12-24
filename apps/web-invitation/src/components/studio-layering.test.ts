import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

const layerOf = (css: string, selector: string) => {
  const rule = css.match(new RegExp(`\\${selector}\\s*\\{[^}]*?z-index:\\s*(\\d+)`));
  assert.ok(rule, `${selector} has no z-index`);
  return Number(rule[1]);
};

const drawer = () => layerOf(read('template-customizer-studio.css'), '.irv-studio-drawer');

// On a phone the studio drawer fills the screen: anything under it cannot be seen
test('the sign-in dialog opens above the studio drawer', () => {
  assert.ok(layerOf(read('client-auth-modal.css'), '.irv-auth-backdrop') > drawer());
});

test('the draft notice shows above the studio drawer', () => {
  const studio = read('template-customizer-studio.tsx');
  const notice = studio.slice(studio.indexOf('{draftNotice && ('));
  const layer = notice.match(/zIndex:\s*(\d+)/);

  assert.ok(layer, 'the draft notice has no zIndex');
  assert.ok(Number(layer[1]) > drawer());
});
