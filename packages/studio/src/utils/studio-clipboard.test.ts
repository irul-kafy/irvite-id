import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';
import {
  CLIPBOARD_STORAGE_KEY,
  serializeClipboardElements,
  parseClipboardElements,
  copyElementsToSession,
  readElementsFromSession,
  preparePastedElements,
  preparePaste,
  readClipboardFromSession,
} from './studio-clipboard';

const mk = (id: string, over: Partial<CanvasElement> = {}): CanvasElement => ({
  id,
  kind: 'text',
  label: id,
  scope: 'page',
  positionMode: 'free',
  x: 40,
  y: 80,
  width: 120,
  heightPx: 40,
  zIndex: 1,
  opacity: 1,
  ...over,
});

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

test('clipboard serialize/parse round-trips elements and rejects malformed JSON safely', () => {
  const els = [mk('e1', { groupId: 'grp_1' }), mk('e2', { groupId: 'grp_1' })];
  const raw = serializeClipboardElements(els);
  const parsed = parseClipboardElements(raw);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0]!.groupId, 'grp_1');

  assert.deepStrictEqual(parseClipboardElements(null), []);
  assert.deepStrictEqual(parseClipboardElements('not-json'), []);
  assert.deepStrictEqual(parseClipboardElements('{"version":1,"elements":[123]}'), []);
});

test('copyElementsToSession and readElementsFromSession persist across templates in one session', () => {
  const store = memoryStorage();
  const count = copyElementsToSession([mk('a'), mk('b')], store);
  assert.strictEqual(count, 2);
  assert.ok(store.getItem(CLIPBOARD_STORAGE_KEY));

  const read = readElementsFromSession(store);
  assert.deepStrictEqual(
    read.map((e) => e.id),
    ['a', 'b'],
  );
});

test('preparePastedElements remaps ids & groupIds, offsets free elements, skips duplicate widgets', () => {
  const existingConfig = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [
      {
        id: 'blk_1',
        kind: 'custom',
        label: 'Bagian',
        height: { mode: 'auto' },
        elements: [mk('w1', { kind: 'widget', widgetKey: 'rsvp' })],
      },
    ],
  } as unknown as TemplateConfigV1;

  const source = [
    mk('e1', { groupId: 'grp_old', x: 50, y: 60 }),
    mk('e2', { groupId: 'grp_old', x: 100, y: 120 }),
    mk('w_dup', { kind: 'widget', widgetKey: 'rsvp' }),
    mk('w_new', { kind: 'widget', widgetKey: 'countdown', positionMode: 'flow' }),
  ];

  const pasted = preparePastedElements(source, existingConfig, 16);
  // Duplicate rsvp widget skipped -> 3 elements pasted
  assert.strictEqual(pasted.length, 3);
  assert.notStrictEqual(pasted[0]!.id, 'e1');
  assert.notStrictEqual(pasted[1]!.id, 'e2');
  // Group members keep shared groupId, remapped to a fresh id
  assert.ok(pasted[0]!.groupId);
  assert.notStrictEqual(pasted[0]!.groupId, 'grp_old');
  assert.strictEqual(pasted[0]!.groupId, pasted[1]!.groupId);
  // Free elements offset by 16px; flow element not offset
  assert.strictEqual(pasted[0]!.x, 66);
  assert.strictEqual(pasted[0]!.y, 76);
  assert.strictEqual(pasted[2]!.widgetKey, 'countdown');
});

const emptyConfig = (): TemplateConfigV1 =>
  ({
    version: 1,
    layoutMode: 'blocks',
    blocks: [{ id: 'blk_1', kind: 'custom', label: 'Bagian', height: { mode: 'auto' }, elements: [] }],
  }) as unknown as TemplateConfigV1;

test('clipboard records the source template; old payloads read as unknown source (I5)', () => {
  const store = memoryStorage();
  copyElementsToSession([mk('a')], store, 'tpl_A');
  assert.deepStrictEqual(readClipboardFromSession(store).sourceTemplateId, 'tpl_A');
  store.setItem(CLIPBOARD_STORAGE_KEY, JSON.stringify({ version: 1, elements: [mk('b')] }));
  const legacy = readClipboardFromSession(store);
  assert.strictEqual(legacy.sourceTemplateId, null);
  assert.strictEqual(legacy.elements.length, 1);
});

