import test from 'node:test';
import assert from 'node:assert';
import { shortcutToAction, shortcutToClipboardIntent } from './studio-shortcuts';

const base = { key: '', ctrlKey: false, metaKey: false, shiftKey: false, targetIsInput: false };
const k = (o: Partial<typeof base>) => shortcutToAction({ ...base, ...o });

test('delete and backspace remove element', () => {
  assert.deepStrictEqual(k({ key: 'Delete' }), { type: 'removeElement' });
  assert.deepStrictEqual(k({ key: 'Backspace' }), { type: 'removeElement' });
});

test('ctrl/cmd D duplicates, Z undoes, shift+Z and Y redo', () => {
  assert.deepStrictEqual(k({ key: 'd', ctrlKey: true }), { type: 'duplicateElement' });
  assert.deepStrictEqual(k({ key: 'D', metaKey: true }), { type: 'duplicateElement' });
  assert.deepStrictEqual(k({ key: 'z', ctrlKey: true }), { type: 'undo' });
  assert.deepStrictEqual(k({ key: 'z', metaKey: true }), { type: 'undo' });
  assert.deepStrictEqual(k({ key: 'Z', ctrlKey: true, shiftKey: true }), { type: 'redo' });
  assert.deepStrictEqual(k({ key: 'y', ctrlKey: true }), { type: 'redo' });
});

test('arrows nudge 1px, shift 10px', () => {
  assert.deepStrictEqual(k({ key: 'ArrowLeft' }), { type: 'nudge', dx: -1, dy: 0 });
  assert.deepStrictEqual(k({ key: 'ArrowRight' }), { type: 'nudge', dx: 1, dy: 0 });
  assert.deepStrictEqual(k({ key: 'ArrowUp' }), { type: 'nudge', dx: 0, dy: -1 });
  assert.deepStrictEqual(k({ key: 'ArrowDown', shiftKey: true }), { type: 'nudge', dx: 0, dy: 10 });
});

test('escape clears selection; unknown keys and input targets give null', () => {
  assert.deepStrictEqual(k({ key: 'Escape' }), { type: 'clearSelection' });
  assert.strictEqual(k({ key: 'a' }), null);
  assert.strictEqual(k({ key: 'd' }), null);
  assert.strictEqual(k({ key: 'Delete', targetIsInput: true }), null);
  assert.strictEqual(k({ key: 'z', ctrlKey: true, targetIsInput: true }), null);
  assert.strictEqual(k({ key: 'ArrowUp', targetIsInput: true }), null);
});

test('Fase C1: Ctrl+G groups, Ctrl+Shift+G ungroups, Ctrl+C/V map to clipboard intent', () => {
  assert.deepStrictEqual(k({ key: 'g', ctrlKey: true }), { type: 'groupSelection' });
  assert.deepStrictEqual(k({ key: 'G', metaKey: true, shiftKey: true }), { type: 'ungroupSelection' });
  assert.strictEqual(shortcutToClipboardIntent({ ...base, key: 'c', ctrlKey: true }), 'copy');
  assert.strictEqual(shortcutToClipboardIntent({ ...base, key: 'V', metaKey: true }), 'paste');
  assert.strictEqual(shortcutToClipboardIntent({ ...base, key: 'c', ctrlKey: true, targetIsInput: true }), null);
  assert.strictEqual(shortcutToClipboardIntent({ ...base, key: 'c', ctrlKey: true, shiftKey: true }), null);
});

test('review M1: focus inside the layers panel keeps canvas shortcuts off a different selected element', () => {
  const inLayers = (o: Partial<typeof base>) => shortcutToAction({ ...base, ...o, targetInLayers: true });
  assert.strictEqual(inLayers({ key: 'Delete' }), null);
  assert.strictEqual(inLayers({ key: 'Backspace' }), null);
  assert.strictEqual(inLayers({ key: 'ArrowUp' }), null);
  assert.strictEqual(inLayers({ key: 'ArrowLeft', shiftKey: true }), null);
  assert.strictEqual(inLayers({ key: 'd', ctrlKey: true }), null);
  assert.strictEqual(inLayers({ key: 'g', ctrlKey: true }), null);
  // Undo/redo and Escape are not tied to a target and keep working.
  assert.deepStrictEqual(inLayers({ key: 'z', ctrlKey: true }), { type: 'undo' });
  assert.deepStrictEqual(inLayers({ key: 'y', ctrlKey: true }), { type: 'redo' });
  assert.deepStrictEqual(inLayers({ key: 'Escape' }), { type: 'clearSelection' });
  assert.strictEqual(shortcutToClipboardIntent({ ...base, key: 'c', ctrlKey: true, targetInLayers: true }), null);
  assert.strictEqual(shortcutToClipboardIntent({ ...base, key: 'v', ctrlKey: true, targetInLayers: true }), null);
});
