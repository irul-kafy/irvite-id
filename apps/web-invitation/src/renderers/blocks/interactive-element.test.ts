import test from 'node:test';
import assert from 'node:assert';
import { shouldRunPressEffect } from './InteractiveElement';

test('shouldRunPressEffect: no effect, or reduced motion, never marks the effect as running', () => {
  const media = (matches: boolean) => () => ({ matches });
  assert.equal(shouldRunPressEffect({ action: 'maps', pressEffect: 'pulse' }, media(false)), true);
  assert.equal(shouldRunPressEffect({ action: 'maps', pressEffect: 'pulse' }, media(true)), false);
  assert.equal(shouldRunPressEffect({ action: 'maps', pressEffect: 'none' }, media(false)), false);
  assert.equal(shouldRunPressEffect({ action: 'maps' }, media(false)), false);
  // No matchMedia (old browsers, SSR): run it; the CSS still guards reduced motion.
  assert.equal(shouldRunPressEffect({ action: 'maps', pressEffect: 'spin' }, undefined), true);
});
