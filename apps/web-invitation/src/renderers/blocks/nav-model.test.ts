import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeBlockAt,
  hasShownMusicToggle,
  isFixedLayerElement,
  musicToggleColors,
  navColors,
  resolveNavItems,
  withMinAlpha,
} from './nav-model';
import { contrastRatio, solidOver } from './widget-style';
import { autoDesignHeightPx } from './block-layout';
import { normalizeConfig } from '../../utils/config-normalizer';

const blocksOf = (blocks: unknown[]) =>
  normalizeConfig({ version: 1, layoutMode: 'blocks', renderRevision: 2, blocks }).blocks!;
const toggle = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: 'musicToggle', width: 48, ...extra });
const theme = { primaryColor: '#7A1F3D', backgroundColor: '#FFF8F0' };

describe('resolveNavItems', () => {
  const blocks = blocksOf([
    { id: 'cv', kind: 'cover', elements: [] },
    { id: 'a', kind: 'custom', elements: [] },
    { id: 'h', kind: 'custom', hidden: true, elements: [] },
    { id: 'b', kind: 'custom', elements: [] },
    { id: 'p', kind: 'popup', elements: [] },
  ]);
  it('drops missing, cover, popup and hidden targets and keeps the order', () => {
    const items = ['b', 'zz', 'cv', 'a', 'p', 'h', 'b'].map((blockId, i) => ({ blockId, label: `L${i}` }));
    assert.deepEqual(resolveNavItems(items, blocks).map((i) => i.label), ['L0', 'L3', 'L6']);
  });
});

describe('navColors', () => {
  const contrasts = (el: Parameters<typeof navColors>[0]) => {
    const c = navColors(el, theme);
    const surface = solidOver(c.background, theme.backgroundColor);
    return { ...c, textRatio: contrastRatio(c.text, surface), activeRatio: contrastRatio(c.active, surface) };
  };
  it('nothing set: the theme background, readable text, active in the primary colour', () => {
    const c = contrasts({});
    assert.equal(c.background, theme.backgroundColor);
    assert.equal(c.active, theme.primaryColor);
    assert.ok(c.textRatio >= 4.5 && c.activeRatio >= 4.5);
  });
  it('only a background set: both colours stay readable', () => {
    for (const navBgColor of ['#000000', '#FFFFFF', '#B8860B', '#777777', '#11223380']) {
      const c = contrasts({ navBgColor });
      assert.equal(c.background, withMinAlpha(navBgColor));
      assert.ok(c.textRatio >= 4.5 && c.activeRatio >= 4.5, navBgColor);
    }
  });
  it('only a weak text colour set: the background adapts, the text stays', () => {
    const c = contrasts({ navTextColor: '#FFFFFF' });
    assert.equal(c.text, '#FFFFFF');
    assert.ok(c.textRatio >= 4.5 && c.activeRatio >= 4.5);
  });
  it('a pair set in full is never changed, even when weak', () => {
    const el = { navTextColor: '#EEEEEE', navActiveColor: '#DDDDDD', navBgColor: '#FFFFFF' };
    assert.deepEqual(navColors(el, theme), { text: '#EEEEEE', active: '#DDDDDD', background: '#FFFFFF' });
  });
  it('the toggle derives its colours the same way', () => {
    for (const el of [{}, { musicBgColor: '#777777' }, { musicIconColor: '#FFFFFF' }]) {
      const c = musicToggleColors(el, theme);
      assert.ok(contrastRatio(c.icon, solidOver(c.background, theme.backgroundColor)) >= 4.5);
    }
  });
});

describe('withMinAlpha', () => {
  it('raises a see-through colour to 0.85 and leaves the rest alone', () => {
    assert.equal(withMinAlpha('#FFFFFF33'), '#FFFFFFD9');
    assert.equal(withMinAlpha('#11223300'), '#112233D9');
    assert.equal(withMinAlpha('#112233D9'), '#112233D9');
    assert.equal(withMinAlpha('#112233F0'), '#112233F0');
    assert.equal(withMinAlpha('#112233'), '#112233');
    assert.equal(withMinAlpha('red'), 'red');
  });
});

describe('translucent bars', () => {
  const worst = (fg: string, bg: string) =>
    Math.min(
      ...['#000000', '#FFFFFF', theme.backgroundColor].map((under) => contrastRatio(fg, solidOver(bg, solidOver(under, '#FFFFFF')))),
    );
  it('are drawn with at least 0.85 alpha and stay readable over black, white and the page', () => {
    for (const navBgColor of ['#FFFFFF33', '#11223380', '#00000000', '#7777771A', '#FFF8F044']) {
      const c = navColors({ navBgColor }, theme);
      assert.ok(c.background.length === 7 || parseInt(c.background.slice(7, 9), 16) >= 217, navBgColor);
      assert.ok(worst(c.text, c.background) >= 4.5, `${navBgColor} text ${c.text}`);
      assert.ok(worst(c.active, c.background) >= 4.5, `${navBgColor} active ${c.active}`);
    }
  });
  it('the dock button background is lifted the same way, but not when its shape is none', () => {
    const c = musicToggleColors({ musicBgColor: '#FFFFFF33' }, theme);
    assert.equal(c.background, '#FFFFFFD9');
    assert.ok(worst(c.icon, c.background) >= 4.5);
  });
  it('an author text colour is never changed', () => {
    assert.equal(navColors({ navBgColor: '#FFFFFF33', navTextColor: '#123456' }, theme).text, '#123456');
    assert.equal(musicToggleColors({ musicShape: 'none', musicIconColor: '#EEEEEE' }, theme).icon, '#EEEEEE');
  });
  it('a bare icon without a colour is derived from the page, not from a background that is not drawn', () => {
    const c = musicToggleColors({ musicShape: 'none', musicBgColor: '#000000' }, theme);
    assert.ok(contrastRatio(c.icon, theme.backgroundColor) >= 4.5);
  });
});