test('cross-template paste skips elements bound to template assets; same template keeps them (I5)', () => {
  const source = [
    mk('photo', { kind: 'photoFrame', imageAssetOrder: 3 }),
    mk('video', { kind: 'video', videoAssetOrder: 0 }),
    mk('orn', { kind: 'ornament', assetOrder: 1 }),
    mk('txt'),
    mk('emptyPhoto', { kind: 'photoFrame' }),
  ];
  const cross = preparePaste(source, emptyConfig(), { offsetPx: 16, crossTemplate: true });
  assert.deepStrictEqual(cross.elements.map((e) => e.label), ['txt', 'emptyPhoto']);
  assert.strictEqual(cross.skippedAssets, 3);
  assert.strictEqual(cross.skippedWidgets, 0);

  const same = preparePaste(source, emptyConfig(), { offsetPx: 16, crossTemplate: false });
  assert.strictEqual(same.elements.length, 5);
  assert.strictEqual(same.elements[0]!.imageAssetOrder, 3);
  assert.strictEqual(same.skippedAssets, 0);
});

test('paste reports skipped widgets and un-hides pasted elements (M10)', () => {
  const config = emptyConfig();
  (config.blocks![0]!.elements as unknown[]).push(mk('w1', { kind: 'widget', widgetKey: 'rsvp' }));
  const res = preparePaste([mk('w2', { kind: 'widget', widgetKey: 'rsvp' }), mk('h', { hidden: true })], config, {
    offsetPx: 32,
    crossTemplate: false,
  });
  assert.strictEqual(res.skippedWidgets, 1);
  assert.strictEqual(res.elements.length, 1);
  assert.strictEqual(res.elements[0]!.hidden, undefined);
  assert.strictEqual(res.elements[0]!.x, 72);
});

test('clipboard parsing drops elements with unknown kinds or non-finite geometry (M9)', () => {
  const raw = JSON.stringify({
    version: 1,
    elements: [mk('ok'), mk('badKind', { kind: 'script' as never }), mk('badX', { x: 'abc' as never }), mk('nanW', { width: null as never })],
  });
  assert.deepStrictEqual(parseClipboardElements(raw).map((e) => e.id), ['ok']);
});

test('preparePaste: cross-template paste drops jumpToBlock links but keeps the element', () => {
  const source = [
    mk('jump', { kind: 'button', interaction: { action: 'jumpToBlock', blockId: 'blk_x', press: 'shrink' } }),
    mk('link', { kind: 'button', interaction: { action: 'openLink', url: 'https://x.com' } }),
  ];
  const cross = preparePaste(source, emptyConfig(), { offsetPx: 16, crossTemplate: true });
  assert.strictEqual(cross.elements.length, 2);
  assert.strictEqual(cross.elements[0]!.interaction, undefined);
  assert.deepStrictEqual(cross.elements[1]!.interaction, { action: 'openLink', url: 'https://x.com' });
  assert.strictEqual(cross.skippedLinks, 1);

  const same = preparePaste(source, emptyConfig(), { offsetPx: 16, crossTemplate: false });
  assert.deepStrictEqual(same.elements[0]!.interaction, { action: 'jumpToBlock', blockId: 'blk_x', press: 'shrink' });
  assert.strictEqual(same.skippedLinks, 0);
  assert.strictEqual(source[0]!.interaction?.action, 'jumpToBlock');
});

test('preparePaste: cross-template paste drops openPopup and toggleElements, counted in skippedLinks (Fase D2)', () => {
  const source = [
    mk('open', { kind: 'button', startHidden: true, interaction: { action: 'openPopup', popupBlockId: 'blk_p', press: 'shrink' } }),
    mk('tog', { kind: 'button', interaction: { action: 'toggleElements', targetIds: ['open'] } }),
    mk('link', { kind: 'button', interaction: { action: 'openLink', url: 'https://x.com' } }),
  ];
  const cross = preparePaste(source, emptyConfig(), { offsetPx: 16, crossTemplate: true });
  assert.strictEqual(cross.elements.length, 3);
  assert.strictEqual(cross.elements[0]!.interaction, undefined);
  assert.strictEqual(cross.elements[1]!.interaction, undefined);
  assert.strictEqual(cross.elements[0]!.startHidden, true);
  assert.deepStrictEqual(cross.elements[2]!.interaction, { action: 'openLink', url: 'https://x.com' });
  assert.strictEqual(cross.skippedLinks, 2);
});

