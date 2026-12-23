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
  TOGGLE_TARGET_MAX,
  toggleTargetCandidates,
  toggleTargetIds,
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

test('interactionPatch: switching to and from openPopup / toggleElements clears stale params (Fase D2)', () => {
  // openPopup -> toggleElements: popupBlockId goes, targetIds come in.
  assert.deepStrictEqual(
    interactionPatch({ action: 'openPopup', popupBlockId: 'blk_p', press: 'shrink' }, { action: 'toggleElements', targetIds: ['a'] }),
    { action: 'toggleElements', targetIds: ['a'], press: 'shrink' },
  );
  // toggleElements -> openPopup: targetIds go.
  assert.deepStrictEqual(interactionPatch({ action: 'toggleElements', targetIds: ['a', 'b'] }, { action: 'openPopup' }), {
    action: 'openPopup',
  });
  // toggleElements -> jumpToBlock and openPopup -> copyText: nothing stale stays.
  assert.deepStrictEqual(interactionPatch({ action: 'toggleElements', targetIds: ['a'] }, { action: 'jumpToBlock', blockId: 'x' }), {
    action: 'jumpToBlock',
    blockId: 'x',
  });
  assert.deepStrictEqual(interactionPatch({ action: 'openPopup', popupBlockId: 'blk_p' }, { action: 'copyText' }), { action: 'copyText' });
  // jumpToBlock -> openPopup keeps no blockId; a new popup id is stored.
  assert.deepStrictEqual(interactionPatch({ action: 'jumpToBlock', blockId: 'x' }, { action: 'openPopup', popupBlockId: 'blk_p' }), {
    action: 'openPopup',
    popupBlockId: 'blk_p',
  });
  // Edits within toggleElements: empty list is not stored, duplicates go, at most 10.
  assert.deepStrictEqual(interactionPatch({ action: 'toggleElements', targetIds: ['a'] }, { targetIds: [] }), { action: 'toggleElements' });
  const many = Array.from({ length: 12 }, (_, i) => `e${i}`);
  assert.deepStrictEqual(interactionPatch(undefined, { action: 'toggleElements', targetIds: ['a', 'a', ...many] })?.targetIds, [
    'a',
    ...many.slice(0, 9),
  ]);
});

test('interactionEditPatch: a legacy button switched to openPopup keeps only the new action (Fase D2)', () => {
  assert.deepStrictEqual(interactionEditPatch(cfg([]), el({ buttonAction: 'scroll-rsvp' }), { action: 'openPopup', popupBlockId: 'blk_p' }), {
    interaction: { action: 'openPopup', popupBlockId: 'blk_p' },
    buttonAction: 'none',
  });
});

test('toggleTargetCandidates lists every rendered element with its section, popups too (Fase D2)', () => {
  const config = cfg([
    block('a', 'custom', { label: 'Pembuka', elements: [el({ id: 'x', label: 'Salam' }), el({ id: 'gone', label: 'Lapisan', hidden: true })] }),
    block('h', 'custom', { label: 'Disembunyikan', hidden: true, elements: [el({ id: 'inHidden', label: 'Tak tampil' })] }),
    block('p', 'popup', { label: 'Amplop', elements: [el({ id: 'y', label: '', kind: 'text', text: 'Nomor rekening' }), el({ id: 'z', label: '' })] }),
  ]);
  assert.deepStrictEqual(toggleTargetCandidates(config), [
    { id: 'x', name: 'Salam', section: 'Pembuka' },
    { id: 'y', name: 'Nomor rekening', section: 'Amplop' },
    { id: 'z', name: 'Elemen', section: 'Amplop' },
  ]);
});

