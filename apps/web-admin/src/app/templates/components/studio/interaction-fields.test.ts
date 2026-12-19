import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement, TemplateConfigV1 } from '../../utils/template-studio-model';
import { createBlock, type StudioBlock } from '../../utils/studio-blocks';
import {
  actionOptionsFor,
  findLegacyScrollTargetBlockId,
  interactionAllowed,
  interactionEditPatch,
  interactionPatch,
  legacyButtonToInteraction,
} from './interaction-model';
import { InteractionFields } from './interaction-fields';

const el = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'el_1',
  kind: 'button',
  label: 'Tombol',
  scope: 'page',
  x: 0,
  y: 0,
  width: 120,
  zIndex: 1,
  opacity: 1,
  ...extra,
});

const widget = (widgetKey: CanvasElement['widgetKey']): CanvasElement =>
  el({ id: `w_${widgetKey}`, kind: 'widget', widgetKey });

const block = (id: string, kind: StudioBlock['kind'], extra: Partial<StudioBlock> = {}): StudioBlock => ({
  ...createBlock(kind),
  id,
  ...extra,
});

const cfg = (blocks: StudioBlock[], renderRevision: 1 | 2 = 2): TemplateConfigV1 =>
  ({ version: 1, layoutMode: 'blocks', renderRevision, blocks }) as unknown as TemplateConfigV1;

// ── interactionPatch ──

test('interactionPatch: switching openLink to copyText drops url and keeps press styles', () => {
  const next = interactionPatch(
    { action: 'openLink', url: 'https://contoh.id', press: 'shrink', pressEffect: 'pulse' },
    { action: 'copyText' },
  );
  assert.deepStrictEqual(next, { action: 'copyText', press: 'shrink', pressEffect: 'pulse' });
});

test("interactionPatch: action 'none' removes the interaction", () => {
  assert.strictEqual(interactionPatch({ action: 'maps', query: 'Bandung', press: 'shadow' }, { action: 'none' }), undefined);
  assert.strictEqual(interactionPatch(undefined, { action: 'none' }), undefined);
});

test('interactionPatch: press-only changes keep the action and its params', () => {
  assert.deepStrictEqual(interactionPatch({ action: 'whatsapp', phone: '0812', message: 'Halo' }, { press: 'brighten' }), {
    action: 'whatsapp',
    phone: '0812',
    message: 'Halo',
    press: 'brighten',
  });
  assert.deepStrictEqual(interactionPatch({ action: 'openInvitation', press: 'shrink' }, { pressEffect: 'spin' }), {
    action: 'openInvitation',
    press: 'shrink',
    pressEffect: 'spin',
  });
});

test("interactionPatch: 'none' press styles and empty params are not stored", () => {
  assert.deepStrictEqual(interactionPatch({ action: 'openLink', url: 'https://a.id', press: 'shrink' }, { url: '', press: 'none' }), {
    action: 'openLink',
  });
});

test('interactionPatch: no action and no current interaction gives undefined', () => {
  assert.strictEqual(interactionPatch(undefined, { press: 'shrink' }), undefined);
});

test('interactionPatch: a new action keeps only its own params', () => {
  assert.deepStrictEqual(interactionPatch(undefined, { action: 'jumpToBlock', blockId: 'blk_a', url: 'https://x.id' }), {
    action: 'jumpToBlock',
    blockId: 'blk_a',
  });
});

// ── legacyButtonToInteraction ──

test('legacyButtonToInteraction: open-cover becomes openInvitation', () => {
  assert.deepStrictEqual(legacyButtonToInteraction(cfg([]), el({ buttonAction: 'open-cover' })), { action: 'openInvitation' });
});

test('legacyButtonToInteraction: scroll-rsvp jumps to the first visible rsvp block, else the block holding the widget', () => {
  const byKind = cfg([block('a', 'custom'), block('r_hidden', 'rsvp', { hidden: true }), block('r', 'rsvp')]);
  assert.deepStrictEqual(legacyButtonToInteraction(byKind, el({ buttonAction: 'scroll-rsvp' })), { action: 'jumpToBlock', blockId: 'r' });
  const byWidget = cfg([block('a', 'custom'), block('b', 'custom', { elements: [widget('rsvpQr')] })]);
  assert.deepStrictEqual(legacyButtonToInteraction(byWidget, el({ buttonAction: 'scroll-rsvp' })), { action: 'jumpToBlock', blockId: 'b' });
});

test('legacyButtonToInteraction: scroll-map jumps to the location block or the block holding the map', () => {
  const byKind = cfg([block('l', 'location')]);
  assert.deepStrictEqual(legacyButtonToInteraction(byKind, el({ buttonAction: 'scroll-map' })), { action: 'jumpToBlock', blockId: 'l' });
  const byWidget = cfg([block('a', 'custom', { elements: [widget('map')] })]);
  assert.deepStrictEqual(legacyButtonToInteraction(byWidget, el({ buttonAction: 'scroll-map' })), { action: 'jumpToBlock', blockId: 'a' });
  // No target: an unfinished jump (the runtime would also do nothing).
  assert.deepStrictEqual(legacyButtonToInteraction(cfg([block('a', 'custom')]), el({ buttonAction: 'scroll-map' })), { action: 'jumpToBlock' });
});

test('legacyButtonToInteraction: none / undefined / non-button give undefined', () => {
  assert.strictEqual(legacyButtonToInteraction(cfg([]), el({ buttonAction: 'none' })), undefined);
  assert.strictEqual(legacyButtonToInteraction(cfg([]), el()), undefined);
  assert.strictEqual(legacyButtonToInteraction(cfg([]), el({ kind: 'text', buttonAction: 'open-cover' })), undefined);
});

