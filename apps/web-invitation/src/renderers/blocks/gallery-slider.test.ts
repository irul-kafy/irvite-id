import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  dragDelta,
  DRAG_THRESHOLD_PX,
  isDrag,
  isSidewaysDrag,
  nextAutoplayPage,
  pageFromScroll,
  SWIPE_PAGE_PX,
  swipeTargetPage,
} from './gallery-slider';
import { galleryPages, perPage } from './gallery-model';

const running = { paused: false, visible: true, reducedMotion: false };

describe('nextAutoplayPage', () => {
  it('advances one page', () => {
    assert.equal(nextAutoplayPage({ ...running, page: 0, pageCount: 5 }), 1);
    assert.equal(nextAutoplayPage({ ...running, page: 3, pageCount: 5 }), 4);
  });

  it('wraps from the last page back to the first', () => {
    assert.equal(nextAutoplayPage({ ...running, page: 4, pageCount: 5 }), 0);
  });

  it('returns null when paused, off screen, under reduced motion, or with one page', () => {
    assert.equal(nextAutoplayPage({ ...running, page: 0, pageCount: 5, paused: true }), null);
    assert.equal(nextAutoplayPage({ ...running, page: 0, pageCount: 5, visible: false }), null);
    assert.equal(nextAutoplayPage({ ...running, page: 0, pageCount: 5, reducedMotion: true }), null);
    assert.equal(nextAutoplayPage({ ...running, page: 0, pageCount: 1 }), null);
    assert.equal(nextAutoplayPage({ ...running, page: 0, pageCount: 0 }), null);
  });

  it('a page past the end (photos removed) restarts at 0', () => {
    assert.equal(nextAutoplayPage({ ...running, page: 9, pageCount: 3 }), 0);
  });
});

describe('pageFromScroll', () => {
  it('rounds to the nearest page', () => {
    assert.equal(pageFromScroll(0, 300, 5), 0);
    assert.equal(pageFromScroll(149, 300, 5), 0);
    assert.equal(pageFromScroll(151, 300, 5), 1);
    assert.equal(pageFromScroll(600, 300, 5), 2);
  });

  it('clamps negative and past-end values', () => {
    assert.equal(pageFromScroll(-120, 300, 5), 0);
    assert.equal(pageFromScroll(99999, 300, 5), 4);
  });

  it('is 0 without a usable page size or pages', () => {
    assert.equal(pageFromScroll(500, 0, 5), 0);
    assert.equal(pageFromScroll(500, 300, 0), 0);
  });
});

describe('dragDelta and isDrag', () => {
  it('dragging left scrolls forward', () => {
    assert.equal(dragDelta(200, 150), 50);
    assert.equal(dragDelta(150, 200), -50);
    assert.equal(dragDelta(10, 10), 0);
  });

  it('counts more than 5px as a drag', () => {
    assert.equal(DRAG_THRESHOLD_PX, 5);
    assert.equal(isDrag(5), false);
    assert.equal(isDrag(-5), false);
    assert.equal(isDrag(6), true);
    assert.equal(isDrag(-6), true);
  });
});

describe('isSidewaysDrag (slideDown4 swipe)', () => {
  it('is a page swipe only when mostly horizontal and past the threshold', () => {
    assert.equal(isSidewaysDrag(DRAG_THRESHOLD_PX + 1, 0), true);
    assert.equal(isSidewaysDrag(-20, 5), true);
    assert.equal(isSidewaysDrag(DRAG_THRESHOLD_PX, 0), false);
  });

  it('never takes a vertical or diagonal-vertical move (page scroll stays with the page)', () => {
    assert.equal(isSidewaysDrag(0, 40), false);
    assert.equal(isSidewaysDrag(10, 30), false);
    assert.equal(isSidewaysDrag(20, 20), false);
  });
});

describe('swipeTargetPage (slideDown4 swipe)', () => {
  it('a sideways swipe past SWIPE_PAGE_PX moves exactly one page: left = next, right = previous', () => {
    assert.equal(swipeTargetPage(2, SWIPE_PAGE_PX, 6), 3);
    assert.equal(swipeTargetPage(2, -SWIPE_PAGE_PX, 6), 1);
    assert.equal(swipeTargetPage(2, 300, 6), 3);
  });

  it('a short swipe stays; the ends clamp', () => {
    assert.equal(swipeTargetPage(2, SWIPE_PAGE_PX - 1, 6), 2);
    assert.equal(swipeTargetPage(5, 80, 6), 5);
    assert.equal(swipeTargetPage(0, -80, 6), 0);
  });
});

describe('slide paging', () => {
  it('60 photos at 4 per page give 15 full pages', () => {
    const photos = Array.from({ length: 60 }, (_, i) => i);
    const pages = galleryPages(photos, perPage('slideDown4'));
    assert.equal(pages.length, 15);
    assert.equal(pages[14].length, 4);
    assert.deepEqual(pages[14], [56, 57, 58, 59]);
  });
});
