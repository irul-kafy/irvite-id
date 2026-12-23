import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  hasReachableMusicToggle,
  isFixedLayerElement,
  mostVisibleBlock,
  musicToggleColors,
  navColors,
  resolveNavItems,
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
      assert.equal(c.background, navBgColor);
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

describe('mostVisibleBlock', () => {
  it('largest wins, a tie goes to the earlier, nothing visible is null', () => {
    assert.equal(mostVisibleBlock(new Map([['a', 10], ['b', 40]]), ['a', 'b']), 'b');
    assert.equal(mostVisibleBlock(new Map([['b', 40], ['a', 40]]), ['a', 'b']), 'a');
    assert.equal(mostVisibleBlock(new Map([['a', 0]]), ['a']), null);
    assert.equal(mostVisibleBlock(new Map(), []), null);
  });
});

describe('hasReachableMusicToggle', () => {
  const has = (cover: unknown[], flow: unknown[], extra: Record<string, unknown> = {}) =>
    hasReachableMusicToggle(blocksOf([
      { id: 'cv', kind: 'cover', elements: cover },
      { id: 'a', kind: 'custom', elements: flow, ...extra },
    ]));
  it('false when guests lose it after opening', () => {
    assert.equal(has([], []), false);
    assert.equal(has([toggle('m')], []), false);
    assert.equal(has([], [toggle('m', { hidden: true })]), false);
    assert.equal(has([], [toggle('m')], { hidden: true }), false);
    assert.equal(has([], [toggle('m', { startHidden: true })]), false);
  });
  it('true for inline in a section, docked on the cover, and start-hidden with a trigger', () => {
    assert.equal(has([], [toggle('m')]), true);
    assert.equal(has([toggle('m', { musicDock: 'topLeft' })], []), true);
    const trigger = { id: 't', kind: 'text', interaction: { action: 'toggleElements', targetIds: ['m'] } };
    assert.equal(has([], [toggle('m', { startHidden: true }), trigger]), true);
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
