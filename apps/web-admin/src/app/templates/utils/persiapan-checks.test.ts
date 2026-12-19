import test from 'node:test';
import assert from 'node:assert';
import { hasOpenCoverButton, ornamentCheck } from './persiapan-checks';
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

const withCoverElements = (elements: CanvasElement[]): TemplateConfigV1 => {
  const cfg = createPresetConfig(getPresetIds()[0]);
  const cover = { ...createBlock('cover'), elements };
  return { ...cfg, layoutMode: 'blocks', blocks: [cover] };
};

test('hasOpenCoverButton is true for a visible open-cover button', () => {
  assert.strictEqual(hasOpenCoverButton(withCoverElements([button()])), true);
});

test('hasOpenCoverButton is false without a button', () => {
  assert.strictEqual(hasOpenCoverButton(withCoverElements([])), false);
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