test('findLegacyScrollTargetBlockId mirrors the runtime rule', () => {
  const blocks = [block('a', 'custom', { hidden: true, elements: [widget('map')] }), block('b', 'custom', { elements: [widget('map')] })];
  assert.strictEqual(findLegacyScrollTargetBlockId(blocks, 'scroll-map'), 'b');
  assert.strictEqual(findLegacyScrollTargetBlockId([], 'scroll-rsvp'), null);
});

// ── interactionEditPatch (first edit on a legacy button) ──

test('interactionEditPatch: first edit on a legacy button writes interaction and clears buttonAction', () => {
  const config = cfg([block('r', 'rsvp')]);
  assert.deepStrictEqual(interactionEditPatch(config, el({ buttonAction: 'scroll-rsvp' }), { press: 'shrink' }), {
    interaction: { action: 'jumpToBlock', blockId: 'r', press: 'shrink' },
    buttonAction: 'none',
  });
  assert.deepStrictEqual(interactionEditPatch(config, el({ buttonAction: 'open-cover' }), { action: 'none' }), {
    interaction: undefined,
    buttonAction: 'none',
  });
});

test('interactionEditPatch: elements with an interaction only patch the interaction', () => {
  const config = cfg([]);
  assert.deepStrictEqual(
    interactionEditPatch(config, el({ kind: 'text', interaction: { action: 'copyText', text: 'a' } }), { text: 'b' }),
    { interaction: { action: 'copyText', text: 'b' } },
  );
  // An interaction wins: a stale buttonAction is still cleared so it cannot come back.
  assert.deepStrictEqual(
    interactionEditPatch(config, el({ buttonAction: 'open-cover', interaction: { action: 'maps' } }), { query: 'x' }),
    { interaction: { action: 'maps', query: 'x' }, buttonAction: 'none' },
  );
});

// ── Options ──

test('interactionAllowed: never on widget or video', () => {
  assert.strictEqual(interactionAllowed(el({ kind: 'widget' })), false);
  assert.strictEqual(interactionAllowed(el({ kind: 'video' })), false);
  assert.strictEqual(interactionAllowed(el({ kind: 'text' })), true);
  assert.strictEqual(interactionAllowed(el({ kind: 'photoFrame' })), true);
});

test('actionOptionsFor: zoomPhoto only for photoFrame, Indonesian labels', () => {
  const photo = actionOptionsFor(el({ kind: 'photoFrame' })).map((o) => o.id);
  const text = actionOptionsFor(el({ kind: 'text' }));
  assert.ok(photo.includes('zoomPhoto'));
  assert.ok(!text.some((o) => o.id === 'zoomPhoto'));
  assert.deepStrictEqual(
    text.map((o) => o.label),
    ['Tidak ada aksi', 'Buka undangan', 'Lompat ke bagian', 'Buka tautan', 'Chat WhatsApp', 'Buka peta', 'Salin teks', 'Tambah ke kalender'],
  );
});

// ── Component ──

test('InteractionFields renders the section with block labels for jumpToBlock', () => {
  const config = cfg([block('a', 'custom', { label: 'Pembuka' }), block('b', 'rsvp', { label: 'Konfirmasi' })]);
  const html = renderToStaticMarkup(
    React.createElement(InteractionFields, {
      config,
      element: el({ interaction: { action: 'jumpToBlock' } }),
      onPatch: () => {},
    }),
  );
  assert.match(html, /Interaksi/);
  assert.match(html, /Saat ditekan/);
  assert.match(html, /Efek/);
  assert.match(html, /Pembuka/);
  assert.match(html, /Konfirmasi/);
  assert.match(html, /Mengecil/);
  assert.match(html, /Pantul/);
});

test('InteractionFields shows the legacy button mapping as the starting value', () => {
  const html = renderToStaticMarkup(
    React.createElement(InteractionFields, { config: cfg([]), element: el({ buttonAction: 'open-cover' }), onPatch: () => {} }),
  );
  assert.match(html, /<option value="openInvitation" selected="">Buka undangan<\/option>/);
});

test('InteractionFields renders nothing for widget and video, and a note on revision 1', () => {
  for (const kind of ['widget', 'video'] as const) {
    const html = renderToStaticMarkup(React.createElement(InteractionFields, { config: cfg([]), element: el({ kind }), onPatch: () => {} }));
    assert.strictEqual(html, '');
  }
  const rev1 = renderToStaticMarkup(
    React.createElement(InteractionFields, { config: cfg([], 1), element: el({ kind: 'text' }), onPatch: () => {} }),
  );
  assert.doesNotMatch(rev1, /Saat ditekan/);
  assert.match(rev1, /versi lama/);
});

test('InteractionFields: editing the action patches through interactionEditPatch', () => {
  const calls: Array<Partial<CanvasElement>> = [];
  const tree = InteractionFields({
    config: cfg([]),
    element: el({ buttonAction: 'open-cover' }),
    onPatch: (p) => calls.push(p),
  });
  const select = findByLabel(tree, 'Aksi');
  assert.ok(select, 'action select present');
  (select.props.onChange as (e: { target: { value: string } }) => void)({ target: { value: 'maps' } });
  assert.deepStrictEqual(calls, [{ interaction: { action: 'maps' }, buttonAction: 'none' }]);
});

function findByLabel(node: unknown, label: string): React.ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findByLabel(n, label);
      if (hit) return hit;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const e = node as React.ReactElement<Record<string, unknown>>;
  if (e.type === 'select' && e.props['aria-label'] === label) return e;
  return findByLabel(e.props.children, label);
}
