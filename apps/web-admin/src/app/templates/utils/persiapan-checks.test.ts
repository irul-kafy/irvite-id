import test from 'node:test';
import assert from 'node:assert';
import { hasOpenCoverButton, interactionWarnings, ornamentCheck } from './persiapan-checks';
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
