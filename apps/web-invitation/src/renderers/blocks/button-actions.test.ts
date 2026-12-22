import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NormalizedBlock } from '../../utils/config-normalizer';
import { findScrollTargetBlockId } from './button-actions';

const blk = (id: string, kind: string, opts: { hidden?: boolean; widgets?: string[] } = {}) =>
  ({
    id,
    kind,
    label: id,
    hidden: opts.hidden ?? false,
    height: { mode: 'auto' },
    elements: (opts.widgets ?? []).map((w, i) => ({ id: `${id}_e${i}`, kind: 'widget', widgetKey: w })),
  }) as unknown as NormalizedBlock;

describe('findScrollTargetBlockId', () => {
  it('prefers a block of the matching kind over a widget match', () => {
    const blocks = [blk('a', 'cover', { widgets: ['rsvp'] }), blk('b', 'rsvp'), blk('c', 'location')];
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-rsvp'), 'b');
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-map'), 'c');
  });
  it('falls back to a block containing the widget (rsvpQr counts as rsvp)', () => {
    const blocks = [blk('a', 'cover'), blk('b', 'custom', { widgets: ['rsvpQr'] }), blk('c', 'custom', { widgets: ['map'] })];
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-rsvp'), 'b');
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-map'), 'c');
  });
  it('skips hidden blocks', () => {
    const blocks = [blk('a', 'rsvp', { hidden: true }), blk('b', 'custom', { widgets: ['rsvp'] })];
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-rsvp'), 'b');
  });
  it('returns null when nothing matches', () => {
    assert.strictEqual(findScrollTargetBlockId([blk('a', 'cover')], 'scroll-map'), null);
    assert.strictEqual(findScrollTargetBlockId([], 'scroll-rsvp'), null);
  });
  it('returns null when only a countdown block exists (no Detail Acara, no rsvp or map)', () => {
    const blocks = [blk('a', 'cover'), blk('b', 'custom', { widgets: ['countdown'] })];
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-rsvp'), null);
    assert.strictEqual(findScrollTargetBlockId(blocks, 'scroll-map'), null);
  });
});
