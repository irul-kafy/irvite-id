import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { focusAfterToggle, focusReturnTarget, sheetHandlers, trapTabTarget } from './popup-sheet';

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

});

describe('focusReturnTarget (M-2)', () => {
  interface Fake {
    name: string;
    isConnected: boolean;
    focusable: boolean;
    inHidden: boolean;
    child: Fake | null;
  }
  const fake = (name: string, over: Partial<Fake> = {}): Fake => ({
    name,
    isConnected: true,
    focusable: false,
    inHidden: false,
    child: null,
    ...over,
  });
  const asEl = (f: Fake) =>
    ({
      isConnected: f.isConnected,
      matches: () => f.focusable,
      closest: (sel: string) => (sel === '[hidden]' && f.inHidden ? {} : null),
      querySelectorAll: () => (f.child ? [asEl(f.child)] : []),
      name: f.name,
    }) as unknown as HTMLElement;

  it('returns the trigger itself or its first focusable child', () => {
    assert.equal((focusReturnTarget(asEl(fake('btn', { focusable: true }))) as unknown as Fake).name, 'btn');
    const wrapper = fake('box', { child: fake('inner', { focusable: true }) });
    assert.equal((focusReturnTarget(asEl(wrapper)) as unknown as Fake).name, 'inner');
  });

  it('rejects a missing, detached or hidden trigger, and a hidden focusable child', () => {
    assert.equal(focusReturnTarget(null), null);
    assert.equal(focusReturnTarget(asEl(fake('btn', { focusable: true, isConnected: false }))), null);
    assert.equal(focusReturnTarget(asEl(fake('btn', { focusable: true, inHidden: true }))), null);
    const wrapper = fake('box', { child: fake('inner', { focusable: true, inHidden: true }) });
    assert.equal(focusReturnTarget(asEl(wrapper)), null);
  });
});

describe('focusAfterToggle (M-2)', () => {
  const hidden = new Set(['self', 'secret']);
  const opts = {
    isHidden: (n: string) => hidden.has(n),
    focusableIn: (n: string) => (n.startsWith('btn') || n === 'self' ? n : null),
    visibleAncestor: (n: string) => `section-of-${n}`,
  };

  it('does nothing when nothing had focus or the focused element is still shown', () => {
    assert.equal(focusAfterToggle({ ...opts, focused: null, targets: ['btn-a'] }), null);
    assert.equal(focusAfterToggle({ ...opts, focused: 'btn-x', targets: ['btn-a'] }), null);
  });

  it('moves to the first shown, focusable target when the focused element was hidden', () => {
    assert.equal(focusAfterToggle({ ...opts, focused: 'self', targets: ['self', 'secret', 'text', 'btn-a', 'btn-b'] }), 'btn-a');
  });

  it('falls back to the nearest visible ancestor container', () => {
    assert.equal(focusAfterToggle({ ...opts, focused: 'self', targets: ['self', 'text'] }), 'section-of-self');
    assert.equal(
      focusAfterToggle({ ...opts, visibleAncestor: () => null, focused: 'self', targets: ['self'] }),
      null,
    );
  });
});
