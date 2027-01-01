import test from 'node:test';
import assert from 'node:assert';
import {
  sanitizeElementRect,
  sanitizeElementsTransform,
  sanitizeHitResult,
  sanitizeLayerSelected,
  sanitizeMultiSelect,
  sanitizePreviewKeydown,
  sanitizeTransformPatch,
  buildBridgeMessage,
  samePreviewRect,
  mergeMeasuredHeights,
} from './use-preview-bridge';
import { createEditorSnapshot, createPresetConfig, getPresetIds } from '../../utils/template-studio-model';

test('transform patch keeps finite numbers and known anchors only', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ x: 10, y: 20.5, width: 120, rotation: -15, anchorY: 'bottom' }), {
    x: 10,
    y: 20.5,
    width: 120,
    rotation: -15,
    anchorY: 'bottom',
  });
  assert.deepStrictEqual(sanitizeTransformPatch({ x: Number.NaN, y: '5', width: Infinity, anchorY: 'middle', z: 3 }), null);
  assert.deepStrictEqual(sanitizeTransformPatch({ y: 4, anchorY: 'javascript:' }), { y: 4 });
});

test('transform patch clamps focal point to 0..100', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ focalX: 140, focalY: 'a' }), { focalX: 100 });
  assert.deepStrictEqual(sanitizeTransformPatch({ focalX: -3, focalY: 42 }), { focalX: 0, focalY: 42 });
  assert.strictEqual(sanitizeTransformPatch({ focalX: Number.NaN }), null);
});

test('transform patch keeps inline text edits capped at 500 chars', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ text: 'Halo dunia' }), { text: 'Halo dunia' });
  const longText = 'A'.repeat(600);
  assert.deepStrictEqual(sanitizeTransformPatch({ text: longText }), { text: 'A'.repeat(500) });
  assert.strictEqual(sanitizeTransformPatch({ text: 123 }), null);
});

test('transform patch rejects non-objects', () => {
  for (const raw of [null, undefined, 3, 'x', []]) assert.strictEqual(sanitizeTransformPatch(raw), null);
});


test('hit result keeps a block id (or null) and a finite yPx', () => {
  assert.deepStrictEqual(sanitizeHitResult({ blockId: 'blk_a', yPx: 120.5 }), { blockId: 'blk_a', yPx: 120.5 });
  assert.deepStrictEqual(sanitizeHitResult({ blockId: null, yPx: 0 }), { blockId: null, yPx: 0 });
  assert.strictEqual(sanitizeHitResult({ blockId: 'blk_a', yPx: Number.NaN }), null);
  assert.strictEqual(sanitizeHitResult({ blockId: 'blk_a', yPx: Infinity }), null);
  assert.strictEqual(sanitizeHitResult({ blockId: 5, yPx: 1 }), null);
  assert.strictEqual(sanitizeHitResult({ blockId: 'x'.repeat(200), yPx: 1 }), null);
  assert.strictEqual(sanitizeHitResult(null), null);
});

test('element rect keeps finite numbers only; null rect means hidden', () => {
  assert.deepStrictEqual(sanitizeElementRect({ elementId: 'el_a', rect: { x: 1, y: 2, width: 3, height: 4 } }), {
    elementId: 'el_a',
    rect: { x: 1, y: 2, width: 3, height: 4 },
  });
  assert.deepStrictEqual(sanitizeElementRect({ elementId: 'el_a', rect: null }), { elementId: 'el_a', rect: null });
  assert.strictEqual(sanitizeElementRect({ elementId: 'el_a', rect: { x: 1, y: 2, width: Number.NaN, height: 4 } }), null);
  assert.strictEqual(sanitizeElementRect({ elementId: 'el_a', rect: { x: 1, y: 2, width: -3, height: 4 } }), null);
  assert.strictEqual(sanitizeElementRect({ elementId: '', rect: null }), null);
  assert.strictEqual(sanitizeElementRect({ elementId: 'el_a', rect: 'x' }), null);
});

test('bridge clamps fontSizePx to 8-160 (Fase E1)', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ fontSizePx: 7 }), { fontSizePx: 8 });
  assert.deepStrictEqual(sanitizeTransformPatch({ fontSizePx: 200 }), { fontSizePx: 160 });
  assert.deepStrictEqual(sanitizeTransformPatch({ fontSizePx: 120 }), { fontSizePx: 120 });
});

test('transform patch keeps heightPx (0..2400) and fontSizePx (8..160) clamped', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ heightPx: 120, fontSizePx: 200, width: 'x' }), { heightPx: 120, fontSizePx: 160 });
  assert.deepStrictEqual(sanitizeTransformPatch({ heightPx: 99999, fontSizePx: 2 }), { heightPx: 2400, fontSizePx: 8 });
  assert.deepStrictEqual(sanitizeTransformPatch({ heightPx: -5 }), { heightPx: 8 });
  assert.strictEqual(sanitizeTransformPatch({ heightPx: Number.NaN, fontSizePx: Infinity }), null);
});

