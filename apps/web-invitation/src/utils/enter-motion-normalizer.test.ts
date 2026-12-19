import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from './config-normalizer';

const theme = {
  primaryColor: '#111827',
  secondaryColor: '#4b5563',
  backgroundColor: '#f9fafb',
  textColor: '#111827',
};

const blocksWith = (elExtra: Record<string, unknown>) => ({
  version: 1,
  theme,
  typography: { headingFont: 'INTER', bodyFont: 'INTER' },
  sections: [{ id: 'eventDetails', enabled: true, order: 1, variant: 'default' }],
  layoutMode: 'blocks',
  blocks: [
    {
      id: 'blk_1',
      kind: 'cover',
      label: 'Sampul',
      height: { mode: 'screen' },
      elements: [{ id: 'el_1', kind: 'text', label: 'Teks', scope: 'page', positionMode: 'free', x: 10, y: 10, width: 200, zIndex: 1, opacity: 1, ...elExtra }],
    },
  ],
});

describe('enterDurationSec & enterDistancePx normalization', () => {
  it('blocks[].elements[] defaults, clamps, and preserves valid values', () => {
    const def = normalizeConfig(blocksWith({})).blocks![0].elements[0];
    assert.strictEqual(def.enterDurationSec, 0.8);
    assert.strictEqual(def.enterDistancePx, 24);

    const bad = normalizeConfig(blocksWith({ enterDurationSec: 'bad', enterDistancePx: Number.NaN })).blocks![0].elements[0];
    assert.strictEqual(bad.enterDurationSec, 0.8);
    assert.strictEqual(bad.enterDistancePx, 24);

    const low = normalizeConfig(blocksWith({ enterDurationSec: 0.05, enterDistancePx: -12 })).blocks![0].elements[0];
    assert.strictEqual(low.enterDurationSec, 0.2);
    assert.strictEqual(low.enterDistancePx, 0);

    const high = normalizeConfig(blocksWith({ enterDurationSec: 9, enterDistancePx: 500 })).blocks![0].elements[0];
    assert.strictEqual(high.enterDurationSec, 3);
    assert.strictEqual(high.enterDistancePx, 120);

    const valid = normalizeConfig(blocksWith({ enterDurationSec: 1.5, enterDistancePx: 48 })).blocks![0].elements[0];
    assert.strictEqual(valid.enterDurationSec, 1.5);
    assert.strictEqual(valid.enterDistancePx, 48);
  });

  it('animatedLayers[] defaults, clamps, and preserves valid values', () => {
    const make = (extra: Record<string, unknown>) =>
      normalizeConfig({
        version: 1,
        animatedLayers: [{ id: 'o1', assetOrder: 0, x: 10, y: 10, width: 30, zIndex: 1, opacity: 1, ...extra }],
      }).animatedLayers![0];

    const def = make({});
    assert.strictEqual(def.enterDurationSec, 0.8);
    assert.strictEqual(def.enterDistancePx, 24);

    const bad = make({ enterDurationSec: 'x', enterDistancePx: Number.NaN });
    assert.strictEqual(bad.enterDurationSec, 0.8);
    assert.strictEqual(bad.enterDistancePx, 24);

    const low = make({ enterDurationSec: -1, enterDistancePx: -5 });
    assert.strictEqual(low.enterDurationSec, 0.2);
    assert.strictEqual(low.enterDistancePx, 0);

    const high = make({ enterDurationSec: 10, enterDistancePx: 250 });
    assert.strictEqual(high.enterDurationSec, 3);
    assert.strictEqual(high.enterDistancePx, 120);

    const valid = make({ enterDurationSec: 2.2, enterDistancePx: 64 });
    assert.strictEqual(valid.enterDurationSec, 2.2);
    assert.strictEqual(valid.enterDistancePx, 64);
  });

  it('legacy canvasElements[] defaults, clamps, and preserves valid values', () => {
    const make = (extra: Record<string, unknown>) =>
      normalizeConfig({
        version: 1,
        canvasElements: [{ id: 'c1', kind: 'text', ...extra }],
      }).canvasElements![0];

    const def = make({});
    assert.strictEqual(def.enterDurationSec, 0.8);
    assert.strictEqual(def.enterDistancePx, 24);

    const bad = make({ enterDurationSec: 'x', enterDistancePx: Number.NaN });
    assert.strictEqual(bad.enterDurationSec, 0.8);
    assert.strictEqual(bad.enterDistancePx, 24);

    const low = make({ enterDurationSec: 0, enterDistancePx: -1 });
    assert.strictEqual(low.enterDurationSec, 0.2);
    assert.strictEqual(low.enterDistancePx, 0);

    const high = make({ enterDurationSec: 4, enterDistancePx: 200 });
    assert.strictEqual(high.enterDurationSec, 3);
    assert.strictEqual(high.enterDistancePx, 120);

    const valid = make({ enterDurationSec: 1.2, enterDistancePx: 36 });
    assert.strictEqual(valid.enterDurationSec, 1.2);
    assert.strictEqual(valid.enterDistancePx, 36);
  });
});