test('preparePaste: same-template paste remaps toggle targets inside the pasted set, keeps others and startHidden (Fase D2)', () => {
  const source = [
    mk('msg', { startHidden: true }),
    mk('tog', { kind: 'button', interaction: { action: 'toggleElements', targetIds: ['msg', 'elsewhere'] } }),
    mk('open', { kind: 'button', interaction: { action: 'openPopup', popupBlockId: 'blk_p' } }),
  ];
  const res = preparePaste(source, emptyConfig(), { offsetPx: 16, crossTemplate: false });
  const [msg, tog, open] = res.elements;
  assert.strictEqual(msg!.startHidden, true);
  assert.notStrictEqual(msg!.id, 'msg');
  assert.deepStrictEqual(tog!.interaction?.targetIds, [msg!.id, 'elsewhere']);
  assert.deepStrictEqual(open!.interaction, { action: 'openPopup', popupBlockId: 'blk_p' });
  assert.strictEqual(res.skippedLinks, 0);
  // The clipboard source is not mutated.
  assert.deepStrictEqual(source[1]!.interaction?.targetIds, ['msg', 'elsewhere']);
});

const STYLE_FIELDS: Partial<CanvasElement> = {
  letterSpacingPx: 2.5,
  lineHeight: 1.8,
  textTransform: 'uppercase',
  textDecoration: 'underline',
  textShadowColor: '#00000080',
  textShadowX: 3,
  textShadowY: -4,
  textShadowBlur: 12,
};

test('copy/paste keeps text style fields (Fase E1)', () => {
  const parsed = parseClipboardElements(serializeClipboardElements([mk('t1', STYLE_FIELDS)]));
  assert.ok(parsed);
  const elements = preparePastedElements(parsed!, { version: 1, renderRevision: 2, layoutMode: 'blocks', blocks: [] } as unknown as TemplateConfigV1);
  for (const [k, v] of Object.entries(STYLE_FIELDS)) {
    assert.strictEqual((elements[0] as unknown as Record<string, unknown>)[k], v, k);
  }
});

test('preparePaste into a revision 1 template drops text style fields and clamps font size', () => {
  const src = [
    mk('a', { fontSizePx: 140, letterSpacingPx: 3, lineHeight: 2, textTransform: 'uppercase', textDecoration: 'underline', textShadowColor: '#00000080', textShadowX: 1, textShadowY: 2, textShadowBlur: 3 }),
    mk('b', { fontSizePx: 4 }),
  ];
  const rev1 = { ...emptyConfig(), renderRevision: 1 as const };
  const out = preparePaste(src, rev1, { offsetPx: 16, crossTemplate: true }).elements;
  assert.strictEqual(out[0].fontSizePx, 72);
  assert.strictEqual(out[1].fontSizePx, 10);
  for (const k of ['letterSpacingPx', 'lineHeight', 'textTransform', 'textDecoration', 'textShadowColor', 'textShadowX', 'textShadowY', 'textShadowBlur'] as const) {
    assert.strictEqual(out[0][k], undefined, k);
  }
  const rev2 = { ...emptyConfig(), renderRevision: 2 as const };
  const kept = preparePaste(src, rev2, { offsetPx: 16, crossTemplate: true }).elements;
  assert.strictEqual(kept[0].fontSizePx, 140);
  assert.strictEqual(kept[0].letterSpacingPx, 3);
  assert.strictEqual(kept[1].fontSizePx, 4);
});

