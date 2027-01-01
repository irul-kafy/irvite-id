import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankPress, isBlankStage } from './blank-stage';

/** Stand-in for a DOM node: answers `closest` for the classes of itself and its parents. */
const node = (...classes: string[]) =>
  ({ closest: (selector: string) => (selector.split(',').some((s) => classes.includes(s.trim())) ? {} : null) }) as unknown as Element;

const AROUND = node('.sx-phone-wrap');
const TOOLBAR = node('.sx-frame-slot', '.sx-phone-wrap');

test('only the empty space around the phone counts as blank', () => {
  assert.equal(isBlankStage(AROUND), true);
  assert.equal(isBlankStage(TOOLBAR), false, 'phone, and the toolbar that sticks out of it');
  assert.equal(isBlankStage(node('.sx-secrail')), false, 'section list beside the phone');
  assert.equal(isBlankStage(node('.sx-zoom')), false, 'zoom buttons');
  assert.equal(isBlankStage(null), false);
});

test('a press that starts and ends on the empty space is a click outside', () => {
  const press = createBlankPress();
  press.down(AROUND);
  press.up(AROUND);
  assert.equal(press.click(AROUND), true);
  assert.equal(press.click(AROUND), false, 'one press, one click');
});

test('a drag from the toolbar that ends outside keeps the selection', () => {
  const press = createBlankPress();
  press.down(TOOLBAR);
  press.up(AROUND);
  assert.equal(press.click(AROUND), false);
});

test('a press outside that is let go on the phone or its toolbar keeps the selection', () => {
  const press = createBlankPress();
  press.down(AROUND);
  press.up(TOOLBAR);
  // The browser sends this click to what both ends share: the canvas around the phone.
  assert.equal(press.click(AROUND), false);
});
