import test from 'node:test';
import assert from 'node:assert';
import { LEGACY_ARCH, upgradeToRevision2 } from './render-revision';
import { createPresetConfig, getPresetIds, validateEditorState, type CanvasElement, type TemplateConfigV1 } from './template-studio-model';

function el(over: Partial<CanvasElement>): CanvasElement {
  return {
    id: 'e1',
    kind: 'text',
    label: 'E',
    scope: 'page',
    positionMode: 'free',
    x: 0,
    y: 0,
    width: 100,
    zIndex: 10,
    opacity: 1,
    ...over,
  } as CanvasElement;
}

function cfgWith(elements: CanvasElement[], rev?: 1 | 2): TemplateConfigV1 {
  const base = createPresetConfig(getPresetIds()[0]) as TemplateConfigV1;
  return {
    ...base,
    layoutMode: 'blocks',
    ...(rev ? { renderRevision: rev } : {}),
    blocks: [{ id: 'b1', kind: 'custom', label: 'B', height: { mode: 'auto' }, elements }],
  } as TemplateConfigV1;
}

const first = (c: TemplateConfigV1) => c.blocks![0].elements;

test('LEGACY_ARCH has the revision-1 mobile look', () => {
  assert.deepStrictEqual(LEGACY_ARCH, {
    width: 150,
    height: 200,
    borderWidthPx: 3,
    borderColor: '#C9A84C40',
    shadow: 'soft',
    bgColor: '#C9A84C14',
    flowMarginBottomPx: 32,
  });
});

test('free photoFrame becomes the legacy arch, centered on its old box', () => {
  const out = upgradeToRevision2(cfgWith([el({ kind: 'photoFrame', width: 240, x: 75, heightPx: 300, frameShape: 'square', fit: 'contain' })]), 'blocks');
  const p = first(out)[0];
  assert.strictEqual(out.renderRevision, 2);
  assert.strictEqual(p.width, 150);
  assert.strictEqual(p.x, 120);
  assert.strictEqual(p.heightPx, 200);
  assert.strictEqual(p.frameShape, 'arch');
  assert.strictEqual(p.borderWidthPx, 3);
  assert.strictEqual(p.borderColor, '#C9A84C40');
  assert.strictEqual(p.shadow, 'soft');
  assert.strictEqual(p.bgColor, '#C9A84C14');
  assert.strictEqual(p.fit, 'cover');
});

test('flow photoFrame gets 32 extra bottom margin and keeps x', () => {
  const out = upgradeToRevision2(cfgWith([el({ kind: 'photoFrame', positionMode: 'flow', width: 240, x: 5, marginBottomPx: 10 })]), 'blocks');
  const p = first(out)[0];
  assert.strictEqual(p.marginBottomPx, 42);
  assert.strictEqual(p.x, 5);
  assert.strictEqual(p.width, 150);
});

test('flow photoFrame without marginBottomPx starts from 0', () => {
  const out = upgradeToRevision2(cfgWith([el({ kind: 'photoFrame', positionMode: 'flow' })]), 'blocks');
  assert.strictEqual(first(out)[0].marginBottomPx, 32);
});

test('sticky photoFrame is treated like flow: x untouched, 32 extra bottom margin', () => {
  const out = upgradeToRevision2(cfgWith([el({ kind: 'photoFrame', positionMode: 'sticky', width: 200, x: 10, marginBottomPx: 8 })]), 'blocks');
  const p = first(out)[0];
  assert.strictEqual(p.x, 10);
  assert.strictEqual(p.marginBottomPx, 40);
  assert.strictEqual(p.width, 150);
});

test('blocks source switches motion and effects off', () => {
  const out = upgradeToRevision2(cfgWith([el({ enterTrigger: 'open', textEffect: 'neon', animation: 'float-slow' })]), 'blocks');
  const t = first(out)[0];
  assert.strictEqual(t.enterTrigger, 'off');
  assert.strictEqual(t.animation, 'none');
  assert.strictEqual(t.textEffect, 'none');
});

test('legacy source keeps values and fills a missing enterTrigger with off', () => {
  const out = upgradeToRevision2(
    cfgWith([el({ id: 'a', animation: 'float-slow', enterTrigger: 'open' }), el({ id: 'b', animation: 'float-slow' })]),
    'legacy',
  );
  const [a, b] = first(out);
  assert.strictEqual(a.animation, 'float-slow');
  assert.strictEqual(a.enterTrigger, 'open');
  assert.strictEqual(b.animation, 'float-slow');
  assert.strictEqual(b.enterTrigger, 'off');
});

test('non-photo elements keep their geometry', () => {
  const out = upgradeToRevision2(cfgWith([el({ x: 7, width: 333, heightPx: 50 })]), 'blocks');
  const t = first(out)[0];
  assert.strictEqual(t.x, 7);
  assert.strictEqual(t.width, 333);
  assert.strictEqual(t.heightPx, 50);
});

test('revision 2 is returned by reference', () => {
  const cfg = cfgWith([el({ kind: 'photoFrame' })], 2);
  assert.strictEqual(upgradeToRevision2(cfg, 'blocks'), cfg);
});

test('does not mutate its input', () => {
  const cfg = cfgWith([el({ kind: 'photoFrame', width: 240, x: 75, enterTrigger: 'open' })]);
  const before = JSON.stringify(cfg);
  const out = upgradeToRevision2(cfg, 'blocks');
  assert.strictEqual(JSON.stringify(cfg), before);
  assert.notStrictEqual(out, cfg);
});

