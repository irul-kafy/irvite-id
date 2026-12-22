import test from 'node:test';
import assert from 'node:assert';
import { eventDetailsWarnings, hasOpenCoverButton, interactionWarnings, openButtonCheck, ornamentCheck, popupWarnings } from './persiapan-checks';
import { createBlock } from './studio-blocks';
import { createPresetConfig, getPresetIds } from './template-studio-model';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

const button = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'el_btn',
  kind: 'button',
  label: 'Tombol',
  scope: 'cover',
  positionMode: 'free',
  x: 50,
  y: 80,
  width: 56,
  zIndex: 1,
  opacity: 1,
  text: 'Buka',
  buttonAction: 'open-cover',
  ...extra,
});

const withCoverElements = (elements: CanvasElement[], renderRevision?: 1 | 2): TemplateConfigV1 => {
  const cfg = createPresetConfig(getPresetIds()[0]);
  const cover = { ...createBlock('cover'), elements };
  return { ...cfg, layoutMode: 'blocks', blocks: [cover], ...(renderRevision ? { renderRevision } : {}) };
};

test('hasOpenCoverButton is true for a visible open-cover button', () => {
  assert.strictEqual(hasOpenCoverButton(withCoverElements([button()])), true);
});

test('hasOpenCoverButton is false without a button', () => {
  assert.strictEqual(hasOpenCoverButton(withCoverElements([])), false);
});

test('hasOpenCoverButton (revision 2) counts an openInvitation interaction (Fase D1) and lets it win over buttonAction', () => {
  assert.strictEqual(
    hasOpenCoverButton(withCoverElements([button({ buttonAction: 'none', interaction: { action: 'openInvitation' } })], 2)),
    true,
  );
  assert.strictEqual(
    hasOpenCoverButton(withCoverElements([button({ kind: 'text', buttonAction: undefined, interaction: { action: 'openInvitation' } })], 2)),
    true,
  );
  assert.strictEqual(
    hasOpenCoverButton(withCoverElements([button({ interaction: { action: 'maps' } })], 2)),
    false,
  );
  assert.strictEqual(
    hasOpenCoverButton(withCoverElements([button({ hidden: true, buttonAction: 'none', interaction: { action: 'openInvitation' } })], 2)),
    false,
  );
});

test('hasOpenCoverButton (revision 1) ignores interactions: only the legacy open-cover button counts', () => {
  assert.strictEqual(
    hasOpenCoverButton(withCoverElements([button({ buttonAction: undefined, interaction: { action: 'openInvitation' } })], 1)),
    false,
  );
  assert.strictEqual(
    hasOpenCoverButton(withCoverElements([button({ buttonAction: 'open-cover', interaction: { action: 'maps' } })], 1)),
    true,
  );
});

test('hasOpenCoverButton ignores hidden buttons and other actions', () => {
  assert.strictEqual(hasOpenCoverButton(withCoverElements([button({ hidden: true })])), false);
  assert.strictEqual(hasOpenCoverButton(withCoverElements([button({ buttonAction: 'scroll-rsvp' })])), false);
});

const orn = (id: string, extra: Partial<CanvasElement> = {}): CanvasElement => ({
  ...button(),
  id,
  kind: 'ornament',
  label: 'Hiasan',
  text: undefined,
  buttonAction: undefined,
  ...extra,
});

test('ornamentCheck: a template with only library ornaments is done (M10)', () => {
  const cfg = withCoverElements([orn('o1', { libraryKey: 'bunga-melati' }), orn('o2', { libraryKey: 'ikon-hati' })]);
  assert.deepStrictEqual(ornamentCheck(cfg, 0), { done: true, subtitle: '0 ornamen unggahan, 2 hiasan bawaan, 0 layer' });
});

test('ornamentCheck: counts library ornaments across blocks, not asset ornaments', () => {
  const cfg = withCoverElements([orn('o1', { libraryKey: 'bunga-melati' }), orn('o2', { assetOrder: 0 })]);
  const second = { ...createBlock('custom'), elements: [orn('o3', { libraryKey: 'daun-pakis' })] };
  const both = { ...cfg, blocks: [...(cfg.blocks ?? []), second] };
  assert.deepStrictEqual(ornamentCheck(both, 1), { done: true, subtitle: '1 ornamen unggahan, 2 hiasan bawaan, 0 layer' });
});

