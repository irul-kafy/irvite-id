import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPresetConfig, getPresetIds } from './template-studio-model';
import { isBlocksConfig, legacyConfigToBlocks } from './legacy-to-blocks';
import { validateBlocks } from './studio-blocks';

const KIND_BY_SECTION: Record<string, string> = {
  hero: 'custom',
  greeting: 'greeting',
  eventDetails: 'eventDetails',
  countdown: 'countdown',
  gallery: 'gallery',
  location: 'location',
  rsvp: 'rsvp',
  guestQr: 'guestQr',
  closing: 'closing',
};

function expectedKinds(config: ReturnType<typeof createPresetConfig>): string[] {
  const kinds = ['cover'];
  const sections = [...config.sections].filter((s) => s.enabled).sort((a, b) => a.order - b.order);
  for (const s of sections) {
    if (s.id === 'closing') kinds.push('gift', 'wishes');
    kinds.push(KIND_BY_SECTION[s.id]);
  }
  if (!sections.some((s) => s.id === 'closing')) kinds.push('gift', 'wishes');
  return kinds;
}

describe('legacyConfigToBlocks', () => {
  for (const id of getPresetIds()) {
    describe(`preset ${id}`, () => {
      const legacy = createPresetConfig(id);
      const out = legacyConfigToBlocks(legacy);

      it('passes validateBlocks', () => {
        assert.equal(out.layoutMode, 'blocks');
        assert.deepEqual(validateBlocks(out), []);
      });

      it('block kinds follow enabled section order plus gift/wishes', () => {
        assert.deepEqual(out.blocks!.map((b) => b.kind), expectedKinds(legacy));
      });

      it('cover keeps bindings and open button anchored bottom', () => {
        const cover = out.blocks![0];
        const bindings = cover.elements.map((e) => e.bindingKey);
        for (const k of ['coupleTitle', 'eventDate', 'guestName']) assert.ok(bindings.includes(k as never));
        const btn = cover.elements.find((e) => e.buttonAction === 'open-cover');
        assert.ok(btn);
        assert.equal(btn!.anchorY, 'bottom');
        assert.equal(btn!.positionMode, 'free');
        assert.equal(cover.height.mode, 'screen');
      });

      it('preserves legacy sections and is idempotent', () => {
        assert.deepEqual(out.sections, legacy.sections);
        assert.deepEqual(legacyConfigToBlocks(out), out);
        assert.equal(isBlocksConfig(out), true);
        assert.equal(isBlocksConfig(legacy), false);
      });
    });
  }

  it('disabled gallery yields no gallery block', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.sections = legacy.sections.map((s) => (s.id === 'gallery' ? { ...s, enabled: false } : s));
    const out = legacyConfigToBlocks(legacy);
    assert.ok(!out.blocks!.some((b) => b.kind === 'gallery'));
    assert.deepEqual(validateBlocks(out), []);
  });

  it('disabled eventDetails still emits a visible eventDetails block', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.sections = legacy.sections.map((s) => (s.id === 'eventDetails' ? { ...s, enabled: false } : s));
    const out = legacyConfigToBlocks(legacy);
    assert.ok(out.blocks!.some((b) => b.kind === 'eventDetails' && !b.hidden));
    assert.deepEqual(validateBlocks(out), []);
  });

  it('no enabled closing appends gift and wishes at end', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.sections = legacy.sections.map((s) => (s.id === 'closing' ? { ...s, enabled: false } : s));
    const kinds = legacyConfigToBlocks(legacy).blocks!.map((b) => b.kind);
    assert.deepEqual(kinds.slice(-2), ['gift', 'wishes']);
  });

  it('converts center-percent cover element to top-left px', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.canvasElements = [
      { id: 'el_c', kind: 'text', label: 'c', scope: 'cover', positionMode: 'free', x: 50, y: 50, width: 80, zIndex: 1, opacity: 1 },
      { id: 'el_p', kind: 'text', label: 'p', scope: 'page', positionMode: 'free', x: 50, y: 30, width: 70, zIndex: 1, opacity: 1 },
    ];
    const out = legacyConfigToBlocks(legacy);
    const el = out.blocks![0].elements.find((e) => e.id === 'el_c')!;
    assert.equal(el.width, 312);
    assert.equal(el.x, 39);
    assert.equal(el.y, 392);
    assert.equal(el.anchorY, 'center');
    const flow = out.blocks!.find((b) => b.kind === 'custom')!.elements.find((e) => e.id === 'el_p')!;
    assert.deepEqual([flow.x, flow.y, flow.width, flow.positionMode], [0, 0, 390, 'flow']);
  });
});
