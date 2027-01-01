import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COVER_TRANSITION_IDS } from '../../utils/template-studio-model';
import { ENTER_EFFECT_OPTIONS } from './enter-motion-model';
import { EFFECT_OPTIONS, PRESS_OPTIONS } from './interaction-model';
import {
  COVER_TRANSITION_OPTIONS,
  CoverTransitionPicker,
  EnterEffectPicker,
  LOOP_ANIMATION_OPTIONS,
  LoopAnimationPicker,
  PressEffectPicker,
  PressStylePicker,
} from './motion-preview';

function countMatches(html: string, re: RegExp): number {
  return (html.match(re) ?? []).length;
}

test('CoverTransitionPicker renders all 12 cover transitions with preview stage and active state', () => {
  assert.deepEqual(
    COVER_TRANSITION_OPTIONS.map((o) => o.id),
    [...COVER_TRANSITION_IDS],
  );
  const html = renderToStaticMarkup(
    React.createElement(CoverTransitionPicker, {
      value: 'book-flip',
      onChange: () => {},
    }),
  );
  assert.match(html, /role="group" aria-label="Efek buka sampul"/);
  assert.equal(countMatches(html, /class="sx-mp-tile sx-mp-tile--cover/g), 12);
  for (const opt of COVER_TRANSITION_OPTIONS) {
    assert.match(html, new RegExp(`sx-mp-cover--${opt.id}`));
    const escapedLabel = opt.label.replace(/&/g, '&amp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(html, new RegExp(escapedLabel));
  }
  assert.match(html, /aria-pressed="true" data-motion-effect="book-flip"/);
  assert.equal(countMatches(html, /aria-pressed="true"/g), 1);
});

test('EnterEffectPicker renders all 9 enter effects and respects disabled state', () => {
  const enabledHtml = renderToStaticMarkup(
    React.createElement(EnterEffectPicker, {
      value: 'backInUp',
      onChange: () => {},
    }),
  );
  assert.equal(countMatches(enabledHtml, /class="sx-mp-tile sx-mp-tile--compact/g), ENTER_EFFECT_OPTIONS.length);
  for (const opt of ENTER_EFFECT_OPTIONS) {
    assert.match(enabledHtml, new RegExp(`sx-mp-enter--${opt.id}`));
  }
  assert.match(enabledHtml, /aria-pressed="true"[^>]*data-motion-effect="backInUp"/);
  assert.equal(countMatches(enabledHtml, /disabled=""/g), 0);

  const disabledHtml = renderToStaticMarkup(
    React.createElement(EnterEffectPicker, {
      value: 'fadeIn',
      disabled: true,
      onChange: () => {},
    }),
  );
  assert.equal(countMatches(disabledHtml, /disabled=""/g), ENTER_EFFECT_OPTIONS.length);
});

test('LoopAnimationPicker renders all 12 loop animations including new effects', () => {
  const html = renderToStaticMarkup(
    React.createElement(LoopAnimationPicker, {
      value: 'fly-across',
      onChange: () => {},
    }),
  );
  assert.deepEqual(
    LOOP_ANIMATION_OPTIONS.map((o) => o.id),
    [
      'none',
      'float-slow',
      'float-reverse',
      'fly-across',
      'sway-gentle',
      'pulse-glow',
      'spin-slow',
      'twinkle',
      'heartbeat',
      'breathe',
      'drift-down',
      'pendulum',
    ],
  );
  for (const opt of LOOP_ANIMATION_OPTIONS) {
    assert.match(html, new RegExp(`sx-mp-loop--${opt.id}`));
  }
  assert.match(html, /aria-pressed="true"[^>]*data-motion-effect="fly-across"/);
});

test('PressStylePicker and PressEffectPicker render all options and respect disabled state', () => {
  const pressHtml = renderToStaticMarkup(
    React.createElement(PressStylePicker, {
      value: 'shrink',
      onChange: () => {},
    }),
  );
  assert.equal(countMatches(pressHtml, /class="sx-mp-tile sx-mp-tile--compact/g), PRESS_OPTIONS.length);
  for (const opt of PRESS_OPTIONS) {
    assert.match(pressHtml, new RegExp(`sx-mp-press--${opt.id}`));
  }
  assert.match(pressHtml, /aria-pressed="true"[^>]*data-motion-effect="shrink"/);

  const pressDisabledHtml = renderToStaticMarkup(
    React.createElement(PressStylePicker, {
      value: 'none',
      disabled: true,
      onChange: () => {},
    }),
  );
  assert.equal(countMatches(pressDisabledHtml, /disabled=""/g), PRESS_OPTIONS.length);

  const fxHtml = renderToStaticMarkup(
    React.createElement(PressEffectPicker, {
      value: 'bounce',
      onChange: () => {},
    }),
  );
  assert.equal(countMatches(fxHtml, /class="sx-mp-tile sx-mp-tile--compact/g), EFFECT_OPTIONS.length);
  for (const opt of EFFECT_OPTIONS) {
    assert.match(fxHtml, new RegExp(`sx-mp-pressfx--${opt.id}`));
  }
  assert.match(fxHtml, /aria-pressed="true"[^>]*data-motion-effect="bounce"/);

  const fxDisabledHtml = renderToStaticMarkup(
    React.createElement(PressEffectPicker, {
      value: 'none',
      disabled: true,
      onChange: () => {},
    }),
  );
  assert.equal(countMatches(fxDisabledHtml, /disabled=""/g), EFFECT_OPTIONS.length);
});

test('studio.css defines selectors, keyframes, and reduced-motion override for all animated previews', () => {
  const cssPath = path.resolve(__dirname, 'studio.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  for (const opt of COVER_TRANSITION_OPTIONS) {
    assert.match(css, new RegExp(`\\.sx-mp-cover--${opt.id}\\s*\\{`), `Missing cover selector for ${opt.id}`);
  }
  for (const opt of ENTER_EFFECT_OPTIONS) {
    if (opt.id === 'none') continue;
    assert.match(css, new RegExp(`\\.sx-mp-enter--${opt.id}\\s*\\{`), `Missing enter selector for ${opt.id}`);
  }
  for (const opt of LOOP_ANIMATION_OPTIONS) {
    if (opt.id === 'none') continue;
    assert.match(css, new RegExp(`\\.sx-mp-loop--${opt.id}\\s*\\{`), `Missing loop selector for ${opt.id}`);
  }
  for (const opt of PRESS_OPTIONS) {
    if (opt.id === 'none') continue;
    assert.match(css, new RegExp(`\\.sx-mp-press--${opt.id}\\s*\\{`), `Missing press selector for ${opt.id}`);
  }
  for (const opt of EFFECT_OPTIONS) {
    if (opt.id === 'none') continue;
    assert.match(css, new RegExp(`\\.sx-mp-pressfx--${opt.id}\\s*\\{`), `Missing pressFx selector for ${opt.id}`);
  }

  // Ensure every animation name referenced in .sx-mp-* rules has a matching @keyframes definition.
  // 12 cover + 17 enter + 11 loop + 3 press + 4 pressFx = 47 animated effects.
  const animRefs = [...css.matchAll(/animation:\s*(sxMp\w+)/g)].map((m) => m[1]);
  assert.equal(animRefs.length, 47, `Expected 47 sxMp animation references, got ${animRefs.length}`);
  for (const name of new Set(animRefs)) {
    assert.match(css, new RegExp(`@keyframes\\s+${name}\\s*\\{`), `Missing @keyframes ${name}`);
  }

  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.sx-mp-cover-sheet/);
});