test('transform patch clamps x/y into the API range -200..2600', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ x: -9999, y: 99999 }), { x: -200, y: 2600 });
  assert.deepStrictEqual(sanitizeTransformPatch({ x: 366, y: -200 }), { x: 366, y: -200 });
});

test('Fase C1: sanitizeMultiSelect validates blockId and dedupes elementIds', () => {
  assert.deepStrictEqual(
    sanitizeMultiSelect({ blockId: 'blk_1', elementIds: ['el_a', 'el_b', 'el_a', 123, ''] }),
    { blockId: 'blk_1', elementIds: ['el_a', 'el_b'] },
  );
  assert.strictEqual(sanitizeMultiSelect({ blockId: '', elementIds: ['el_a'] }), null);
  assert.strictEqual(sanitizeMultiSelect({ blockId: 'blk_1', elementIds: 'bad' }), null);
});

test('Fase C1: sanitizeElementsTransform sanitizes batch transforms', () => {
  assert.deepStrictEqual(
    sanitizeElementsTransform({
      blockId: 'blk_1',
      transforms: [
        { elementId: 'el_a', patch: { x: 50, y: 60 } },
        { elementId: 'el_b', patch: { x: 99999, y: -500 } },
        { elementId: 'el_bad', patch: { x: Number.NaN } },
      ],
    }),
    {
      blockId: 'blk_1',
      transforms: [
        { elementId: 'el_a', patch: { x: 50, y: 60 } },
        { elementId: 'el_b', patch: { x: 2600, y: -200 } },
      ],
    },
  );
  assert.strictEqual(sanitizeElementsTransform({ blockId: 'blk_1', transforms: [] }), null);
});

test('Fase C1: sanitizeLayerSelected extracts shiftKey and memberOnly flags', () => {
  assert.deepStrictEqual(
    sanitizeLayerSelected({ layerId: 'el_a', shiftKey: true, memberOnly: false }),
    { layerId: 'el_a', shiftKey: true, memberOnly: false },
  );
  assert.deepStrictEqual(
    sanitizeLayerSelected({ layerId: 'el_a', memberOnly: true }),
    { layerId: 'el_a', shiftKey: false, memberOnly: true },
  );
  assert.deepStrictEqual(
    sanitizeLayerSelected({ payload: { layerId: 'el_legacy' } }),
    { layerId: 'el_legacy', shiftKey: false, memberOnly: false },
  );
  assert.deepStrictEqual(
    sanitizeLayerSelected({ layerId: null }),
    { layerId: null, shiftKey: false, memberOnly: false },
  );
});

test('element rect keeps measured heights for align/distribute and drops bad ones (I6)', () => {
  const res = sanitizeElementRect({
    elementId: 'el_a',
    rect: null,
    heights: { el_a: 42.5, nan: Number.NaN, neg: -2, huge: 5000, ['x'.repeat(121)]: 3, str: '5' },
  });
  assert.deepStrictEqual(res, { elementId: 'el_a', rect: null, heights: { el_a: 42.5 } });
  assert.deepStrictEqual(sanitizeElementRect({ elementId: 'el_a', rect: null, heights: [1, 2] }), { elementId: 'el_a', rect: null });
});

test('preview keydown accepts only the studio shortcut set with boolean modifiers (I3)', () => {
  assert.deepStrictEqual(
    sanitizePreviewKeydown({ key: 'g', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }),
    { key: 'g', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, targetIsInput: false },
  );
  assert.strictEqual(sanitizePreviewKeydown({ key: 'Delete' })?.key, 'Delete');
  assert.strictEqual(sanitizePreviewKeydown({ key: 'ArrowLeft', shiftKey: 1 })?.shiftKey, false);
  assert.strictEqual(sanitizePreviewKeydown({ key: 'c' }), null);
  assert.strictEqual(sanitizePreviewKeydown({ key: 'q', ctrlKey: true }), null);
  assert.strictEqual(sanitizePreviewKeydown({ key: 'Enter' }), null);
  assert.strictEqual(sanitizePreviewKeydown({ key: 42 }), null);
  assert.strictEqual(sanitizePreviewKeydown(null), null);
});