test('ornamentCheck: nothing decorative → not done; uploads or animated layers alone → done', () => {
  const empty = withCoverElements([]);
  assert.strictEqual(ornamentCheck(empty, 0).done, false);
  assert.strictEqual(ornamentCheck(empty, 2).done, true);
  const layered = { ...empty, animatedLayers: [{}] } as unknown as TemplateConfigV1;
  assert.deepStrictEqual(ornamentCheck(layered, 0), { done: true, subtitle: '0 ornamen unggahan, 0 hiasan bawaan, 1 layer' });
});

test('interactionWarnings: clean config has none', () => {
  const cfg = withCoverElements([
    button({ interaction: { action: 'openLink', url: 'https://x.com' } }),
    button({ id: 'w', interaction: { action: 'whatsapp', phone: '0812 3456 7890' } }),
  ]);
  assert.deepStrictEqual(interactionWarnings(cfg), []);
  assert.deepStrictEqual(interactionWarnings(withCoverElements([button()])), []);
});

test('interactionWarnings: dangling jump, empty phone and empty url, one line per kind', () => {
  const cfg = withCoverElements([
    button({ id: 'a', interaction: { action: 'jumpToBlock', blockId: 'blk_gone' } }),
    button({ id: 'b', interaction: { action: 'jumpToBlock', blockId: 'blk_gone2' } }),
    button({ id: 'c', interaction: { action: 'whatsapp', phone: '' } }),
    button({ id: 'd', interaction: { action: 'whatsapp', phone: '12' } }),
    button({ id: 'e', interaction: { action: 'openLink', url: '' } }),
    button({ id: 'f', interaction: { action: 'openLink' } }),
    button({ id: 'g', interaction: { action: 'copyText', text: '' } }),
    button({ id: 'h', interaction: { action: 'copyText' } }),
  ]);
  assert.deepStrictEqual(interactionWarnings(cfg), [
    'Ada elemen yang menuju bagian yang sudah dihapus',
    'Ada tautan WhatsApp tanpa nomor',
    'Ada tautan tanpa alamat',
    'Ada tombol salin tanpa teks',
  ]);
});

test('interactionWarnings: empty or absent blockId warns as a deleted target', () => {
  for (const blockId of ['', undefined]) {
    const cfg = withCoverElements([button({ interaction: { action: 'jumpToBlock', blockId } })]);
    assert.deepStrictEqual(interactionWarnings(cfg), ['Ada elemen yang menuju bagian yang sudah dihapus']);
  }
});

test('interactionWarnings: jumpToBlock to an existing block is fine', () => {
  const cfg = withCoverElements([]);
  const coverId = cfg.blocks![0]!.id;
  const withJump = withCoverElements([button({ interaction: { action: 'jumpToBlock', blockId: coverId } })]);
  assert.deepStrictEqual(interactionWarnings({ ...withJump, blocks: [{ ...withJump.blocks![0]!, id: coverId }] }), []);
});

