import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { columnWidth, layoutScale } from './block-layout';
import { frameSize, pageEnd, placeInFrame } from './page-frame';

/** The phone of the demo on a 1536x864 laptop: 386x808 inside, shown at `zoom`, `left`/`top` on the screen. */
const phone = (zoom: number, scrollTop = 0) => ({
  clientWidth: 386,
  clientHeight: 808,
  offsetWidth: 386,
  scrollTop,
  scrollHeight: 20000,
  getBoundingClientRect: () => ({ left: 604, top: 110, bottom: 110 + 808 * zoom, width: 386 * zoom }),
});
const laptop = { innerWidth: 1536, innerHeight: 864, scrollY: 0, document: { documentElement: { scrollHeight: 864 } } };

it('a design in the demo phone is laid out for that phone, not for the laptop window', () => {
  const size = frameSize(phone(0.85), laptop);
  assert.deepEqual(size, { width: 386, height: 808 });
  // 480px wide on the laptop window, so everything sat to the right and was cut off.
  assert.ok(390 * layoutScale(columnWidth(size!.width)) <= 386);
});

it('without a frame the window counts, as on the invitation of a guest', () => {
  assert.deepEqual(frameSize(null, laptop), { width: 1536, height: 864 });
  assert.deepEqual(placeInFrame({ top: -300, bottom: 500 }, null), { top: -300, bottom: 500 });
});

it('a frame that is not on screen has no size yet', () => {
  assert.equal(frameSize({ ...phone(1), clientWidth: 0, clientHeight: 0 }, laptop), null);
});

it('a zoomed frame still reports the distance that was really scrolled', () => {
  for (const zoom of [0.75, 0.85, 1]) {
    const top = 110 - 4220 * zoom;
    const place = placeInFrame({ top, bottom: top + 808 * zoom }, phone(zoom));
    assert.ok(Math.abs(place.top + 4220) < 0.01, `${zoom}: ${place.top}`);
    assert.ok(Math.abs(place.bottom + 4220 - 808) < 0.01, `${zoom}: ${place.bottom}`);
  }
});

it('the end of the page is the end of what scrolls', () => {
  assert.equal(pageEnd(phone(0.85, 0), laptop), false);
  assert.equal(pageEnd(phone(0.85, 20000 - 808), laptop), true);
  const page = { ...laptop, document: { documentElement: { scrollHeight: 5000 } } };
  assert.equal(pageEnd(null, { ...page, scrollY: 100 }), false);
  assert.equal(pageEnd(null, { ...page, scrollY: 5000 - 864 }), true);
  // Nothing to scroll is not "the end".
  assert.equal(pageEnd(null, laptop), false);
});

it('the demo tells the design which frame it is in', () => {
  const src = readFileSync(join(__dirname, '../../components/template-customizer-studio.tsx'), 'utf8');
  assert.match(src, /<PageFrameContext\.Provider value=\{pageFrame\}>\s*<RenderTheme/);
  assert.match(src, /ref=\{setPageFrame\}\s+className="irv-studio-device-scroller"|className="irv-studio-device-scroller"\s+ref=\{setPageFrame\}/);
});

it('pressing a menu in the demo phone does not push the phone under the top bar', () => {
  const css = readFileSync(join(__dirname, '../../components/template-customizer-studio.css'), 'utf8');
  const framed = css.match(/\.irv-studio-preview-stage\.is-device-mobile,\s*\.irv-studio-preview-stage\.is-device-tablet \{([^}]*)\}/);
  assert.match(framed?.[1] ?? '', /scroll-padding-top: calc\(var\(--irv-studio-bar-h\) \+ \d+px\);/);
});
