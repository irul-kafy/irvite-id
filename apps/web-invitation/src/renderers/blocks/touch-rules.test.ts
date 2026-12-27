import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  elementTouchAction,
  isSmallElementForHandles,
  isTapMovement,
  shouldDragOnPointerDown,
} from './touch-rules';

describe('canvas touch rules (Tahap 4c)', () => {
  it('enforces "pilih dulu baru geser" for touch move while keeping mouse/pen and handles immediate', () => {
    assert.equal(shouldDragOnPointerDown({ pointerType: 'touch', mode: 'move', isSelected: false, canEdit: true }), false);
    assert.equal(shouldDragOnPointerDown({ pointerType: 'touch', mode: 'move', isSelected: true, canEdit: true }), true);
    assert.equal(shouldDragOnPointerDown({ pointerType: 'touch', mode: 'se', isSelected: true, canEdit: true }), true);
    assert.equal(shouldDragOnPointerDown({ pointerType: 'touch', mode: 'rotate', isSelected: true, canEdit: true }), true);
    assert.equal(shouldDragOnPointerDown({ pointerType: 'mouse', mode: 'move', isSelected: false, canEdit: true }), true);
    assert.equal(shouldDragOnPointerDown({ pointerType: 'pen', mode: 'move', isSelected: false, canEdit: true }), true);
    assert.equal(shouldDragOnPointerDown({ pointerType: 'mouse', mode: 'move', isSelected: true, canEdit: false }), false);
  });

  it('sets touch-action none only when editable and selected, otherwise pan-y', () => {
    assert.equal(elementTouchAction({ canEdit: true, isSelected: true }), 'none');
    assert.equal(elementTouchAction({ canEdit: true, isSelected: false }), 'pan-y');
    assert.equal(elementTouchAction({ canEdit: false, isSelected: true }), 'pan-y');
    assert.equal(elementTouchAction({ canEdit: false, isSelected: false }), 'pan-y');
  });

  it('detects small elements whose handles should be pushed outward', () => {
    assert.equal(isSmallElementForHandles(40, 100), true);
    assert.equal(isSmallElementForHandles(120, 36), true);
    assert.equal(isSmallElementForHandles(71.9, 71.9), true);
    assert.equal(isSmallElementForHandles(72, 72), false);
    assert.equal(isSmallElementForHandles(200, 120), false);
  });

  it('uses a wider tap tolerance for touch than mouse', () => {
    assert.equal(isTapMovement(5, 5, 'touch'), true);
    assert.equal(isTapMovement(8, 0, 'touch'), false);
    assert.equal(isTapMovement(1, 1, 'mouse'), true);
    assert.equal(isTapMovement(2, 0, 'mouse'), false);
  });
});