test('photoFrame narrower than 150 keeps x (old arch overflowed right)', () => {
  const p = first(upgradeToRevision2(cfgWith([el({ kind: 'photoFrame', width: 100, x: 40 })]), 'blocks'))[0];
  assert.strictEqual(p.x, 40);
  assert.strictEqual(p.width, 150);
});

function withLayout(layout: TemplateConfigV1['layout']): CanvasElement {
  const cfg = { ...cfgWith([el({ kind: 'photoFrame', width: 240, x: 75 })]), layout } as TemplateConfigV1;
  return first(upgradeToRevision2(cfg, 'blocks'))[0];
}

test('layout.photoFrame circle maps to a 75px pill radius', () => {
  const p = withLayout({ photoFrame: 'circle' });
  assert.strictEqual(p.frameShape, 'rounded');
  assert.strictEqual(p.cornerRadiusPx, 75);
});

test('layout.photoFrame oval maps to circle (50%)', () => {
  assert.strictEqual(withLayout({ photoFrame: 'oval' }).frameShape, 'circle');
});

test('layout.photoFrame rounded uses the cornerRadius-derived radius', () => {
  const dflt = withLayout({ photoFrame: 'rounded' });
  assert.strictEqual(dflt.frameShape, 'rounded');
  assert.strictEqual(dflt.cornerRadiusPx, 14);
  assert.strictEqual(withLayout({ photoFrame: 'rounded', cornerRadius: 'sharp' }).cornerRadiusPx, 4);
  assert.strictEqual(withLayout({ photoFrame: 'rounded', cornerRadius: 'rounded' }).cornerRadiusPx, 24);
});

test('layout.photoFrame arch or absent stays arch', () => {
  assert.strictEqual(withLayout({ photoFrame: 'arch' }).frameShape, 'arch');
  assert.strictEqual(withLayout(undefined).frameShape, 'arch');
});

function blockCfg(elements: CanvasElement[], height: { mode: 'auto' | 'screen' | 'fixed'; px?: number }): TemplateConfigV1 {
  const c = cfgWith(elements);
  c.blocks![0].height = height;
  return c;
}

test('free-only auto block keeps its height via minPx: photo y120 heightPx 260 -> auto, minPx 380', () => {
  const cfg = blockCfg([el({ kind: 'photoFrame', y: 120, heightPx: 260, width: 150 })], { mode: 'auto' });
  const out = upgradeToRevision2(cfg, 'blocks');
  assert.deepStrictEqual(out.blocks![0].height, { mode: 'auto', minPx: 380 });
  out.blocks![0].kind = 'cover';
  assert.strictEqual(validateEditorState({ name: 'T', config: out }).errors.find((e) => e.field === 'blocks'), undefined);
});

test('real shape: flow text plus free photo y120 heightPx 260 -> auto, minPx 380', () => {
  const cfg = blockCfg(
    [el({ id: 'f', positionMode: 'flow' }), el({ id: 'p', kind: 'photoFrame', y: 120, heightPx: 260, width: 150 })],
    { mode: 'auto' },
  );
  assert.deepStrictEqual(upgradeToRevision2(cfg, 'blocks').blocks![0].height, { mode: 'auto', minPx: 380 });
});

test('block that would grow (photo without heightPx) is left alone', () => {
  const cfg = blockCfg([el({ kind: 'photoFrame', y: 100, width: 150 })], { mode: 'auto' });
  assert.deepStrictEqual(upgradeToRevision2(cfg, 'blocks').blocks![0].height, { mode: 'auto' });
});

test('auto block stays unchanged when the photo is not the lowest element', () => {
  const cfg = blockCfg(
    [el({ id: 'p', kind: 'photoFrame', y: 0, heightPx: 260, width: 150 }), el({ id: 't', y: 600, heightPx: 40 })],
    { mode: 'auto' },
  );
  assert.deepStrictEqual(upgradeToRevision2(cfg, 'blocks').blocks![0].height, { mode: 'auto' });
});

test('screen and fixed blocks are untouched', () => {
  for (const h of [{ mode: 'screen' as const }, { mode: 'fixed' as const, px: 500 }]) {
    const cfg = blockCfg([el({ kind: 'photoFrame', y: 120, heightPx: 260, width: 150 })], h);
    assert.deepStrictEqual(upgradeToRevision2(cfg, 'blocks').blocks![0].height, h);
  }
});

test('auto block minPx is clamped to 2400', () => {
  const cfg = blockCfg([el({ kind: 'photoFrame', y: 2500, heightPx: 300, width: 150 })], { mode: 'auto' });
  assert.deepStrictEqual(upgradeToRevision2(cfg, 'blocks').blocks![0].height, { mode: 'auto', minPx: 2400 });
});

test('element without positionMode counts as free for the auto height', () => {
  const noMode = el({ kind: 'photoFrame', y: 120, heightPx: 260, width: 150 });
  delete (noMode as { positionMode?: string }).positionMode;
  const out = upgradeToRevision2(blockCfg([noMode], { mode: 'auto' }), 'blocks');
  assert.deepStrictEqual(out.blocks![0].height, { mode: 'auto', minPx: 380 });
});
