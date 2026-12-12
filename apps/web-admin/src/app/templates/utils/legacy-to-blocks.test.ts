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

  const pageEl = (id: string, extra: object = {}) => ({
    id, kind: 'text' as const, label: id, scope: 'page' as const, positionMode: 'free' as const,
    x: 50, y: 30, width: 70, zIndex: 1, opacity: 1, ...extra,
  });

  it('hero disabled drops page elements and emits no Pembuka block', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.sections = legacy.sections.map((s) => (s.id === 'hero' ? { ...s, enabled: false } : s));
    legacy.canvasElements = [pageEl('p1')];
    const out = legacyConfigToBlocks(legacy);
    assert.ok(!out.blocks!.some((b) => b.kind === 'custom'));
    assert.deepEqual(validateBlocks(out), []);
  });

  it('clamps 50 page elements to 40 in Pembuka', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.canvasElements = Array.from({ length: 50 }, (_, n) => pageEl(`p${n}`));
    const out = legacyConfigToBlocks(legacy);
    assert.equal(out.blocks!.find((b) => b.kind === 'custom')!.elements.length, 40);
    assert.deepEqual(validateBlocks(out), []);
  });

  it('duplicate section ids emit one block', () => {
    const legacy = createPresetConfig('classic-elegance');
    const gallery = legacy.sections.find((s) => s.id === 'gallery')!;
    legacy.sections = [...legacy.sections, { ...gallery, order: 99 }];
    const out = legacyConfigToBlocks(legacy);
    assert.equal(out.blocks!.filter((b) => b.kind === 'gallery').length, 1);
    assert.deepEqual(validateBlocks(out), []);
  });

  it('default legacy cover gets the dark legacy gradient, not none', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.backgroundMedia = { type: 'color', scope: 'cover' };
    const out = legacyConfigToBlocks(legacy);
    const bg = out.blocks![0].background!;
    assert.equal(bg.type, 'gradient');
    assert.equal(bg.gradient!.from, '#1a1208');
    assert.equal(bg.gradient!.to, '#3d2a10');
    assert.equal(bg.gradient!.angle, 160);
    assert.equal(bg.color, '#1a1208');
    assert.deepEqual(validateBlocks(out), []);
  });

  it('absent backgroundMedia keeps the template image path (none + scrim)', () => {
    const legacy = createPresetConfig('classic-elegance');
    delete legacy.backgroundMedia;
    const bg = legacyConfigToBlocks(legacy).blocks![0].background!;
    assert.equal(bg.type, 'none');
    assert.equal(bg.overlay!.direction, 'even');
  });

  it('color backgroundMedia gets the dark gradient', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.backgroundMedia = { type: 'color', scope: 'cover' };
    assert.equal(legacyConfigToBlocks(legacy).blocks![0].background!.type, 'gradient');
  });

  it('video backgroundMedia falls back to the dark gradient', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.backgroundMedia = { type: 'video', scope: 'cover' };
    assert.equal(legacyConfigToBlocks(legacy).blocks![0].background!.type, 'gradient');
  });

  it('cover image backgroundMedia keeps the template image with a scrim overlay', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.backgroundMedia = { type: 'image', scope: 'cover' };
    legacy.layout = { ...(legacy.layout ?? {}), bgOverlayTone: 'dark', bgOverlayOpacity: 0.4 } as typeof legacy.layout;
    const out = legacyConfigToBlocks(legacy);
    const bg = out.blocks![0].background!;
    // type 'none' lets the renderer draw the template background asset (fallbackCoverImage).
    assert.equal(bg.type, 'none');
    assert.deepEqual(bg.overlay, { direction: 'even', color: '#0a0f16', opacity: 0.4, reach: 100 });
    assert.deepEqual(validateBlocks(out), []);
  });

  it('page-scope rsvp widget does not duplicate the rsvp section widget', () => {
    const legacy = createPresetConfig('classic-elegance');
    legacy.canvasElements = [pageEl('w1', { kind: 'widget', widgetKey: 'rsvp' })];
    const out = legacyConfigToBlocks(legacy);
    const n = out.blocks!.flatMap((b) => b.elements).filter((e) => e.widgetKey === 'rsvp').length;
    assert.equal(n, 1);
    assert.deepEqual(validateBlocks(out), []);
  });
});
