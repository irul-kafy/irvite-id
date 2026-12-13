import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { motionClasses } from './motion';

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
