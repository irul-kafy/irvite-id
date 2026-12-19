import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lockBodyScroll, sheetHandlers, trapTabTarget } from './popup-sheet';

describe('PopupSheet handlers', () => {
  it('Esc, backdrop click and close button call onClose', () => {
    let closed = 0;
    const h = sheetHandlers(() => {
      closed += 1;
    });
    let prevented = false;
    h.onKeyDown({ key: 'Escape', preventDefault: () => (prevented = true) });
    assert.equal(closed, 1);
    assert.equal(prevented, true);
    h.onKeyDown({ key: 'a', preventDefault: () => undefined });
    assert.equal(closed, 1);
    const backdrop = {};
    h.onBackdropClick({ target: backdrop, currentTarget: backdrop });
    assert.equal(closed, 2);
    // A click inside the card bubbles to the backdrop but does not close.
    h.onBackdropClick({ target: {}, currentTarget: backdrop });
    assert.equal(closed, 2);
    h.onCloseClick();
    assert.equal(closed, 3);
  });

  it('Tab wraps focus inside the card', () => {
    const a = { id: 'a' };
    const b = { id: 'b' };
    assert.equal(trapTabTarget([a, b], b, false), a);
    assert.equal(trapTabTarget([a, b], a, true), b);
    assert.equal(trapTabTarget([a, b], a, false), null);
    // Focus outside the card comes back in.
    assert.equal(trapTabTarget([a, b], { id: 'x' }, false), a);
    assert.equal(trapTabTarget([], a, false), null);
  });

  it('locks body scroll and restores the previous value', () => {
    const body = { style: { overflow: 'auto' } };
    const restore = lockBodyScroll(body);
    assert.equal(body.style.overflow, 'hidden');
    restore();
    assert.equal(body.style.overflow, 'auto');
  });
});