test('rev 2 paste restores a deleted eventDetails widget', () => {
  const cfg = (revision: 1 | 2, widget: boolean) =>
    ({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: revision,
      blocks: [
        {
          id: 'blk_1',
          kind: 'custom',
          label: 'Bagian',
          height: { mode: 'auto' },
          elements: widget ? [mk('w0', { kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow' })] : [],
        },
      ],
    }) as unknown as TemplateConfigV1;
  const source = [mk('w', { kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow' })];
  const opts = { offsetPx: 16, crossTemplate: false };
  const restored = preparePaste(source, cfg(2, false), opts);
  assert.strictEqual(restored.elements.length, 1);
  assert.strictEqual(restored.elements[0]!.widgetKey, 'eventDetails');
  assert.notStrictEqual(restored.elements[0]!.id, 'w');
  const dup = preparePaste(source, cfg(2, true), opts);
  assert.strictEqual(dup.elements.length, 0);
  assert.strictEqual(dup.skippedWidgets, 1);
  assert.strictEqual(preparePaste(source, cfg(1, false), opts).elements.length, 0);
});

test('copy/paste keeps widgetStyle (Fase E2)', () => {
  const widgetStyle = { textColor: '#112233', accentColor: '#C9A84C', borderWidthPx: 3, cornerRadiusPx: 24, fontFamily: 'LORA' as const };
  const parsed = parseClipboardElements(serializeClipboardElements([mk('w1', { kind: 'widget', widgetKey: 'rsvp', widgetStyle })]));
  assert.ok(parsed);
  const cfg = { version: 1, renderRevision: 2, layoutMode: 'blocks', blocks: [] } as unknown as TemplateConfigV1;
  const elements = preparePastedElements(parsed!, cfg);
  assert.deepStrictEqual(elements[0].widgetStyle, widgetStyle);
  const viaPrepare = preparePaste(parsed!, cfg, { offsetPx: 16, crossTemplate: false }).elements;
  assert.deepStrictEqual(viaPrepare[0].widgetStyle, widgetStyle);
});

test('preparePaste into revision 1 drops widgetStyle', () => {
  const src = [mk('w1', { kind: 'widget', widgetKey: 'rsvp', widgetStyle: { textColor: '#112233' } })];
  const rev1 = { ...emptyConfig(), renderRevision: 1 as const };
  const out = preparePaste(src, rev1, { offsetPx: 16, crossTemplate: true }).elements;
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].widgetStyle, undefined);
  assert.ok(!('widgetStyle' in out[0]));
  assert.deepStrictEqual(src[0].widgetStyle, { textColor: '#112233' });
});

test('D3 preparePaste: revision 1 targets skip the menu and music buttons', () => {
  const src = [mk('nav', { kind: 'navMenu', navItems: [{ blockId: 'x', label: 'X' }] }), mk('mus', { kind: 'musicToggle', width: 48 }), mk('txt')];
  const res = preparePaste(src, emptyConfig(), { offsetPx: 16, crossTemplate: false });
  assert.deepStrictEqual(res.elements.map((e) => e.kind), ['text']);
  assert.strictEqual(res.skippedNavMusic, 2);
});

const rev2Config = (elements: CanvasElement[] = []): TemplateConfigV1 =>
  ({
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    blocks: [{ id: 'blk_1', kind: 'custom', label: 'Bagian', height: { mode: 'auto' }, elements }],
  }) as unknown as TemplateConfigV1;

test('D3 preparePaste: a second menu and a fourth music button are skipped', () => {
  const nav = mk('nav', { kind: 'navMenu', navItems: [{ blockId: 'x', label: 'X' }] });
  assert.strictEqual(preparePaste([nav], rev2Config([mk('old', { kind: 'navMenu' })]), { offsetPx: 16, crossTemplate: false }).skippedNavMusic, 1);
  const first = preparePaste([nav], rev2Config(), { offsetPx: 16, crossTemplate: false });
  assert.strictEqual(first.elements.length, 1);
  assert.strictEqual(first.skippedNavMusic, 0);
  const twoNavs = preparePaste([nav, mk('nav2', { kind: 'navMenu' })], rev2Config(), { offsetPx: 16, crossTemplate: false });
  assert.strictEqual(twoNavs.elements.length, 1);
  assert.strictEqual(twoNavs.skippedNavMusic, 1);
  const existing = [mk('a', { kind: 'musicToggle' }), mk('b', { kind: 'musicToggle' })];
  const toggles = [mk('c', { kind: 'musicToggle' }), mk('d', { kind: 'musicToggle' })];
  const res = preparePaste(toggles, rev2Config(existing), { offsetPx: 16, crossTemplate: false });
  assert.strictEqual(res.elements.length, 1);
  assert.strictEqual(res.skippedNavMusic, 1);
});

test('D3 preparePaste: a cross-template menu is pasted without items, counted in skippedLinks', () => {
  const nav = mk('nav', { kind: 'navMenu', navItems: [{ blockId: 'x', label: 'X' }], navBgColor: '#112233' });
  const cross = preparePaste([nav], rev2Config(), { offsetPx: 16, crossTemplate: true });
  assert.deepStrictEqual(cross.elements[0]!.navItems, []);
  assert.strictEqual(cross.elements[0]!.navBgColor, '#112233');
  assert.strictEqual(cross.skippedLinks, 1);
  assert.strictEqual(nav.navItems!.length, 1);
  const same = preparePaste([nav], rev2Config(), { offsetPx: 16, crossTemplate: false });
  assert.deepStrictEqual(same.elements[0]!.navItems, [{ blockId: 'x', label: 'X' }]);
  assert.strictEqual(same.skippedLinks, 0);
});

test('D3 clipboard keeps menu and music button kinds when parsing', () => {
  const raw = serializeClipboardElements([mk('n', { kind: 'navMenu' }), mk('m', { kind: 'musicToggle' })]);
  assert.deepStrictEqual(parseClipboardElements(raw).map((e) => e.kind), ['navMenu', 'musicToggle']);
});