describe('activeBlockAt', () => {
  const bands = [
    { id: 'a', top: -3000, bottom: 5000 },
    { id: 'b', top: 5000, bottom: 5300 },
  ];
  const free = { atBottom: false, lastId: 'b' };
  it('the section crossing the line at 40% of the viewport wins, however tall', () => {
    assert.equal(activeBlockAt(bands, 800, free), 'a');
    assert.equal(activeBlockAt([{ id: 'a', top: -3000, bottom: 300 }, { id: 'b', top: 300, bottom: 9000 }], 800, free), 'b');
    assert.equal(activeBlockAt([{ id: 'a', top: -3000, bottom: 319 }, { id: 'b', top: 319, bottom: 9000 }], 800, free), 'b');
    assert.equal(activeBlockAt([{ id: 'a', top: -3000, bottom: 321 }, { id: 'b', top: 321, bottom: 9000 }], 800, free), 'a');
  });
  it('in a gap the last section above the line stays lit; before the first one nothing is', () => {
    assert.equal(activeBlockAt([{ id: 'a', top: -900, bottom: 100 }, { id: 'b', top: 500, bottom: 900 }], 800, free), 'a');
    assert.equal(activeBlockAt([{ id: 'a', top: 400, bottom: 900 }], 800, free), null);
    assert.equal(activeBlockAt([], 800, free), null);
  });
  it('at the end of the page the last menu item wins even when its section is too short to reach the line', () => {
    const short = [{ id: 'a', top: -4000, bottom: 500 }, { id: 'b', top: 500, bottom: 800 }];
    assert.equal(activeBlockAt(short, 800, free), 'a');
    assert.equal(activeBlockAt(short, 800, { atBottom: true, lastId: 'b' }), 'b');
    assert.equal(activeBlockAt(short, 800, { atBottom: true, lastId: null }), 'a');
  });
});

describe('hasShownMusicToggle', () => {
  const none = new Set<string>();
  const has = (cover: unknown[], flow: unknown[], extra: Record<string, unknown> = {}, hidden = none, isPreview = false) =>
    hasShownMusicToggle(
      blocksOf([
        { id: 'cv', kind: 'cover', elements: cover },
        { id: 'a', kind: 'custom', elements: flow, ...extra },
      ]),
      hidden,
      isPreview,
    );
  const trigger = { id: 't', kind: 'text', interaction: { action: 'toggleElements', targetIds: ['m'] } };
  it('false when guests have no button on screen after opening', () => {
    assert.equal(has([], []), false);
    assert.equal(has([toggle('m')], []), false);
    assert.equal(has([], [toggle('m', { hidden: true })]), false);
    assert.equal(has([], [toggle('m')], { hidden: true }), false);
  });
  it('true for inline in a section and docked on the cover or a section', () => {
    assert.equal(has([], [toggle('m')]), true);
    assert.equal(has([toggle('m', { musicDock: 'topLeft' })], []), true);
    assert.equal(has([], [toggle('m', { musicDock: 'bottomRight' })]), true);
  });
  it('start-hidden and not shown yet: the built-in button stays, trigger or not', () => {
    const m = toggle('m', { startHidden: true });
    assert.equal(has([], [m], {}, new Set(['m'])), false, 'hidden and nothing to show it');
    assert.equal(has([], [m, trigger], {}, new Set(['m'])), false, 'trigger in the page');
    assert.equal(has([trigger], [m], {}, new Set(['m'])), false, 'trigger on the cover');
  });
  it('shown now: the built-in button steps aside, and comes back when it is hidden again', () => {
    const m = toggle('m', { startHidden: true });
    assert.equal(has([], [m, trigger], {}, none), true, 'revealed');
    assert.equal(has([], [toggle('m'), trigger], {}, new Set(['m'])), false, 'toggled off by a trigger');
  });
  it('a docked toggle hidden by a cover trigger leaves the built-in button', () => {
    const docked = toggle('m', { musicDock: 'topRight' });
    assert.equal(has([docked, trigger], [], {}, new Set(['m'])), false);
    assert.equal(has([docked, trigger], [], {}, none), true);
  });
  it('a hidden section only counts in the studio preview, which draws it', () => {
    assert.equal(has([], [toggle('m')], { hidden: true }, none, true), true);
  });
});

describe('fixed layer elements', () => {
  it('are left out of the block height', () => {
    const [, plain] = blocksOf([{ id: 'cv', kind: 'cover', elements: [] }, { id: 'a', kind: 'custom', elements: [] }]);
    const [, fixed] = blocksOf([
      { id: 'cv', kind: 'cover', elements: [] },
      { id: 'a', kind: 'custom', elements: [
        toggle('m', { y: 900, musicDock: 'topLeft' }),
        { id: 'n', kind: 'navMenu', y: 900 },
      ] },
    ]);
    assert.ok(fixed.elements.every(isFixedLayerElement));
    assert.equal(autoDesignHeightPx(fixed), autoDesignHeightPx(plain));
  });
});
