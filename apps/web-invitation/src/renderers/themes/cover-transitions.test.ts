import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COVER_TRANSITION_IDS,
  ENTER_EFFECT_IDS,
  LOOP_ANIMATION_IDS,
  normalizeConfig,
} from '../../utils/config-normalizer';

test('normalizeConfig preserves all 12 cover transitions and falls back on unknown values', () => {
  assert.strictEqual(COVER_TRANSITION_IDS.length, 12);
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

test('generic-theme.css defines dedicated exit animations for all 12 effects without slide-up override', () => {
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

test('enter effects (18) and loop animations (12) normalize cleanly and have matching blocks.css keyframes', () => {
  assert.strictEqual(ENTER_EFFECT_IDS.length, 18);
  assert.strictEqual(LOOP_ANIMATION_IDS.length, 12);

  for (const enterEffect of ENTER_EFFECT_IDS) {
    const norm = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        {
          id: 'b1',
          kind: 'custom',
          label: 'Isi',
          height: { mode: 'auto' },
          elements: [
            {
              id: 'e1',
              kind: 'text',
              label: 'Teks',
              scope: 'page',
              positionMode: 'free',
              x: 10,
              y: 10,
              width: 200,
              zIndex: 1,
              opacity: 1,
              enterEffect,
            },
          ],
        },
      ],
    });
    const blk = norm.blocks!.find((b) => b.id === 'b1')!;
    assert.strictEqual(blk.elements[0]!.enterEffect, enterEffect);
  }

  for (const animation of LOOP_ANIMATION_IDS) {
    const norm = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        {
          id: 'b1',
          kind: 'custom',
          label: 'Isi',
          height: { mode: 'auto' },
          elements: [
            {
              id: 'e1',
              kind: 'text',
              label: 'Teks',
              scope: 'page',
              positionMode: 'free',
              x: 10,
              y: 10,
              width: 200,
              zIndex: 1,
              opacity: 1,
              animation,
            },
          ],
        },
      ],
    });
    const blk = norm.blocks!.find((b) => b.id === 'b1')!;
    assert.strictEqual(blk.elements[0]!.animation, animation);
  }

  const blocksCss = fs.readFileSync(path.resolve(__dirname, '../blocks/blocks.css'), 'utf8');
  for (const id of ENTER_EFFECT_IDS) {
    if (id === 'none') continue;
    const match = blocksCss.match(new RegExp(`\\.gt-enter--${id}\\.gt-enter--play\\s*\\{[^}]*animation-name:\\s*(gtBlk\\w+)`));
    assert.ok(match, `Missing .gt-enter--${id} rule in blocks.css`);
    assert.match(blocksCss, new RegExp(`@keyframes\\s+${match[1]}\\s*\\{`), `Missing @keyframes ${match[1]}`);
  }
  for (const id of LOOP_ANIMATION_IDS) {
    if (id === 'none') continue;
    const match = blocksCss.match(new RegExp(`\\.gt-blk-loop\\.gt-anim-layer--${id}\\s*\\{[^}]*animation-name:\\s*(gtBlk\\w+)`));
    assert.ok(match, `Missing .gt-blk-loop.gt-anim-layer--${id} rule in blocks.css`);
    assert.match(blocksCss, new RegExp(`@keyframes\\s+${match[1]}\\s*\\{`), `Missing @keyframes ${match[1]}`);
  }
});
