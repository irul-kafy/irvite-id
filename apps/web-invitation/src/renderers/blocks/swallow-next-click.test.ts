import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { swallowNextClick } from './swallow-next-click';

const click = () => {
  const event = new Event('click');
  let stopped = false;
  event.stopPropagation = () => {
    stopped = true;
  };
  return { event, stopped: () => stopped };
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('swallowNextClick', () => {
  it('stops the click that follows a drag, so what lies behind is not selected', () => {
    const target = new EventTarget();
    swallowNextClick(target);
    const first = click();
    target.dispatchEvent(first.event);
    assert.equal(first.stopped(), true);
  });

  it('stops only that one click', () => {
    const target = new EventTarget();
    swallowNextClick(target);
    target.dispatchEvent(click().event);
    const second = click();
    target.dispatchEvent(second.event);
    assert.equal(second.stopped(), false);
  });

  it('leaves a later click alone when the drag produced none', async () => {
    const target = new EventTarget();
    swallowNextClick(target);
    await tick();
    const later = click();
    target.dispatchEvent(later.event);
    assert.equal(later.stopped(), false);
  });
});