test('popupWarnings lists unopened popups, missing targets and orphan startHidden elements (Fase D2)', () => {
  const cfg = withCoverElements([], 2);
  const pop = (id: string, label: string, elements: CanvasElement[] = []) => ({ ...createBlock('popup'), id, label, elements });
  const page = (elements: CanvasElement[]) => ({ ...createBlock('custom'), id: 'blk_page', elements });
  const t = (id: string, extra: Partial<CanvasElement> = {}) => button({ id, kind: 'text', buttonAction: undefined, label: id, ...extra });

  // Clean: every popup opened from outside itself, every target exists, every startHidden element has a trigger.
  const clean: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      page([
        button({ id: 'open', buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId: 'blk_pop' } }),
        t('secret', { startHidden: true }),
        button({ id: 'show', buttonAction: undefined, interaction: { action: 'toggleElements', targetIds: ['secret', 'inpop'] } }),
      ]),
      pop('blk_pop', 'Amplop', [t('inpop')]),
    ],
  };
  assert.deepStrictEqual(popupWarnings(clean), []);
  assert.deepStrictEqual(popupWarnings(withCoverElements([button()], 2)), []);

  const bad: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      page([
        // Target "gone" does not exist; a layer-hidden target never renders either.
        button({ id: 'b1', label: 'Tombol pesan', buttonAction: undefined, interaction: { action: 'toggleElements', targetIds: ['gone'] } }),
        button({ id: 'b2', label: 'Tombol kosong', buttonAction: undefined, interaction: { action: 'toggleElements', targetIds: [] } }),
        button({ id: 'b3', label: 'Tombol layer', buttonAction: undefined, interaction: { action: 'toggleElements', targetIds: ['layerHidden'] } }),
        t('layerHidden', { hidden: true }),
        // Hidden and its only trigger is itself.
        t('self', { startHidden: true, interaction: { action: 'toggleElements', targetIds: ['self'] } }),
        // Opener of a deleted popup.
        button({ id: 'b4', buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId: 'blk_gone' } }),
        // A layer-hidden opener never renders, so it does not count.
        button({ id: 'b5', hidden: true, buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId: 'blk_p2' } }),
      ]),
      // Opened only from inside itself: no way in.
      pop('blk_p1', 'Amplop', [button({ id: 'in', buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId: 'blk_p1' } })]),
      pop('blk_p2', '', []),
    ],
  };
  assert.deepStrictEqual(popupWarnings(bad), [
    'Popup "Amplop" belum punya pembuka',
    'Popup "Popup" belum punya pembuka',
    'Target tampil/sembunyi tidak ditemukan pada "Tombol pesan"',
    'Target tampil/sembunyi tidak ditemukan pada "Tombol kosong"',
    'Target tampil/sembunyi tidak ditemukan pada "Tombol layer"',
    'Elemen awal tersembunyi tanpa pemicu',
    'Ada elemen yang membuka popup yang sudah dihapus',
  ]);
});

test('interactionWarnings: a jump to a popup block warns (popups are not in the flow, Fase D2)', () => {
  const cfg = withCoverElements([button({ interaction: { action: 'jumpToBlock', blockId: 'blk_pop' } })], 2);
  const withPopup = { ...cfg, blocks: [...cfg.blocks!, { ...createBlock('popup'), id: 'blk_pop' }] };
  assert.ok(interactionWarnings(withPopup).includes('Ada elemen yang menuju popup, bukan bagian halaman'));
});

test('popupWarnings: hidden blocks render nothing, popups need a reachable opener, one line per element (Fase D2)', () => {
  const cfg = withCoverElements([], 2);
  const pop = (id: string, label: string, elements: CanvasElement[] = []) => ({ ...createBlock('popup'), id, label, elements });
  const t = (id: string, extra: Partial<CanvasElement> = {}) => button({ id, kind: 'text', buttonAction: undefined, label: id, ...extra });
  const opener = (id: string, popupBlockId: string) =>
    button({ id, buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId } });
  const toggler = (id: string, label: string, targetIds: string[]) =>
    button({ id, label, buttonAction: undefined, interaction: { action: 'toggleElements', targetIds } });

  const config: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      { ...createBlock('custom'), id: 'blk_page', elements: [opener('o1', 'blk_a'), toggler('tg1', 'Tombol', ['inHiddenBlock']), toggler('tg2', 'Tombol', ['gone'])] },
      // A hidden block: its opener, its toggle trigger and its elements as targets do not count.
      {
        ...createBlock('custom'),
        id: 'blk_hidden',
        hidden: true,
        elements: [opener('o2', 'blk_c'), t('inHiddenBlock'), toggler('tg3', 'Pemicu tersembunyi', ['secret'])],
      },
      { ...createBlock('custom'), id: 'blk_page2', elements: [t('secret', { startHidden: true })] },
      // blk_a is opened from the page, blk_b from inside blk_a: both reachable.
      pop('blk_a', 'A', [opener('o3', 'blk_b')]),
      pop('blk_b', 'B'),
      // blk_d opens blk_e, but nothing reachable opens blk_d: both unreachable.
      pop('blk_c', 'C'),
      pop('blk_d', 'D', [opener('o4', 'blk_e')]),
      pop('blk_e', 'E'),
    ],
  };
  assert.deepStrictEqual(popupWarnings(config), [
    'Popup "C" belum punya pembuka',
    'Popup "D" belum punya pembuka',
    'Popup "E" belum punya pembuka',
    'Target tampil/sembunyi tidak ditemukan pada "Tombol"',
    'Target tampil/sembunyi tidak ditemukan pada "Tombol"',
    'Elemen awal tersembunyi tanpa pemicu',
  ]);
});

