import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { enterStateClass, motionClasses } from './motion';

const el = { enterTrigger: 'open', enterEffect: 'fadeIn', enterDelaySec: 0, animation: 'none', durationSec: 6 } as const;

describe('motionClasses', () => {
  it('revision 1 renders no motion classes', () => {
    assert.deepStrictEqual(
      motionClasses({ ...el, enterTrigger: 'open', enterEffect: 'fadeIn', animation: 'float-slow' }, 1),
      { enter: null, loop: null, style: {} },
    );
  });
  it('revision 2 maps enter and loop', () => {
    const m = motionClasses({ ...el, enterTrigger: 'scroll', enterEffect: 'zoomIn', enterDelaySec: 0.4, animation: 'pulse-glow', durationSec: 8 }, 2);
    assert.strictEqual(m.enter, 'gt-enter gt-enter--zoomIn');
    assert.strictEqual(m.loop, 'gt-anim-layer--pulse-glow');
    assert.strictEqual(m.style.animationDelay, '0.4s');
    assert.strictEqual(m.style.animationDuration, '8s');
  });
  it('off trigger or none effect gives no enter class', () => {
    assert.strictEqual(motionClasses({ ...el, enterTrigger: 'off' }, 2).enter, null);
    assert.strictEqual(motionClasses({ ...el, enterEffect: 'none' }, 2).enter, null);
  });
});

describe('enterStateClass', () => {
  it('server render (not armed) is never hidden', () => {
    assert.strictEqual(enterStateClass({ armed: false, isPreview: false, playing: false }), '');
  });
  it('arms only after mount and only outside the studio preview', () => {
    assert.strictEqual(enterStateClass({ armed: true, isPreview: false, playing: false }), ' gt-enter--armed');
    assert.strictEqual(enterStateClass({ armed: true, isPreview: true, playing: false }), '');
  });
  it('playing wins over armed, also in preview', () => {
    assert.strictEqual(enterStateClass({ armed: true, isPreview: false, playing: true }), ' gt-enter--play');
    assert.strictEqual(enterStateClass({ armed: true, isPreview: true, playing: true }), ' gt-enter--play');
  });
});

describe('enter css and observer', () => {
  const css = readFileSync(path.join(__dirname, 'blocks.css'), 'utf8');
  it('base .gt-enter does not hide; only the armed state does', () => {
    assert.doesNotMatch(css, /\.gt-enter\s*\{[^}]*opacity:\s*0/);
    assert.match(css, /\.gt-enter--armed:not\(\.gt-enter--play\)\s*\{\s*opacity:\s*0/);
  });
  it('observer uses threshold 0', () => {
    const src = readFileSync(path.join(__dirname, 'ElementMotion.tsx'), 'utf8');
    assert.match(src, /threshold:\s*0\s*[,}]/);
    assert.doesNotMatch(src, /threshold:\s*0\.15/);
  });
  it('reduced-motion block forces visible and no animation', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    assert.match(block, /\.gt-enter[^{]*\{[^}]*opacity:\s*1[^}]*animation:\s*none/);
  });
});