test('toggleTargetIds adds, removes, keeps not-rendered ids and stops at the limit (Fase D2, M-6)', () => {
  assert.deepStrictEqual(toggleTargetIds(undefined, 'a'), ['a']);
  assert.deepStrictEqual(toggleTargetIds(['a', 'b'], 'a'), ['b']);
  // A layer-hidden or deleted target ("gone") is kept: only an explicit uncheck drops an id.
  assert.deepStrictEqual(toggleTargetIds(['gone', 'a'], 'b'), ['gone', 'a', 'b']);
  assert.deepStrictEqual(toggleTargetIds(['gone', 'a'], 'gone'), ['a']);
  const full = Array.from({ length: TOGGLE_TARGET_MAX }, (_, i) => `e${i}`);
  assert.strictEqual(TOGGLE_TARGET_MAX, 10);
  // The cap counts what is stored, kept ids included.
  assert.deepStrictEqual(toggleTargetIds(full, 'extra'), full);
  assert.deepStrictEqual(toggleTargetIds(full, 'e0'), full.slice(1));
  // An over-long stored list is cut back to the cap on the next click.
  const over = [...full, 'x', 'y'];
  assert.deepStrictEqual(toggleTargetIds(over, 'e0'), [...full.slice(1), 'x']);
  assert.deepStrictEqual(toggleTargetIds(over, 'z'), full);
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

test('interactionAllowed: never on widget, video, navMenu, or musicToggle', () => {
  assert.strictEqual(interactionAllowed(el({ kind: 'widget' })), false);
  assert.strictEqual(interactionAllowed(el({ kind: 'video' })), false);
  assert.strictEqual(interactionAllowed(el({ kind: 'navMenu' })), false);
  assert.strictEqual(interactionAllowed(el({ kind: 'musicToggle' })), false);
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
    [
      'Tidak ada aksi',
      'Buka undangan',
      'Lompat ke bagian',
      'Buka tautan',
      'Chat WhatsApp',
      'Buka peta',
      'Salin teks',
      'Tambah ke kalender',
      'Buka popup',
      'Tampilkan/sembunyikan elemen',
      'Putar atau jeda musik',
    ],
  );
});

test('interactionPatch: music defaults to toggle, keeps chosen mode, and clears musicMode on action change (Fase D3)', () => {
  assert.deepStrictEqual(interactionPatch(undefined, { action: 'music' }), {
    action: 'music',
    musicMode: 'toggle',
  });
  assert.deepStrictEqual(interactionPatch({ action: 'music', musicMode: 'toggle' }, { musicMode: 'pause' }), {
    action: 'music',
    musicMode: 'pause',
  });
  assert.deepStrictEqual(interactionPatch({ action: 'music', musicMode: 'play' }, { action: 'copyText', text: 'abc' }), {
    action: 'copyText',
    text: 'abc',
  });
});

test('InteractionFields: music renders mode options and renders nothing for navMenu/musicToggle (Fase D3)', () => {
  for (const kind of ['navMenu', 'musicToggle'] as const) {
    assert.strictEqual(
      renderToStaticMarkup(React.createElement(InteractionFields, { config: cfg([]), element: el({ kind }), onPatch: () => {} })),
      '',
    );
  }
  const html = renderToStaticMarkup(
    React.createElement(InteractionFields, {
      config: cfg([]),
      element: el({ interaction: { action: 'music', musicMode: 'toggle' } }),
      onPatch: () => {},
    }),
  );
  assert.match(html, /<option value="play">Putar<\/option>/);
  assert.match(html, /<option value="pause">Jeda<\/option>/);
  assert.match(html, /<option value="toggle" selected="">Putar atau jeda<\/option>/);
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
  const select = findById(tree, 'sx-ix-action-el_1');
  assert.ok(select, 'action select present');
  (select.props.onChange as (e: { target: { value: string } }) => void)({ target: { value: 'maps' } });
  assert.deepStrictEqual(calls, [{ interaction: { action: 'maps' }, buttonAction: 'none' }]);
});

test('InteractionFields: openPopup lists popups, or invites to add one when there is none (Fase D2)', () => {
  const none = renderToStaticMarkup(
    React.createElement(InteractionFields, {
      config: cfg([block('a', 'custom')]),
      element: el({ interaction: { action: 'openPopup' } }),
      onPatch: () => {},
    }),
  );
  assert.match(none, /Belum ada popup\. Tambah bagian Popup dulu\./);
  const html = renderToStaticMarkup(
    React.createElement(InteractionFields, {
      config: cfg([block('a', 'custom', { label: 'Pembuka' }), block('p', 'popup', { label: 'Amplop' })]),
      element: el({ interaction: { action: 'openPopup', popupBlockId: 'p' } }),
      onPatch: () => {},
    }),
  );
  assert.match(html, /<option value="p" selected="">Amplop<\/option>/);
  assert.doesNotMatch(html, /<option value="a"/);
  assert.doesNotMatch(html, /Belum ada popup/);
});

test('InteractionFields: jumpToBlock never offers a popup (Fase D2)', () => {
  const html = renderToStaticMarkup(
    React.createElement(InteractionFields, {
      config: cfg([block('a', 'custom', { label: 'Pembuka' }), block('p', 'popup', { label: 'Amplop' })]),
      element: el({ interaction: { action: 'jumpToBlock' } }),
      onPatch: () => {},
    }),
  );
  assert.match(html, /Pembuka/);
  assert.doesNotMatch(html, /Amplop/);
});

test('InteractionFields: toggleElements shows element and section names, checked targets, limit (Fase D2)', () => {
  const config = cfg([
    block('a', 'custom', { label: 'Pembuka', elements: [el({ id: 'x', label: 'Salam' }), el({ id: 'w', label: 'Kejutan' })] }),
  ]);
  const html = renderToStaticMarkup(
    React.createElement(InteractionFields, {
      config,
      element: el({ interaction: { action: 'toggleElements', targetIds: ['w'] } }),
      onPatch: () => {},
    }),
  );
  assert.match(html, /Salam/);
  assert.match(html, /Kejutan/);
  assert.match(html, /Pembuka/);
  assert.match(html, /id="sx-ix-target-el_1-w"[^>]*checked=""|checked=""[^>]*id="sx-ix-target-el_1-w"/);
  assert.match(html, /1\/10 dipilih/);

  const calls: Array<Partial<CanvasElement>> = [];
  const tree = InteractionFields({
    config,
    element: el({ interaction: { action: 'toggleElements', targetIds: ['w'] } }),
    onPatch: (p) => calls.push(p),
  });
  const box = findById(tree, 'sx-ix-target-el_1-x', 'input');
  assert.ok(box, 'checkbox present');
  (box.props.onChange as () => void)();
  assert.deepStrictEqual(calls, [{ interaction: { action: 'toggleElements', targetIds: ['w', 'x'] } }]);
});

test('InteractionFields: target picker is a fieldset, names carry a title, limit note appears at 10 (Fase D2)', () => {
  const many = Array.from({ length: 11 }, (_, i) => el({ id: `e${i}`, label: `Elemen ${i}` }));
  const config = cfg([block('a', 'custom', { label: 'Bagian', elements: many })]);
  const render = (targetIds: string[]) =>
    renderToStaticMarkup(
      React.createElement(InteractionFields, {
        config,
        element: el({ id: 'e10', interaction: { action: 'toggleElements', targetIds } }),
        onPatch: () => {},
      }),
    );
  const few = render(['e0']);
  assert.match(few, /<fieldset[^>]*>\s*<legend[^>]*>Elemen yang ditampilkan\/disembunyikan<\/legend>/);
  assert.doesNotMatch(few, /role="group"/);
  assert.match(few, /class="sx-ix-target__name" title="Elemen 0"/);
  assert.doesNotMatch(few, /Maksimal 10 elemen/);
  const full = render(Array.from({ length: 10 }, (_, i) => `e${i}`));
  assert.match(full, /Maksimal 10 elemen\./);
});

function findById(node: unknown, id: string, type = 'select'): React.ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findById(n, id, type);
      if (hit) return hit;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const e = node as React.ReactElement<Record<string, unknown>>;
  if (e.type === type && e.props.id === id) return e;
  return findById(e.props.children, id, type);
}
