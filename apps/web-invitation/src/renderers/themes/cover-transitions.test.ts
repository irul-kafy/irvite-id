import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COVER_TRANSITION_IDS, normalizeConfig } from '../../utils/config-normalizer';

test('normalizeConfig preserves all 10 cover transitions and falls back on unknown values', () => {
  assert.strictEqual(COVER_TRANSITION_IDS.length, 10);
  for (const id of COVER_TRANSITION_IDS) {
    const normalized = normalizeConfig({
      version: 1,
      entrance: { coverTransition: id, sectionReveal: 'fade-up', speed: 'normal' },
    });
    assert.strictEqual(normalized.entrance?.coverTransition, id);
  }
  const fallback = normalizeConfig({
    version: 1,
    entrance: { coverTransition: 'teleport-invalid', sectionReveal: 'fade-up', speed: 'normal' },
  });
  assert.strictEqual(fallback.entrance?.coverTransition, 'slide-up');
});

test('generic-theme.css defines dedicated exit animations for all 10 effects without slide-up override', () => {
  const cssPath = path.resolve(__dirname, 'generic-theme.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  // Root-cause guard: bare .gt-cover--exiting must NEVER force gt-slide-up-out.
  const bareMatch = css.match(/\.gt-cover--exiting\s*\{([^}]*)\}/);
  assert.ok(bareMatch, 'missing .gt-cover--exiting rule');
  assert.doesNotMatch(bareMatch[1]!, /gt-slide-up-out/);

  for (const id of COVER_TRANSITION_IDS) {
    const re = new RegExp(`\\.gt-cover--tx-${id}\\.gt-cover--exiting\\s*\\{[^}]*animation:\\s*gt-`);
    assert.match(css, re, `Missing dedicated exit animation for ${id}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
