import test from 'node:test';
import assert from 'node:assert';
import { hasOpenCoverButton } from './persiapan-checks';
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
