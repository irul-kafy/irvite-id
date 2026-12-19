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
  it('off trigger or none effect gives no enter class or enter css vars', () => {
    const off = motionClasses({ ...el, enterTrigger: 'off', enterDurationSec: 1.5, enterDistancePx: 48 }, 2);
    const none = motionClasses({ ...el, enterEffect: 'none', enterDurationSec: 1.5, enterDistancePx: 48 }, 2);
    assert.strictEqual(off.enter, null);
    assert.strictEqual(none.enter, null);
    assert.strictEqual(off.style['--gt-enter-dur'], undefined);
    assert.strictEqual(off.style['--gt-enter-dist'], undefined);
    assert.strictEqual(none.style['--gt-enter-dur'], undefined);
    assert.strictEqual(none.style['--gt-enter-dist'], undefined);
  });
  it('sets --gt-enter-dur and --gt-enter-dist in revision 2 and defaults to 0.8s / 24px', () => {
    const custom = motionClasses({ ...el, enterTrigger: 'scroll', enterEffect: 'fadeInUp', enterDurationSec: 1.4, enterDistancePx: 48 }, 2);
    assert.strictEqual(custom.style['--gt-enter-dur'], '1.4s');
    assert.strictEqual(custom.style['--gt-enter-dist'], '48px');

    const defaults = motionClasses({ ...el, enterTrigger: 'open', enterEffect: 'fadeInUp' }, 2);
    assert.strictEqual(defaults.style['--gt-enter-dur'], '0.8s');
    assert.strictEqual(defaults.style['--gt-enter-dist'], '24px');

    const rev1 = motionClasses({ ...el, enterTrigger: 'open', enterEffect: 'fadeInUp', enterDurationSec: 1.4, enterDistancePx: 48 }, 1);
    assert.deepStrictEqual(rev1.style, {});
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
  it('enter css drives duration and distance from CSS variables without raw 24px/-24px/-6px', () => {
    const start = css.indexOf('/* ---- Gerak: enter animations (revision 2) ---- */');
    const end = css.indexOf('/* ---- Gerak: loop animations');
    assert.ok(start >= 0 && end > start, 'enter css block markers must exist');
    const enterBlock = css.slice(start, end);
    assert.match(enterBlock, /\.gt-enter--play\s*\{[^}]*animation-duration:\s*var\(--gt-enter-dur,\s*0\.8s\)/);
    const withoutFallback = enterBlock.replace(/var\(--gt-enter-dist,\s*24px\)/g, 'VAR_DIST');
    assert.doesNotMatch(withoutFallback, /-?24px/);
    assert.doesNotMatch(withoutFallback, /-6px/);
    assert.match(enterBlock, /gtBlkBackInUp[\s\S]*?calc\(var\(--gt-enter-dist,\s*24px\)\s*\*\s*-0\.25\)/);
  });
  it('ElementMotion forwards --gt-enter-dur and --gt-enter-dist to enter wrapper', () => {
    const src = readFileSync(path.join(__dirname, 'ElementMotion.tsx'), 'utf8');
    assert.match(src, /'--gt-enter-dur':\s*m\.style\['--gt-enter-dur'\]/);
    assert.match(src, /'--gt-enter-dist':\s*m\.style\['--gt-enter-dist'\]/);
  });
});
