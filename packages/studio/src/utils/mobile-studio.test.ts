import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  blockStepTarget,
  clampSheetHeightPct,
  cycleSheetHeightPct,
  MOBILE_SHEET_HEIGHTS,
  MOBILE_SHEET_MAX_PCT,
  MOBILE_SHEET_SNAP_PCT,
  nextSheetSnap,
  resolveDraggedSheetHeight,
  resolveMobileBackAction,
  sheetSnapFromHeightPct,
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

  it('clamps free-height percentages respecting both pct and px minimums', () => {
    assert.equal(clampSheetHeightPct(50, 844), 50);
    assert.equal(clampSheetHeightPct(95, 844), MOBILE_SHEET_MAX_PCT);
    assert.equal(clampSheetHeightPct(5, 844), 14);
    // On a short 500px screen, 112px is 22.4% (> 14%).
    assert.equal(clampSheetHeightPct(10, 500), 22.4);
  });

  it('resolves live dragged sheet height to exact intermediate positions or closes at bottom', () => {
    // Viewport 800px, start at 400px (50%). Drag up 136px -> 536px (67%).
    assert.deepEqual(resolveDraggedSheetHeight(400, -136, 800), {
      heightPct: 67,
      shouldClose: false,
    });
    // Drag down 224px -> 176px (22%).
    assert.deepEqual(resolveDraggedSheetHeight(400, 224, 800), {
      heightPct: 22,
      shouldClose: false,
    });
    // Drag down 72px -> 328px (41%).
    assert.deepEqual(resolveDraggedSheetHeight(400, 72, 800), {
      heightPct: 41,
      shouldClose: false,
    });
    // Drag way up -> clamped at 88%.
    assert.deepEqual(resolveDraggedSheetHeight(400, -400, 800), {
      heightPct: MOBILE_SHEET_MAX_PCT,
      shouldClose: false,
    });
    // Drag past bottom close threshold (< 88px / < 10%).
    assert.deepEqual(resolveDraggedSheetHeight(400, 340, 800), {
      heightPct: MOBILE_SHEET_SNAP_PCT.peek,
      shouldClose: true,
    });
    // Fast downward flick near the bottom closes the sheet.
    assert.deepEqual(resolveDraggedSheetHeight(300, 140, 800, 1.5), {
      heightPct: MOBILE_SHEET_SNAP_PCT.peek,
      shouldClose: true,
    });
  });

  it('cycles height presets full -> peek -> half -> full and maps percentages to snap labels', () => {
    assert.equal(cycleSheetHeightPct(52), 86);
    assert.equal(cycleSheetHeightPct(86), 24);
    assert.equal(cycleSheetHeightPct(24), 52);

    assert.equal(sheetSnapFromHeightPct(18), 'peek');
    assert.equal(sheetSnapFromHeightPct(50), 'half');
    assert.equal(sheetSnapFromHeightPct(78), 'full');
  });

  it('keeps CSS rules for smooth live sheet dragging without transition lag', () => {
    const css = readFileSync(
      path.join(__dirname, '..', 'components', 'studio', 'studio.css'),
      'utf8',
    );
    assert.match(css, /\.sx-msheet--dragging\s*\{[^}]*transition:\s*none/);
    assert.match(css, /\.sx-msheet__head\s*\{[^}]*touch-action:\s*none/);
    assert.match(css, /\.sx-msheet\s*\{[^}]*max-height:\s*calc\(100dvh\s*-\s*56px\s*-\s*env\(safe-area-inset-bottom,\s*0px\)\s*-\s*52px\)/);
  });
});
