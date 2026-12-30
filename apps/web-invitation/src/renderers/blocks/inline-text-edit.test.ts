import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_INLINE_TEXT_LENGTH,
  canStartInlineTextEdit,
  isDoubleTap,
  isInlineEditableElement,
  normalizeInlineTextCommit,
} from './inline-text-edit';

test('isInlineEditableElement allows manual text and buttons only', () => {
  assert.strictEqual(isInlineEditableElement({ kind: 'text', bindingKey: 'none' }), true);
  assert.strictEqual(isInlineEditableElement({ kind: 'button', bindingKey: 'none' }), true);
  assert.strictEqual(isInlineEditableElement({ kind: 'text', bindingKey: 'coupleTitle' }), false);
  assert.strictEqual(isInlineEditableElement({ kind: 'photoFrame', bindingKey: 'none' }), false);
  assert.strictEqual(isInlineEditableElement({ kind: 'widget', bindingKey: 'none' }), false);
});

test('canStartInlineTextEdit blocks locked, layoutLocked, non-preview, and multi-select', () => {
  const el = { kind: 'text' as const, bindingKey: 'none' as const };
  assert.strictEqual(
    canStartInlineTextEdit({ isPreview: true, locked: false, layoutLocked: false, selectedCount: 1, element: el }),
    true,
  );
  assert.strictEqual(
    canStartInlineTextEdit({ isPreview: false, locked: false, layoutLocked: false, selectedCount: 1, element: el }),
    false,
  );
  assert.strictEqual(
    canStartInlineTextEdit({ isPreview: true, locked: true, layoutLocked: false, selectedCount: 1, element: el }),
    false,
  );
  assert.strictEqual(
    canStartInlineTextEdit({ isPreview: true, locked: false, layoutLocked: true, selectedCount: 1, element: el }),
    false,
  );
  assert.strictEqual(
    canStartInlineTextEdit({ isPreview: true, locked: false, layoutLocked: false, selectedCount: 2, element: el }),
    false,
  );
});

test('normalizeInlineTextCommit handles button single-line, text newlines, max length, and no-ops', () => {
  assert.strictEqual(normalizeInlineTextCommit('Halo', 'Halo', 'text'), null);
  assert.strictEqual(normalizeInlineTextCommit('Baris 1\nBaris 2', 'Lama', 'text'), 'Baris 1\nBaris 2');
  assert.strictEqual(normalizeInlineTextCommit('A'.repeat(600), 'Lama', 'text')?.length, MAX_INLINE_TEXT_LENGTH);
  assert.strictEqual(normalizeInlineTextCommit('  Buka\nUndangan  ', 'Buka', 'button'), 'Buka Undangan');
  assert.strictEqual(normalizeInlineTextCommit('   \n  ', 'Buka', 'button'), null);
  assert.strictEqual(normalizeInlineTextCommit('Buka', 'Buka', 'button'), null);
});

test('isDoubleTap matches two quick taps inside threshold only', () => {
  assert.strictEqual(isDoubleTap(0, 1000), false);
  assert.strictEqual(isDoubleTap(1000, 1250), true);
  assert.strictEqual(isDoubleTap(1000, 1320), true);
  assert.strictEqual(isDoubleTap(1000, 1400), false);
  assert.strictEqual(isDoubleTap(1500, 1200), false);
});
