import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  blockStepTarget,
  MOBILE_SHEET_HEIGHTS,
  nextSheetSnap,
  resolveMobileBackAction,
  shouldFlushOnVisibilityChange,
  snapFromDragDelta,
} from './mobile-studio';
import type { StudioBlock } from './studio-blocks';

function blk(id: string, kind: StudioBlock['kind'] = 'custom'): StudioBlock {
  return { id, kind, label: id, height: { mode: 'auto' }, elements: [] };
}

describe('mobile-studio pure helpers (Tahap 4c)', () => {
  it('defines three sheet snap heights', () => {
    assert.equal(MOBILE_SHEET_HEIGHTS.peek, '34dvh');
    assert.equal(MOBILE_SHEET_HEIGHTS.half, '56dvh');
    assert.equal(MOBILE_SHEET_HEIGHTS.full, '86dvh');
  });

  it('steps sheet snaps up/down and closes below peek', () => {
    assert.equal(nextSheetSnap('peek', 'up'), 'half');
    assert.equal(nextSheetSnap('half', 'up'), 'full');
    assert.equal(nextSheetSnap('full', 'up'), 'full');
    assert.equal(nextSheetSnap('full', 'down'), 'half');
    assert.equal(nextSheetSnap('half', 'down'), 'peek');
    assert.equal(nextSheetSnap('peek', 'down'), null);
  });

  it('maps drag deltas to sheet snaps', () => {
    assert.equal(snapFromDragDelta('half', -100, 844), 'full');
    assert.equal(snapFromDragDelta('peek', -100, 844), 'half');
    assert.equal(snapFromDragDelta('half', 100, 844), 'peek');
    assert.equal(snapFromDragDelta('peek', 100, 844), null);
    assert.equal(snapFromDragDelta('half', 260, 844), null);
    assert.equal(snapFromDragDelta('half', 20, 844), 'half');
  });

  it('resolves hardware back priority: preview -> sheet -> multi-select -> leave', () => {
    assert.equal(
      resolveMobileBackAction({ previewFullscreen: true, sheet: 'rail', multiSelectMode: true }),
      'closePreview',
    );
    assert.equal(
      resolveMobileBackAction({ previewFullscreen: false, sheet: 'inspector', multiSelectMode: true }),
      'closeSheet',
    );
    assert.equal(
      resolveMobileBackAction({ previewFullscreen: false, sheet: null, multiSelectMode: true }),
      'exitMultiSelect',
    );
    assert.equal(
      resolveMobileBackAction({ previewFullscreen: false, sheet: null, multiSelectMode: false }),
      'leaveStudio',
    );
  });

  it('flushes autosave only when tab hides with dirty non-conflicted unsaved state', () => {
    assert.equal(
      shouldFlushOnVisibilityChange({ visibilityState: 'hidden', dirty: true, saving: false, conflict: false }),
      true,
    );
    assert.equal(
      shouldFlushOnVisibilityChange({ visibilityState: 'visible', dirty: true, saving: false, conflict: false }),
      false,
    );
    assert.equal(
      shouldFlushOnVisibilityChange({ visibilityState: 'hidden', dirty: false, saving: false, conflict: false }),
      false,
    );
    assert.equal(
      shouldFlushOnVisibilityChange({ visibilityState: 'hidden', dirty: true, saving: true, conflict: false }),
      false,
    );
    assert.equal(
      shouldFlushOnVisibilityChange({ visibilityState: 'hidden', dirty: true, saving: false, conflict: true }),
      false,
    );
  });

  it('computes blockStepTarget within flow and popup groups while protecting cover', () => {
    const blocks = [blk('cover', 'cover'), blk('a'), blk('p1', 'popup'), blk('b'), blk('p2', 'popup')];
    assert.equal(blockStepTarget(blocks, 'cover', 1), null);
    assert.equal(blockStepTarget(blocks, 'cover', -1), null);
    // Flow group order is [cover, a, b] -> indices in blocks: 0, 1, 3
    assert.equal(blockStepTarget(blocks, 'a', -1), null);
    assert.equal(blockStepTarget(blocks, 'a', 1), 3);
    assert.equal(blockStepTarget(blocks, 'b', -1), 1);
    assert.equal(blockStepTarget(blocks, 'b', 1), null);
    // Popup group order is [p1, p2] -> indices in blocks: 2, 4
    assert.equal(blockStepTarget(blocks, 'p1', -1), null);
    assert.equal(blockStepTarget(blocks, 'p1', 1), 4);
    assert.equal(blockStepTarget(blocks, 'p2', -1), 2);
    assert.equal(blockStepTarget(blocks, 'p2', 1), null);
  });
});
