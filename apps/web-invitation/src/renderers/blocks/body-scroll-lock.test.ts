import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lockBodyScroll } from './body-scroll-lock';

describe('lockBodyScroll (shared, ref-counted)', () => {
  it('locks body scroll and restores the previous value', () => {
    const body = { style: { overflow: 'auto' } };
    const release = lockBodyScroll(body);
    assert.equal(body.style.overflow, 'hidden');
    release();
    assert.equal(body.style.overflow, 'auto');
  });

  it('two locks released in either order restore the original value, not hidden', () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const body = { style: { overflow: '' } };
      const releases = [lockBodyScroll(body), lockBodyScroll(body)];
      assert.equal(body.style.overflow, 'hidden');
      releases[order[0]]();
      assert.equal(body.style.overflow, 'hidden', 'still locked while one holder remains');
      releases[order[1]]();
      assert.equal(body.style.overflow, '');
    }
  });

  it('releasing twice does not unlock another holder', () => {
    const body = { style: { overflow: 'scroll' } };
    const a = lockBodyScroll(body);
    const b = lockBodyScroll(body);
    a();
    a();
    assert.equal(body.style.overflow, 'hidden');
    b();
    assert.equal(body.style.overflow, 'scroll');
  });

  it('a new lock after a full release snapshots the current value again', () => {
    const body = { style: { overflow: 'auto' } };
    lockBodyScroll(body)();
    body.style.overflow = 'clip';
    const r = lockBodyScroll(body);
    r();
    assert.equal(body.style.overflow, 'clip');
  });
});