test('popupWarnings: layer-hidden and hidden-block openers/togglers never warn; hidden popup has its own wording (Fase D2)', () => {
  const cfg = withCoverElements([], 2);
  const opener = (id: string, popupBlockId: string, extra: Partial<CanvasElement> = {}) =>
    button({ id, buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId }, ...extra });
  const toggler = (id: string, targetIds: string[], extra: Partial<CanvasElement> = {}) =>
    button({ id, label: id, buttonAction: undefined, interaction: { action: 'toggleElements', targetIds }, ...extra });
  const skipped: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      {
        ...createBlock('custom'),
        id: 'blk_page',
        elements: [opener('o1', 'blk_gone', { hidden: true }), toggler('t1', ['gone'], { hidden: true })],
      },
      {
        ...createBlock('custom'),
        id: 'blk_hid',
        hidden: true,
        elements: [opener('o2', 'blk_gone'), toggler('t2', ['gone'])],
      },
    ],
  };
  assert.deepStrictEqual(popupWarnings(skipped), []);

  const hiddenPopup: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      { ...createBlock('custom'), id: 'blk_page', elements: [opener('o1', 'blk_p')] },
      { ...createBlock('popup'), id: 'blk_p', hidden: true },
    ],
  };
  const out = popupWarnings(hiddenPopup);
  assert.ok(out.includes('Ada elemen yang membuka popup yang disembunyikan'));
  assert.ok(!out.includes('Ada elemen yang membuka popup yang sudah dihapus'));
});

test('hasOpenCoverButton (revision 2): a startHidden opener needs a visible cover trigger that shows it (I-1)', () => {
  const opener = (extra: Partial<CanvasElement> = {}) =>
    button({ id: 'op', buttonAction: 'none', interaction: { action: 'openInvitation' }, startHidden: true, ...extra });
  const toggler = (id: string, targetIds: string[], extra: Partial<CanvasElement> = {}) =>
    button({ id, buttonAction: 'none', interaction: { action: 'toggleElements', targetIds }, ...extra });
  // Only opener is startHidden, nothing shows it: guests are stuck.
  assert.strictEqual(hasOpenCoverButton(withCoverElements([opener()], 2)), false);
  // A visible cover trigger shows it: fine.
  assert.strictEqual(hasOpenCoverButton(withCoverElements([opener(), toggler('tg', ['op'])], 2)), true);
  // The trigger is itself startHidden and nothing shows it: still stuck.
  assert.strictEqual(hasOpenCoverButton(withCoverElements([opener(), toggler('tg', ['op'], { startHidden: true })], 2)), false);
  // A layer-hidden trigger never renders.
  assert.strictEqual(hasOpenCoverButton(withCoverElements([opener(), toggler('tg', ['op'], { hidden: true })], 2)), false);
  // A trigger on the page behind the cover cannot be pressed before the invitation opens.
  const cfg = withCoverElements([opener()], 2);
  const page = { ...createBlock('custom'), id: 'blk_page', elements: [toggler('tg', ['op'])] };
  assert.strictEqual(hasOpenCoverButton({ ...cfg, blocks: [...cfg.blocks!, page] }), false);
  // A trigger inside a popup opened from the cover counts.
  const pop = { ...createBlock('popup'), id: 'blk_pop', elements: [toggler('tg', ['op'])] };
  const viaPopup = withCoverElements(
    [opener(), button({ id: 'po', buttonAction: 'none', interaction: { action: 'openPopup', popupBlockId: 'blk_pop' } })],
    2,
  );
  assert.strictEqual(hasOpenCoverButton({ ...viaPopup, blocks: [...viaPopup.blocks!, pop] }), true);
});

