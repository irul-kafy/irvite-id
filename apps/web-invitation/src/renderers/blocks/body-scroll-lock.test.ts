import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inertSiblings, lockBodyScroll } from './body-scroll-lock';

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

describe('inertSiblings (popup sheet, M-1)', () => {
  const node = (extra: Partial<{ inert: boolean; live: boolean }> = {}) => ({
    inert: extra.inert ?? false,
    matches: (sel: string) => Boolean(extra.live) && sel.includes('aria-live'),
  });
  const tree = () => {
    const toast = node({ live: true });
    const cover = node();
    const main = node();
    const sheet = { ...node(), parentElement: null as unknown };
    const parent = { children: [toast, cover, main, sheet] };
    sheet.parentElement = parent;
    return { toast, cover, main, sheet: sheet as typeof sheet & { parentElement: typeof parent } };
  };

  it('makes the sheet siblings inert, leaves the sheet and live regions alone, restores on release', () => {
    const { toast, cover, main, sheet } = tree();
    const release = inertSiblings(sheet);
    assert.equal(cover.inert, true);
    assert.equal(main.inert, true);
    assert.equal(sheet.inert, false);
    assert.equal(toast.inert, false);
    release();
    assert.equal(cover.inert, false);
    assert.equal(main.inert, false);
  });

  it('is ref-counted per node and keeps a node that was already inert inert', () => {
    const { cover, main, sheet } = tree();
    cover.inert = true;
    const a = inertSiblings(sheet);
    const b = inertSiblings(sheet);
    a();
    a();
    assert.equal(main.inert, true, 'a double release does not free another holder');
    b();
    assert.equal(main.inert, false);
    assert.equal(cover.inert, true, 'was inert before: stays inert');
  });

  it('a sheet without a parent is a no-op', () => {
    const release = inertSiblings({ inert: false, parentElement: null });
    release();
  });
});