test('Fase D1: bridge message carries interactionsLive (true only while Coba is on)', () => {
  const snapshot = createEditorSnapshot('Uji', createPresetConfig(getPresetIds()[0]));
  const base = {
    snapshot,
    previewFocus: 'page' as const,
    replayNonce: 0,
    selectedBlockId: null,
    selectedElementId: null,
    selectedElementIds: [],
    layoutLocked: false,
    scrollToBlockId: null,
    scrollToSectionId: null,
    assets: [],
  };
  const on = buildBridgeMessage({ ...base, interactionsLive: true });
  assert.strictEqual(on.type, 'TEMPLATE_PREVIEW_UPDATE');
  assert.strictEqual(on.payload.interactionsLive, true);
  // Off is sent explicitly so the preview leaves Coba mode (it keeps the last value otherwise).
  assert.strictEqual(buildBridgeMessage({ ...base, interactionsLive: false }).payload.interactionsLive, false);
  assert.strictEqual(on.payload.layoutLocked, false);
  // Panggung 3D: null is sent too, so the canvas leaves the old position.
  assert.strictEqual(on.payload.scenePoint, null);
  const scenePoint = { blockId: 'b', at: 46 };
  assert.deepStrictEqual(buildBridgeMessage({ ...base, interactionsLive: false, scenePoint }).payload.scenePoint, scenePoint);
  assert.strictEqual(on.payload.previewFocus, 'page');
});

test('sanitizeTransformPatch clamps fontSizePx by revision', () => {
  assert.deepStrictEqual(sanitizeTransformPatch({ fontSizePx: 120 }, 1), { fontSizePx: 72 });
  assert.deepStrictEqual(sanitizeTransformPatch({ fontSizePx: 3 }, 1), { fontSizePx: 10 });
  assert.deepStrictEqual(sanitizeTransformPatch({ fontSizePx: 120 }, 2), { fontSizePx: 120 });
  assert.deepStrictEqual(
    sanitizeElementsTransform({ blockId: 'b1', transforms: [{ elementId: 'e1', patch: { fontSizePx: 150 } }] }, 1),
    { blockId: 'b1', transforms: [{ elementId: 'e1', patch: { fontSizePx: 72 } }] },
  );
});

test('the bridge message carries the event only when an event is edited', () => {
  const base = {
    snapshot: createEditorSnapshot('Uji', createPresetConfig(getPresetIds()[0])),
    previewFocus: 'page' as const,
    replayNonce: 0,
    selectedBlockId: null,
    selectedElementId: null,
    selectedElementIds: [],
    layoutLocked: false,
    interactionsLive: false,
    scrollToBlockId: null,
    scrollToSectionId: null,
    assets: [],
  };
  assert.strictEqual('event' in buildBridgeMessage(base).payload, false);
  const event = { title: 'A', description: null, eventDate: '2027-01-01', locationDetails: null, content: {}, media: [] };
  assert.strictEqual(buildBridgeMessage({ ...base, event }).payload.event, event);
});

test('buildBridgeMessage omits unchanged assets/event and stamps configRev in delta mode', () => {
  const base = {
    snapshot: createEditorSnapshot('Uji', createPresetConfig(getPresetIds()[0])),
    previewFocus: 'page' as const,
    replayNonce: 0,
    selectedBlockId: null,
    selectedElementId: null,
    selectedElementIds: [],
    layoutLocked: false,
    interactionsLive: false,
    scrollToBlockId: null,
    scrollToSectionId: null,
    assets: [{ slot: 'image' as const, order: 0, blob: new Blob(['x'], { type: 'image/webp' }) }],
    event: { title: 'A', description: null, eventDate: '2027-01-01', locationDetails: null, content: {}, media: [] },
  };
  const delta = buildBridgeMessage({ ...base, omitAssets: true, omitEvent: true, configRev: 7 });
  assert.strictEqual('assets' in delta.payload, false);
  assert.strictEqual(delta.payload.assetsUnchanged, true);
  assert.strictEqual('event' in delta.payload, false);
  assert.strictEqual(delta.payload.eventUnchanged, true);
  assert.strictEqual(delta.payload.configRev, 7);

  const full = buildBridgeMessage({ ...base, configRev: 8 });
  assert.strictEqual(full.payload.assets?.length, 1);
  assert.strictEqual('assetsUnchanged' in full.payload, false);
  assert.strictEqual(full.payload.event?.title, 'A');
  assert.strictEqual('eventUnchanged' in full.payload, false);
  assert.strictEqual(full.payload.configRev, 8);
});

test('samePreviewRect and mergeMeasuredHeights keep references when unchanged', () => {
  assert.strictEqual(samePreviewRect(null, null), true);
  assert.strictEqual(samePreviewRect(null, { x: 0, y: 0, width: 10, height: 10 }), false);
  assert.strictEqual(
    samePreviewRect({ x: 10, y: 20, width: 100, height: 50 }, { x: 10.2, y: 19.8, width: 100.1, height: 49.9 }),
    true,
  );
  assert.strictEqual(
    samePreviewRect({ x: 10, y: 20, width: 100, height: 50 }, { x: 12, y: 20, width: 100, height: 50 }),
    false,
  );

  const prev = new Map<string, number>([['el_1', 42]]);
  assert.strictEqual(mergeMeasuredHeights(prev, { el_1: 42.2 }), prev);
  const next = mergeMeasuredHeights(prev, { el_1: 42, el_2: 88 });
  assert.notStrictEqual(next, prev);
  assert.strictEqual(next.get('el_2'), 88);
});