test('popupWarnings: a cycle of startHidden elements that only show each other is orphaned (M-4)', () => {
  const cfg = withCoverElements([], 2);
  const toggler = (id: string, targetIds: string[], extra: Partial<CanvasElement> = {}) =>
    button({ id, label: id, buttonAction: undefined, interaction: { action: 'toggleElements', targetIds }, ...extra });
  const cycle: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      {
        ...createBlock('custom'),
        id: 'blk_page',
        elements: [toggler('a', ['b'], { startHidden: true }), toggler('b', ['a'], { startHidden: true })],
      },
    ],
  };
  assert.deepStrictEqual(popupWarnings(cycle), ['Elemen awal tersembunyi tanpa pemicu']);

  // A visible trigger breaks the cycle open: a chain visible -> a -> b is fine.
  const chain: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      {
        ...createBlock('custom'),
        id: 'blk_page',
        elements: [
          toggler('v', ['a']),
          toggler('a', ['b'], { startHidden: true }),
          toggler('b', ['a'], { startHidden: true }),
        ],
      },
    ],
  };
  assert.deepStrictEqual(popupWarnings(chain), []);
});

test('popupWarnings: a startHidden opener that nothing shows does not make its popup reachable (M-4)', () => {
  const cfg = withCoverElements([], 2);
  const opener = (extra: Partial<CanvasElement> = {}) =>
    button({ id: 'op', label: 'op', buttonAction: undefined, interaction: { action: 'openPopup', popupBlockId: 'blk_pop' }, ...extra });
  const pop = { ...createBlock('popup'), id: 'blk_pop', label: 'Amplop', elements: [] };
  const stuck: TemplateConfigV1 = {
    ...cfg,
    blocks: [...cfg.blocks!, { ...createBlock('custom'), id: 'blk_page', elements: [opener({ startHidden: true })] }, pop],
  };
  assert.deepStrictEqual(popupWarnings(stuck), ['Popup "Amplop" belum punya pembuka', 'Elemen awal tersembunyi tanpa pemicu']);

  const shown: TemplateConfigV1 = {
    ...cfg,
    blocks: [
      ...cfg.blocks!,
      {
        ...createBlock('custom'),
        id: 'blk_page',
        elements: [
          opener({ startHidden: true }),
          button({ id: 'tg', buttonAction: undefined, interaction: { action: 'toggleElements', targetIds: ['op'] } }),
        ],
      },
      pop,
    ],
  };
  assert.deepStrictEqual(popupWarnings(shown), []);
});

test('interactionWarnings: a jump to a popup has its own wording, separate from deleted targets (M-8)', () => {
  const cfg = withCoverElements(
    [
      button({ id: 'a', interaction: { action: 'jumpToBlock', blockId: 'blk_pop' } }),
      button({ id: 'b', interaction: { action: 'jumpToBlock', blockId: 'blk_gone' } }),
    ],
    2,
  );
  const withPopup = { ...cfg, blocks: [...cfg.blocks!, { ...createBlock('popup'), id: 'blk_pop' }] };
  assert.deepStrictEqual(interactionWarnings(withPopup), [
    'Ada elemen yang menuju bagian yang sudah dihapus',
    'Ada elemen yang menuju popup, bukan bagian halaman',
  ]);
  const onlyPopup = withCoverElements([button({ interaction: { action: 'jumpToBlock', blockId: 'blk_pop' } })], 2);
  assert.deepStrictEqual(
    interactionWarnings({ ...onlyPopup, blocks: [...onlyPopup.blocks!, { ...createBlock('popup'), id: 'blk_pop' }] }),
    ['Ada elemen yang menuju popup, bukan bagian halaman'],
  );
});

const detailsWidget = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'w_ev',
  kind: 'widget',
  widgetKey: 'eventDetails',
  label: 'Detail acara',
  scope: 'page',
  positionMode: 'flow',
  x: 0,
  y: 0,
  width: 390,
  zIndex: 1,
  opacity: 1,
  ...extra,
});

const withBlocks = (blocks: Array<{ kind: 'custom' | 'eventDetails' | 'popup'; hidden?: boolean; elements: CanvasElement[] }>): TemplateConfigV1 => {
  const cfg = withCoverElements([], 2);
  return {
    ...cfg,
    blocks: [
      cfg.blocks![0]!,
      ...blocks.map((b, i) => ({ ...createBlock(b.kind), id: `blk_${i}`, hidden: b.hidden, elements: b.elements })),
    ],
  };
};

test('eventDetailsWarnings: missing widget', () => {
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'custom', elements: [] }])), ['Belum ada detail acara']);
});

test('eventDetailsWarnings: widget present in any block kind gives none', () => {
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'eventDetails', elements: [detailsWidget()] }])), []);
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'custom', elements: [detailsWidget()] }])), []);
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'popup', elements: [detailsWidget()] }])), []);
});

test('eventDetailsWarnings: hidden widget or hidden block', () => {
  const msg = ['Detail acara disembunyikan dari tamu'];
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'eventDetails', elements: [detailsWidget({ hidden: true })] }])), msg);
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'eventDetails', hidden: true, elements: [detailsWidget()] }])), msg);
});

test('eventDetailsWarnings: legacy config without blocks', () => {
  const legacy = { ...withCoverElements([]), blocks: undefined } as TemplateConfigV1;
  assert.deepStrictEqual(eventDetailsWarnings(legacy), []);
});

test('eventDetailsWarnings: empty Detail Acara block', () => {
  assert.deepStrictEqual(eventDetailsWarnings(withBlocks([{ kind: 'eventDetails', elements: [] }])), ['Belum ada detail acara']);
});

test('dangling jump to deleted Detail Acara still warns', () => {
  const cfg = withCoverElements([button({ interaction: { action: 'jumpToBlock', blockId: 'ev' } })], 2);
  assert.ok(interactionWarnings(cfg).includes('Ada elemen yang menuju bagian yang sudah dihapus'));
});

test('hasOpenCoverButton parity (Fase E4): empty cover and an overridden open-cover button on revision 2', () => {
  assert.strictEqual(hasOpenCoverButton(withCoverElements([], 2)), false);
  assert.strictEqual(hasOpenCoverButton(withCoverElements([button({ buttonAction: 'open-cover', interaction: { action: 'maps' } })], 2)), false);
});

const OLD_SUBTITLE = 'Belum ada tombol untuk membuka undangan. Tamu tidak bisa masuk dari sampul.';
const BAWAAN_SUBTITLE = 'Tidak ada tombol buka di sampul, memakai tombol bawaan';

test('openButtonCheck: rev 2 empty cover is info, not missing', () => {
  assert.deepStrictEqual(openButtonCheck(withCoverElements([], 2)), { done: true, subtitle: BAWAAN_SUBTITLE });
});

test('openButtonCheck: rev 2 with opener', () => {
  assert.deepStrictEqual(openButtonCheck(withCoverElements([button()], 2)), { done: true, subtitle: 'Tombol buka undangan sudah ada' });
});

test('openButtonCheck: rev 1 and no revision keep the requirement', () => {
  assert.deepStrictEqual(openButtonCheck(withCoverElements([])), { done: false, subtitle: OLD_SUBTITLE });
  assert.deepStrictEqual(openButtonCheck(withCoverElements([], 1)), { done: false, subtitle: OLD_SUBTITLE });
});

test('openButtonCheck: rev 2 startHidden opener without trigger is info', () => {
  const opener = button({ buttonAction: 'none', interaction: { action: 'openInvitation' }, startHidden: true });
  assert.deepStrictEqual(openButtonCheck(withCoverElements([opener], 2)), { done: true, subtitle: BAWAAN_SUBTITLE });
});

test('rev 2 cover with only a jumpToBlock button has an opener and Persiapan is not "bawaan"', () => {
  const jump = button({ buttonAction: 'none', interaction: { action: 'jumpToBlock', blockId: 'ev' } });
  assert.strictEqual(hasOpenCoverButton(withCoverElements([jump], 2)), true);
  assert.deepStrictEqual(openButtonCheck(withCoverElements([jump], 2)), { done: true, subtitle: 'Tombol buka undangan sudah ada' });
  const noTarget = button({ buttonAction: 'none', interaction: { action: 'jumpToBlock' } });
  assert.strictEqual(hasOpenCoverButton(withCoverElements([noTarget], 2)), false);
  assert.strictEqual(hasOpenCoverButton(withCoverElements([jump], 1)), false);
});
