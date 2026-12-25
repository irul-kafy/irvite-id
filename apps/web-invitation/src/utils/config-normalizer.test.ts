/* eslint-disable @typescript-eslint/no-explicit-any */
import test from 'node:test';
import assert from 'node:assert';
import { normalizeConfig, isHexColorWithAlpha, normalizeInteraction, popupBlockIds } from './config-normalizer';
import type { StudioBlock } from '../preview/preview-types';

test('normalizeConfig', async (t) => {
  await t.test('renderRevision defaults to 1 and keeps 2', () => {
    assert.strictEqual(normalizeConfig({ version: 1 }).renderRevision, 1);
    assert.strictEqual(normalizeConfig({ version: 1, renderRevision: 2 }).renderRevision, 2);
    assert.strictEqual(normalizeConfig({ version: 1, renderRevision: 7 }).renderRevision, 1);
  });

  await t.test('non-finite or unsafe orders cannot stall normalization', () => {
    const config = normalizeConfig({ sections: [
      { id: 'hero', order: Infinity },
      { id: 'gallery', order: Infinity },
      { id: 'rsvp', order: Number.MAX_VALUE },
      { id: 'closing', order: NaN },
    ] });
    assert.strictEqual(config.sections.length, 9);
    assert.ok(config.sections.every((section) => Number.isSafeInteger(section.order)));
    assert.strictEqual(new Set(config.sections.map((section) => section.order)).size, 9);
  });
  await t.test('no config looks the same as an empty version 1 config (design copies store the latter)', () => {
    assert.deepStrictEqual(normalizeConfig({ version: 1 }), normalizeConfig(null));
  });

  await t.test('should return default v1 config for null', () => {
    const config = normalizeConfig(null);
    assert.strictEqual(config.version, 1);
    assert.strictEqual(config.theme.backgroundColor, '#f9fafb');
    assert.strictEqual(config.sections.length, 9);
    assert.strictEqual(config.sections[0].id, 'hero');
  });

  await t.test('should patch legacy color to backgroundColor', () => {
    const config = normalizeConfig({ color: '#ff0000' });
    assert.strictEqual(config.version, 1);
    assert.strictEqual(config.theme.backgroundColor, '#ff0000');
  });

  await t.test('should handle malformed persisted config defensively', () => {
    const config = normalizeConfig({
      version: 1,
      theme: { primaryColor: 'invalid-color' }, // Should fallback
      typography: { headingFont: 'UNKNOWN' }, // Should fallback
      sections: [
        { id: 'hero', enabled: true, order: 10 },
        { id: 'hero', enabled: false, order: 20 }, // duplicate
        { id: 'unknown-section', enabled: true, order: 5 }, // invalid
      ],
    });

    assert.strictEqual(config.theme.primaryColor, '#111827'); // Default fallback
    assert.strictEqual(config.typography.headingFont, 'INTER'); // Default fallback
    assert.strictEqual(config.sections.length, 9); // All 9 sections present

    const heroes = config.sections.filter((s: any) => s.id === 'hero');
    assert.strictEqual(heroes.length, 1); // Duplicate stripped

    const eventDetails = config.sections.find((s: any) => s.id === 'eventDetails');
    assert.ok(eventDetails);
    assert.strictEqual(eventDetails?.enabled, true); // Enforced
  });
  await t.test('legacy config output is unchanged (snapshot)', () => {
    const input = {
      version: 1,
      theme: { primaryColor: '#1c1917', secondaryColor: '#78716c', backgroundColor: '#fafaf9', textColor: '#1c1917' },
      typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
      sections: [
        { id: 'hero', enabled: true, order: 1 },
        { id: 'eventDetails', enabled: true, order: 2 },
        { id: 'rsvp', enabled: false, order: 3 },
      ],
      layout: { coverStyle: 'arch', bgOverlayOpacity: 9 },
      entrance: { speed: 'elegant' },
      canvasElements: [
        { id: 't1', kind: 'text', text: 'Hi', x: 50, y: 30, width: 60, bindingKey: 'coupleTitle', color: '#ff0000' },
        { id: 'w1', kind: 'widget', widgetKey: 'rsvpQr' },
      ],
      sampleData: { partnerOneName: 'A' },
    };
    const base = { label: 'Elemen', scope: 'cover', positionMode: 'free', x: 50, y: 30, width: 60, zIndex: 5, opacity: 1, rotation: 0, flipX: false, flipY: false, hidden: false, locked: false, buttonAction: 'none', fontFamily: 'body', fontSizePx: 16, fontWeight: 'normal', fontStyle: 'normal', textAlign: 'center', textEffect: 'none', frameShape: 'none', shadow: 'none', enterTrigger: 'open', enterEffect: 'fadeIn', enterDelaySec: 0, enterDurationSec: 0.8, enterDistancePx: 24, animation: 'none', durationSec: 6 };
    const expected = {
      version: 1,
      theme: { primaryColor: '#1c1917', secondaryColor: '#78716c', backgroundColor: '#fafaf9', textColor: '#1c1917' },
      typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
      sections: [
        { id: 'hero', enabled: true, order: 1, variant: 'default' },
        { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
        { id: 'rsvp', enabled: false, order: 3, variant: 'default' },
        { id: 'greeting', enabled: false, order: 4, variant: 'default' },
        { id: 'countdown', enabled: false, order: 5, variant: 'default' },
        { id: 'gallery', enabled: false, order: 6, variant: 'default' },
        { id: 'location', enabled: false, order: 7, variant: 'default' },
        { id: 'guestQr', enabled: false, order: 8, variant: 'default' },
        { id: 'closing', enabled: false, order: 9, variant: 'default' },
      ],
      layout: { coverStyle: 'arch', cardStyle: 'solid', cornerRadius: 'soft', photoFrame: 'arch', galleryStyle: 'grid', sectionDivider: 'diamond', bgOverlayTone: 'dark', bgOverlayOpacity: 0.85, navbarStyle: 'floating-pill' },
      entrance: { coverTransition: 'slide-up', sectionReveal: 'fade-up', speed: 'elegant' },
      canvasElements: [
        { id: 't1', kind: 'text', ...base, text: 'Hi', bindingKey: 'coupleTitle', color: '#ff0000' },
        { id: 'w1', kind: 'widget', ...base, bindingKey: 'none', widgetKey: 'rsvpQr' },
      ],
      sampleData: { partnerOneName: 'A' },
    };
    const out: any = normalizeConfig(input);
    assert.strictEqual(out.layoutMode, 'legacy');
    assert.strictEqual(out.blocks, undefined);
    assert.strictEqual(out.renderRevision, 1);
    delete out.layoutMode;
    delete out.renderRevision;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(out)), expected);
  });

  await t.test('layoutMode blocks without a blocks array stays legacy', () => {
    assert.strictEqual(normalizeConfig({ version: 1, layoutMode: 'blocks' }).layoutMode, 'legacy');
    assert.strictEqual(normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: 'x' }).layoutMode, 'legacy');
    assert.strictEqual(normalizeConfig({ version: 1, blocks: [] }).layoutMode, 'legacy');
  });

  await t.test('blocks config is normalized with defaults', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        { id: 'b0', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, background: { type: 'color', color: '#112233' }, elements: [
          { id: 'e1', kind: 'text', text: 'Halo', x: 10, y: 20, width: 200 },
        ] },
        { id: 'b1', kind: 'eventDetails', label: 'Detail', hidden: true, height: { mode: 'fixed', px: 5 }, elements: [] },
      ],
    });
    assert.strictEqual(c.layoutMode, 'blocks');
    assert.strictEqual(c.blocks.length, 2);
    const cover = c.blocks[0];
    assert.deepStrictEqual(cover.height, { mode: 'screen' });
    assert.strictEqual(cover.hidden, false);
    assert.deepStrictEqual(cover.background, { type: 'color', color: '#112233' });
    const el = cover.elements[0];
    assert.strictEqual(el.positionMode, 'free');
    assert.strictEqual(el.anchorY, 'top');
    assert.strictEqual(el.marginTopPx, 0);
    assert.strictEqual(el.marginBottomPx, 0);
    assert.strictEqual(el.opacity, 1);
    assert.strictEqual(el.zIndex, 1);
    assert.strictEqual(el.rotation, 0);
    assert.strictEqual(el.text, 'Halo');
    assert.deepStrictEqual(c.blocks[1].height, { mode: 'fixed', px: 120 });
    assert.strictEqual(c.blocks[1].hidden, false); // eventDetails is never hidden
  });

  await t.test('rev 2 keeps a hidden eventDetails block hidden', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      blocks: [
        { id: 'b0', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
        { id: 'b1', kind: 'eventDetails', label: 'Detail', hidden: true, height: { mode: 'fixed', px: 5 }, elements: [] },
      ],
    });
    assert.strictEqual(c.blocks[1].hidden, true);
    assert.strictEqual(c.blocks[0].hidden, false);
  });

  await t.test('rev 2 config without eventDetails block or widget', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      sections: [{ id: 'greeting', enabled: true, order: 1, variant: 'default' }],
      blocks: [
        { id: 'b0', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
        { id: 'b1', kind: 'custom', label: 'X', height: { mode: 'auto' }, elements: [{ id: 'w', kind: 'widget', widgetKey: 'countdown', positionMode: 'flow' }] },
      ],
    });
    assert.strictEqual(c.blocks.length, 2);
    assert.ok(!c.blocks.some((b: any) => b.kind === 'eventDetails'));
    assert.ok(!c.blocks.some((b: any) => b.elements.some((e: any) => e.widgetKey === 'eventDetails')));
  });

  await t.test('500 blocks are sliced to 16 and elements capped', () => {
    const blocks: any[] = [{ id: 'c', kind: 'cover', label: 'c', height: { mode: 'screen' }, elements: [] }];
    for (let i = 0; i < 499; i++) {
      blocks.push({ id: `b${i}`, kind: 'custom', label: 'x', height: { mode: 'auto' }, elements: Array.from({ length: 100 }, (_, j) => ({ id: `e${i}_${j}`, kind: 'divider' })) });
    }
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks });
    assert.strictEqual(c.blocks.length, 16);
    assert.ok(c.blocks.every((b: any) => b.elements.length <= 40));
    const total = c.blocks.reduce((n: number, b: any) => n + b.elements.length, 0);
    assert.strictEqual(total, 240);
  });

  await t.test('hostile colors are dropped, unknown element kinds dropped', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [{ id: 'c', kind: 'cover', label: 'c', height: { mode: 'screen' },
        background: { type: 'color', color: 'javascript:alert(1)' },
        elements: [
          { id: 'e1', kind: 'script', text: 'x' },
          { id: 'e2', kind: 'text', color: 'javascript:alert(1)', bgColor: 'red', fillColor: 'url(x)' },
        ] }],
    });
    assert.strictEqual(c.blocks[0].background, undefined);
    assert.strictEqual(c.blocks[0].elements.length, 1);
    assert.strictEqual(c.blocks[0].elements[0].id, 'e2');
    assert.strictEqual(c.blocks[0].elements[0].color, undefined);
    assert.strictEqual(c.blocks[0].elements[0].bgColor, undefined);
    assert.strictEqual(c.blocks[0].elements[0].fillColor, undefined);
  });

  await t.test('unknown block kinds are dropped; missing cover is synthesized at 0', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [{ id: 'z', kind: 'evil', label: 'x', elements: [] }, { id: 'g', kind: 'greeting', label: 'Salam', elements: [] }],
    });
    assert.strictEqual(c.blocks.length, 2);
    assert.strictEqual(c.blocks[0].kind, 'cover');
    assert.deepStrictEqual(c.blocks[0].elements, []);
    assert.deepStrictEqual(c.blocks[0].height, { mode: 'screen' });
    assert.strictEqual(c.blocks[1].id, 'g');
  });

  await t.test('cover not first is moved first; extra covers dropped', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        { id: 'g', kind: 'greeting', label: 'Salam', elements: [] },
        { id: 'c1', kind: 'cover', label: 'c', elements: [] },
        { id: 'c2', kind: 'cover', label: 'c', elements: [] },
      ],
    });
    assert.deepStrictEqual(c.blocks.map((b: any) => b.id), ['c1', 'g']);
  });

  await t.test('duplicate widget keys after the first are dropped (rsvpQr == rsvp)', () => {
    const w = (id: string, widgetKey: string) => ({ id, kind: 'widget', widgetKey });
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        { id: 'c', kind: 'cover', label: 'c', elements: [w('a', 'rsvp'), w('b', 'rsvp'), w('c', 'rsvpQr'), w('d', 'gift')] },
        { id: 'r', kind: 'rsvp', label: 'r', elements: [w('e', 'rsvp'), w('f', 'gift')] },
      ],
    });
    assert.deepStrictEqual(c.blocks[0].elements.map((e: any) => e.id), ['a', 'd']);
    assert.deepStrictEqual(c.blocks[1].elements, []);
  });

  await t.test('numbers are clamped to ranges', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [{ id: 'c', kind: 'cover', label: 'c', height: { mode: 'fixed', px: 1e9 }, elements: [
        { id: 'e', kind: 'text', x: 1e9, y: -1e9, width: 1e9, opacity: 5, zIndex: 999, rotation: 1e6, marginTopPx: -4, heightPx: NaN, gradient: { from: '#000000', to: '#ffffff', angle: 9999 } },
        { id: 'f', kind: 'text', x: NaN, width: -3 },
      ] }],
    });
    const e = c.blocks[0].elements[0];
    assert.strictEqual(e.x, 2600);
    assert.strictEqual(e.y, -200);
    assert.strictEqual(e.width, 780);
    assert.strictEqual(e.opacity, 1);
    assert.strictEqual(e.zIndex, 30);
    assert.strictEqual(e.rotation, 180);
    assert.strictEqual(e.marginTopPx, 0);
    assert.strictEqual(e.heightPx, undefined);
    assert.deepStrictEqual(e.gradient, { from: '#000000', to: '#ffffff', angle: 360 });
    assert.strictEqual(c.blocks[0].height.px, 2400);
    assert.strictEqual(c.blocks[0].elements[1].width, 5);
    assert.ok(Number.isFinite(c.blocks[0].elements[1].x));
  });

  await t.test('background image/gradient/overlay normalized', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        { id: 'c', kind: 'cover', label: 'c', elements: [], background: { type: 'image', imageAssetOrder: 99, fit: 'cover', overlay: { direction: 'bottom', color: '#000000', opacity: 7, reach: 1 } } },
        { id: 'g', kind: 'greeting', label: 'g', elements: [], background: { type: 'gradient', gradient: { from: '#000000', to: 'bad', angle: 10 } } },
      ],
    });
    assert.deepStrictEqual(c.blocks[0].background, { type: 'image', imageAssetOrder: undefined, fit: 'cover', overlay: { direction: 'bottom', color: '#000000', opacity: 1, reach: 10 } });
    assert.strictEqual(c.blocks[1].background, undefined);
  });

  await t.test('element imageAssetOrder is an integer clamped to 0..23', () => {
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: [
      { id: 'c', kind: 'cover', label: 'c', elements: [
        { id: 'a', kind: 'photoFrame', imageAssetOrder: 2.6 },
        { id: 'b', kind: 'photoFrame', imageAssetOrder: 99 },
        { id: 'd', kind: 'photoFrame', imageAssetOrder: -4 },
        { id: 'e', kind: 'photoFrame', imageAssetOrder: 'x' },
        { id: 'f', kind: 'photoFrame' },
      ] },
      { id: 'd', kind: 'eventDetails', label: 'd', elements: [] },
    ] });
    assert.deepStrictEqual(c.blocks[0].elements.map((e: any) => e.imageAssetOrder), [3, 23, 0, undefined, undefined]);
  });

  await t.test('photo style fields are kept, clamped or dropped', () => {
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: [
      { id: 'c', kind: 'cover', label: 'c', elements: [
        { id: 'a', kind: 'photoFrame', frameShape: 'rounded', cornerRadiusPx: 24, borderWidthPx: 3, borderColor: '#C9A84C40', fit: 'contain', shadow: 'soft', bgColor: '#C9A84C14' },
        { id: 'b', kind: 'photoFrame', cornerRadiusPx: 999, borderWidthPx: -1, borderColor: 'red', fit: 'fill' },
        { id: 'd', kind: 'photoFrame', frameShape: 'square' },
      ] },
      { id: 'd', kind: 'eventDetails', label: 'd', elements: [] },
    ] });
    const [a, b, d] = c.blocks[0].elements;
    assert.strictEqual(a.frameShape, 'rounded');
    assert.strictEqual(a.cornerRadiusPx, 24);
    assert.strictEqual(a.borderWidthPx, 3);
    assert.strictEqual(a.borderColor, '#C9A84C40');
    assert.strictEqual(a.fit, 'contain');
    assert.strictEqual(a.shadow, 'soft');
    assert.strictEqual(a.bgColor, '#C9A84C14');
    assert.strictEqual(b.cornerRadiusPx, 200);
    assert.strictEqual(b.borderWidthPx, 0);
    assert.strictEqual(b.borderColor, undefined);
    assert.strictEqual(b.fit, undefined);
    assert.strictEqual(d.frameShape, 'square');
    assert.strictEqual(d.cornerRadiusPx, undefined);
    assert.strictEqual(d.borderWidthPx, undefined);
  });

  await t.test('focalX/focalY are clamped to 0..100 or left undefined', () => {
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: [
      { id: 'c', kind: 'cover', label: 'c', elements: [
        { id: 'a', kind: 'photoFrame', focalX: 130, focalY: -5 },
        { id: 'b', kind: 'photoFrame', focalX: 'x', focalY: 30 },
        { id: 'd', kind: 'photoFrame' },
      ] },
      { id: 'd', kind: 'eventDetails', label: 'd', elements: [] },
    ] });
    const [a, b, d] = c.blocks[0].elements;
    assert.strictEqual(a.focalX, 100);
    assert.strictEqual(a.focalY, 0);
    assert.strictEqual(b.focalX, undefined);
    assert.strictEqual(b.focalY, 30);
    assert.strictEqual(d.focalX, undefined);
    assert.strictEqual(d.focalY, undefined);
  });

  await t.test('gallery fields are validated, clamped or dropped', () => {
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: [
      { id: 'c', kind: 'cover', label: 'c', elements: [
        { id: 'a', kind: 'photoFrame', galleryLayout: 'grid3', galleryAspect: '16:9', galleryGapPx: 8, galleryRadiusPx: 12, galleryAutoplay: true, galleryIntervalSec: 6, galleryDots: false, galleryArrows: true, galleryShowTitle: true, galleryTitle: '  Galeri  ', sampleImageOrders: [3, 1] },
        { id: 'b', kind: 'photoFrame', galleryLayout: 'carousel', galleryAspect: '2:1', galleryGapPx: 99, galleryRadiusPx: 99, galleryIntervalSec: 0, galleryAutoplay: 'yes', galleryTitle: ' ' + 'x'.repeat(80), sampleImageOrders: [3, 3, 'x', 40, 1] },
        { id: 'd', kind: 'photoFrame' },
      ] },
      { id: 'd', kind: 'eventDetails', label: 'd', elements: [] },
    ] });
    const [a, b, d] = c.blocks[0].elements;
    assert.strictEqual(a.galleryLayout, 'grid3');
    assert.strictEqual(a.galleryAspect, '16:9');
    assert.strictEqual(a.galleryGapPx, 8);
    assert.strictEqual(a.galleryRadiusPx, 12);
    assert.strictEqual(a.galleryAutoplay, true);
    assert.strictEqual(a.galleryIntervalSec, 6);
    assert.strictEqual(a.galleryDots, false);
    assert.strictEqual(a.galleryArrows, true);
    assert.strictEqual(a.galleryShowTitle, true);
    assert.strictEqual(a.galleryTitle, 'Galeri');
    assert.deepStrictEqual(a.sampleImageOrders, [3, 1]);
    assert.strictEqual(b.galleryLayout, undefined);
    assert.strictEqual(b.galleryAspect, undefined);
    assert.strictEqual(b.galleryGapPx, 24);
    assert.strictEqual(b.galleryRadiusPx, 32);
    assert.strictEqual(b.galleryIntervalSec, 2);
    assert.strictEqual(b.galleryAutoplay, undefined);
    assert.strictEqual(b.galleryTitle?.length, 60);
    assert.deepStrictEqual(b.sampleImageOrders, [3, 1]);
    for (const key of ['galleryLayout', 'galleryAspect', 'galleryGapPx', 'galleryRadiusPx', 'galleryAutoplay', 'galleryIntervalSec', 'galleryDots', 'galleryArrows', 'galleryShowTitle', 'galleryTitle', 'sampleImageOrders']) {
      assert.strictEqual(d[key], undefined, key);
    }
  });

  await t.test('video fields are validated or dropped', () => {
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: [
      { id: 'c', kind: 'cover', label: 'c', background: { type: 'video', videoAssetOrder: 1, color: '#112233' }, elements: [
        { id: 'a', kind: 'video', videoAssetOrder: 2, videoMode: 'tap', videoFit: 'contain' },
        { id: 'b', kind: 'video', videoAssetOrder: 5, videoMode: 'loop', videoFit: 'fill' },
        { id: 'd', kind: 'photoFrame' },
      ] },
      { id: 'e', kind: 'eventDetails', label: 'e', background: { type: 'video', videoAssetOrder: 7 }, elements: [] },
    ] });
    const [a, b, d] = c.blocks[0].elements;
    assert.strictEqual(a.kind, 'video');
    assert.strictEqual(a.videoAssetOrder, 2);
    assert.strictEqual(a.videoMode, 'tap');
    assert.strictEqual(a.videoFit, 'contain');
    assert.strictEqual(b.kind, 'video');
    assert.strictEqual(b.videoAssetOrder, undefined);
    assert.strictEqual(b.videoMode, undefined);
    assert.strictEqual(b.videoFit, undefined);
    for (const key of ['videoAssetOrder', 'videoMode', 'videoFit']) assert.strictEqual(d[key], undefined, key);
    assert.deepStrictEqual(c.blocks[0].background, { type: 'video', videoAssetOrder: 1, color: '#112233' });
    assert.strictEqual(c.blocks[1].background.type, 'video');
    assert.strictEqual(c.blocks[1].background.videoAssetOrder, undefined);
  });

  await t.test('isHexColorWithAlpha accepts 6 or 8 digit hex only', () => {
    assert.strictEqual(isHexColorWithAlpha('#C9A84C'), true);
    assert.strictEqual(isHexColorWithAlpha('#C9A84C40'), true);
    assert.strictEqual(isHexColorWithAlpha('#C9A84'), false);
    assert.strictEqual(isHexColorWithAlpha('red'), false);
  });

  await t.test('strings truncated and hostile input never throws', () => {
    const c: any = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [{ id: 'c', kind: 'cover', label: 'L'.repeat(500), elements: [{ id: 'e', kind: 'text', text: 'T'.repeat(900), fallbackText: 'F'.repeat(900), label: 'x'.repeat(200) }] }],
    });
    assert.strictEqual(c.blocks[0].label.length, 80);
    assert.strictEqual(c.blocks[0].elements[0].text.length, 500);
    assert.strictEqual(c.blocks[0].elements[0].fallbackText.length, 500);
    assert.strictEqual(c.blocks[0].elements[0].label.length, 80);
    for (const junk of [[1, null, 'x', [], {}, { kind: 'cover', elements: 5 }, { kind: 'cover', elements: [null, 3, []], height: 4, background: 'x' }], 'x', 5]) {
      const n: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: junk });
      assert.ok(n.layoutMode === 'legacy' || n.blocks[0].kind === 'cover');
    }
  });

  await t.test('none background keeps its overlay and gradient background survives', () => {
    const c: any = normalizeConfig({ version: 1, layoutMode: 'blocks', blocks: [
      { id: 'c', kind: 'cover', label: 'c', height: { mode: 'screen' }, elements: [], background: { type: 'none', overlay: { direction: 'even', color: '#0a0f16', opacity: 0.4, reach: 100 } } },
      { id: 'd', kind: 'eventDetails', label: 'd', height: { mode: 'auto' }, elements: [], background: { type: 'none' } },
    ] });
    assert.deepStrictEqual(c.blocks[0].background, { type: 'none', overlay: { direction: 'even', color: '#0a0f16', opacity: 0.4, reach: 100 } });
    assert.deepStrictEqual(c.blocks[1].background, { type: 'none' });
  });

  await t.test('studio block shape type-checks against the mirrored types', () => {
    const sample: StudioBlock = {
      id: 'b', kind: 'cover', label: 'c', hidden: false, height: { mode: 'fixed', px: 300 },
      background: { type: 'image', imageAssetOrder: 0, fit: 'cover', overlay: { direction: 'bottom', color: '#000000', opacity: 0.5, reach: 50 } },
      elements: [{ id: 'e', kind: 'shape', label: 'l', scope: 'page', positionMode: 'free', x: 0, y: 0, width: 10, zIndex: 1, opacity: 1, anchorY: 'bottom', heightPx: 5, marginTopPx: 0, marginBottomPx: 0, stickyTopPx: 0, fallbackText: 'f', shapeKind: 'arch', fillColor: '#000000', gradient: { from: '#000000', to: '#ffffff', angle: 0 } }],
    };
    assert.strictEqual(sample.elements.length, 1);
  });
});

test('auto block height keeps a clamped minPx and omits it when absent', () => {
  const mk = (height: unknown) =>
    normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [
        { id: 'c', kind: 'cover', label: 'c', height: { mode: 'screen' }, elements: [] },
        { id: 'b', kind: 'custom', label: 'b', height, elements: [] },
      ],
    }).blocks![1].height;
  assert.deepStrictEqual(mk({ mode: 'auto', minPx: 380 }), { mode: 'auto', minPx: 380 });
  assert.deepStrictEqual(mk({ mode: 'auto', minPx: 50 }), { mode: 'auto', minPx: 120 });
  assert.deepStrictEqual(mk({ mode: 'auto', minPx: 99999 }), { mode: 'auto', minPx: 2400 });
  assert.deepStrictEqual(mk({ mode: 'auto' }), { mode: 'auto' });
  assert.deepStrictEqual(mk({ mode: 'fixed', px: 500, minPx: 300 }), { mode: 'fixed', px: 500 });
});

test('normalizeInteraction', async (t) => {
  await t.test('non-objects and unknown actions are dropped', () => {
    assert.strictEqual(normalizeInteraction(undefined, 'button'), undefined);
    assert.strictEqual(normalizeInteraction('x', 'button'), undefined);
    assert.strictEqual(normalizeInteraction([], 'button'), undefined);
    // Id references share the element/block id cap of 64 (M-7): longer ones can never match.
    assert.deepStrictEqual(normalizeInteraction({ action: 'jumpToBlock', blockId: 'b'.repeat(64) }, 'button'), {
      action: 'jumpToBlock',
      blockId: 'b'.repeat(64),
    });
    assert.strictEqual(normalizeInteraction({ action: 'jumpToBlock', blockId: 'b'.repeat(65) }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'openPopup', popupBlockId: 'p'.repeat(65) }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'toggleElements', targetIds: ['t'.repeat(65)] }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'hack' }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({}, 'button'), undefined);
  });
  await t.test('zoomPhoto only on photoFrame, nothing on widget', () => {
    assert.strictEqual(normalizeInteraction({ action: 'zoomPhoto' }, 'text'), undefined);
    assert.deepStrictEqual(normalizeInteraction({ action: 'zoomPhoto' }, 'photoFrame'), { action: 'zoomPhoto' });
    assert.strictEqual(normalizeInteraction({ action: 'openInvitation' }, 'widget'), undefined);
  });
  await t.test('never on video (its play button would nest inside the wrapper)', () => {
    assert.strictEqual(normalizeInteraction({ action: 'openInvitation' }, 'video'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'openLink', url: 'https://a.com' }, 'video'), undefined);
  });
  await t.test('openLink needs a safe https url', () => {
    assert.strictEqual(normalizeInteraction({ action: 'openLink', url: 'javascript:alert(1)' }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'openLink', url: 'http://a.com' }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'openLink', url: '//a.com' }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'openLink' }, 'button'), undefined);
    assert.deepStrictEqual(
      normalizeInteraction({ action: 'openLink', url: 'https://a.com/x' }, 'button'),
      { action: 'openLink', url: 'https://a.com/x' },
    );
  });
  await t.test('param validation per action', () => {
    assert.strictEqual(normalizeInteraction({ action: 'jumpToBlock', blockId: 'bad id!' }, 'button'), undefined);
    assert.deepStrictEqual(normalizeInteraction({ action: 'jumpToBlock', blockId: 'blk_1' }, 'button'), { action: 'jumpToBlock', blockId: 'blk_1' });
    assert.strictEqual(normalizeInteraction({ action: 'whatsapp', phone: 'abc' }, 'button'), undefined);
    assert.deepStrictEqual(
      normalizeInteraction({ action: 'whatsapp', phone: '+62 812-3456', message: 'Hai' }, 'button'),
      { action: 'whatsapp', phone: '+62 812-3456', message: 'Hai' },
    );
    assert.strictEqual(normalizeInteraction({ action: 'copyText', text: '' }, 'button'), undefined);
    assert.deepStrictEqual(normalizeInteraction({ action: 'copyText', text: 'a\nb 🎉' }, 'button'), { action: 'copyText', text: 'a\nb 🎉' });
    assert.deepStrictEqual(normalizeInteraction({ action: 'maps' }, 'button'), { action: 'maps' });
    assert.deepStrictEqual(normalizeInteraction({ action: 'addToCalendar' }, 'button'), { action: 'addToCalendar' });
  });
  await t.test('surrogate-safe truncation, whitespace-only and phone rules', () => {
    const emoji = 'x'.repeat(199) + '😀';
    assert.strictEqual(normalizeInteraction({ action: 'maps', query: emoji }, 'button')?.query, 'x'.repeat(199));
    const m = normalizeInteraction({ action: 'whatsapp', phone: '0812345678', message: 'x'.repeat(499) + '😀' }, 'button');
    assert.strictEqual(m?.message, 'x'.repeat(499));
    assert.strictEqual(normalizeInteraction({ action: 'copyText', text: '  \t\n' }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'maps', query: '   ' }, 'button')?.query, undefined);
    assert.strictEqual(normalizeInteraction({ action: 'whatsapp', phone: '(((12)))' }, 'button'), undefined);
    assert.strictEqual(normalizeInteraction(null, 'button'), undefined);
    assert.strictEqual(normalizeInteraction(5, 'button'), undefined);
    assert.strictEqual(normalizeInteraction([], 'button'), undefined);
    assert.strictEqual(normalizeInteraction({ action: 'openLink', url: 'https://a.com/\tx' }, 'button'), undefined);
  });
  await t.test('truncates long strings and keeps valid press fields', () => {
    const r = normalizeInteraction({ action: 'copyText', text: 'x'.repeat(900), press: 'shrink', pressEffect: 'pulse' }, 'button');
    assert.strictEqual(r?.text?.length, 500);
    assert.strictEqual(r?.press, 'shrink');
    assert.strictEqual(r?.pressEffect, 'pulse');
    const q = normalizeInteraction({ action: 'maps', query: 'q'.repeat(300), press: 'bogus', pressEffect: 'bogus' }, 'button');
    assert.strictEqual(q?.query?.length, 200);
    assert.strictEqual(q?.press, undefined);
    assert.strictEqual(q?.pressEffect, undefined);
  });
  await t.test('block elements carry the normalized interaction, widgets never', () => {
    const config = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      blocks: [{ id: 'b1', kind: 'custom', label: 'b', height: { mode: 'auto' }, elements: [
        { id: 'e1', kind: 'button', interaction: { action: 'maps', query: 'Bandung' } },
        { id: 'e2', kind: 'widget', widgetKey: 'rsvp', interaction: { action: 'maps' } },
      ] }],
    });
    const els = (config.blocks as any)?.find((b: any) => b.id === 'b1')?.elements ?? [];
    assert.deepStrictEqual(els.find((e: any) => e.id === 'e1')?.interaction, { action: 'maps', query: 'Bandung' });
    assert.strictEqual(els.find((e: any) => e.id === 'e2')?.interaction, undefined);
  });
});

test('Fase D2 normalizer: popup blocks, startHidden, openPopup, toggleElements', async (t) => {
  const cfg = (blocks: unknown[], renderRevision: 1 | 2 = 2) =>
    normalizeConfig({ version: 1, renderRevision, layoutMode: 'blocks', blocks });
  const cover = { id: 'cover', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] };
  const popup = (id: string, extra: Record<string, unknown> = {}) =>
    ({ id, kind: 'popup', label: 'Popup', height: { mode: 'auto' }, elements: [], ...extra });
  const elementOf = (config: any, blockId: string, elId: string) =>
    config.blocks.find((b: any) => b.id === blockId).elements.find((e: any) => e.id === elId);

  await t.test('keeps a valid openPopup', () => {
    const config = cfg([
      { ...cover, elements: [{ id: 'b1', kind: 'button', interaction: { action: 'openPopup', popupBlockId: 'pop' } }] },
      popup('pop'),
    ]);
    assert.deepStrictEqual(elementOf(config, 'cover', 'b1').interaction, { action: 'openPopup', popupBlockId: 'pop' });
  });

  await t.test('drops openPopup whose popupBlockId is not a popup block', () => {
    const config = cfg([
      { ...cover, elements: [
        { id: 'b1', kind: 'button', interaction: { action: 'openPopup', popupBlockId: 'cover' } },
        { id: 'b2', kind: 'button', interaction: { action: 'openPopup', popupBlockId: 'missing' } },
        { id: 'b3', kind: 'button', interaction: { action: 'openPopup', popupBlockId: '' } },
        { id: 'b4', kind: 'button', interaction: { action: 'openPopup', popupBlockId: 'a b' } },
      ] },
      popup('pop'),
    ]);
    for (const id of ['b1', 'b2', 'b3', 'b4']) assert.strictEqual(elementOf(config, 'cover', id).interaction, undefined);
  });

  await t.test('drops toggleElements with no valid targetIds', () => {
    const config = cfg([
      { ...cover, elements: [
        { id: 'a', kind: 'button', interaction: { action: 'toggleElements', targetIds: [] } },
        { id: 'b', kind: 'button', interaction: { action: 'toggleElements' } },
        { id: 'c', kind: 'button', interaction: { action: 'toggleElements', targetIds: ['a b', 7, ''] } },
        { id: 'd', kind: 'button', interaction: { action: 'toggleElements', targetIds: ['x', 'a b', 'x', 'y'] } },
      ] },
    ]);
    for (const id of ['a', 'b', 'c']) assert.strictEqual(elementOf(config, 'cover', id).interaction, undefined);
    assert.deepStrictEqual(elementOf(config, 'cover', 'd').interaction, { action: 'toggleElements', targetIds: ['x', 'y'] });
  });

  await t.test('caps toggleElements at 10 targets', () => {
    const targetIds = Array.from({ length: 14 }, (_, i) => `e${i}`);
    const r = normalizeInteraction({ action: 'toggleElements', targetIds }, 'button');
    assert.strictEqual(r?.targetIds?.length, 10);
  });

  await t.test('keeps startHidden only when revision is 2', () => {
    const blocks = [{ ...cover, elements: [{ id: 'e', kind: 'text', startHidden: true }, { id: 'f', kind: 'text', startHidden: 'yes' }] }];
    assert.strictEqual(elementOf(cfg(blocks, 2), 'cover', 'e').startHidden, true);
    assert.strictEqual(elementOf(cfg(blocks, 2), 'cover', 'f').startHidden, undefined);
    assert.strictEqual(elementOf(cfg(blocks, 1), 'cover', 'e').startHidden, undefined);
  });

  await t.test('forces popup block height to auto when unset', () => {
    const config = cfg([cover, { id: 'pop', kind: 'popup', label: 'P', elements: [] }]);
    assert.deepStrictEqual(config.blocks?.find((b) => b.id === 'pop')?.height, { mode: 'auto' });
  });

  await t.test('popup is never hidden and at most 5 popups survive', () => {
    const config = cfg([cover, popup('p0', { hidden: true }), ...[1, 2, 3, 4, 5].map((i) => popup(`p${i}`))]);
    assert.strictEqual(config.blocks?.find((b) => b.id === 'p0')?.hidden, false);
    assert.strictEqual(config.blocks?.filter((b) => b.kind === 'popup').length, 5);
  });

  await t.test('popupBlockIds lists non-hidden popup blocks only', () => {
    assert.deepStrictEqual(
      popupBlockIds([
        { id: 'a', kind: 'popup' },
        { id: 'b', kind: 'custom' },
        { id: 'c', kind: 'popup', hidden: true },
      ]),
      ['a'],
    );
  });
});

test('Fase E1 normalizer: text style fields', async (t) => {
  const cfg = (el: Record<string, unknown>, renderRevision: 1 | 2 = 2) =>
    normalizeConfig({
      version: 1,
      renderRevision,
      layoutMode: 'blocks',
      blocks: [{ id: 'cover', kind: 'cover', label: 'S', height: { mode: 'screen' }, elements: [{ id: 'e', ...el }] }],
    });
  const first = (config: any): any => config.blocks[0].elements[0];
  const keys = ['letterSpacingPx', 'lineHeight', 'textTransform', 'textDecoration', 'textShadowColor', 'textShadowX', 'textShadowY', 'textShadowBlur'];
  const all = {
    kind: 'text',
    letterSpacingPx: 3,
    lineHeight: 1.6,
    textTransform: 'capitalize',
    textDecoration: 'line-through',
    textShadowColor: '#00000080',
    textShadowX: 2,
    textShadowY: -3,
    textShadowBlur: 10,
  };

  await t.test('keeps valid text style fields at revision 2', () => {
    const e = first(cfg(all));
    for (const k of keys) assert.strictEqual(e[k], (all as any)[k], k);
  });

  await t.test('clamps text style numbers into range', () => {
    const e = first(cfg({ kind: 'text', letterSpacingPx: 99, lineHeight: 0.1, textShadowBlur: 500, textShadowX: -99, textShadowY: 99 }));
    assert.strictEqual(e.letterSpacingPx, 40);
    assert.strictEqual(e.lineHeight, 0.8);
    assert.strictEqual(e.textShadowBlur, 80);
    assert.strictEqual(e.textShadowX, -50);
    assert.strictEqual(e.textShadowY, 50);
    const hi = first(cfg({ kind: 'text', letterSpacingPx: -99, lineHeight: 9 }));
    assert.strictEqual(hi.letterSpacingPx, -5);
    assert.strictEqual(hi.lineHeight, 3);
  });

  await t.test('drops invalid enums, colors and non-finite numbers', () => {
    const e = first(cfg({ kind: 'text', textTransform: 'small-caps', textDecoration: 'overline', textShadowColor: '#000', lineHeight: NaN, letterSpacingPx: 'x' }));
    for (const k of keys) assert.ok(!(k in e), k);
  });

  await t.test('drops text style fields on non-text elements', () => {
    const e = first(cfg({ ...all, kind: 'button' }));
    for (const k of keys) assert.ok(!(k in e), k);
  });

  await t.test('revision 1 ignores text style fields', () => {
    const e = first(cfg({ ...all, fontSizePx: 120 }, 1));
    for (const k of keys) assert.ok(!(k in e), k);
    assert.strictEqual(e.fontSizePx, 72);
  });

  await t.test('revision 2 font size range is 8-160', () => {
    assert.strictEqual(first(cfg({ kind: 'text', fontSizePx: 4 })).fontSizePx, 8);
    assert.strictEqual(first(cfg({ kind: 'text', fontSizePx: 200 })).fontSizePx, 160);
    assert.strictEqual(first(cfg({ kind: 'text', fontSizePx: 120 })).fontSizePx, 120);
  });

  await t.test('absent fields add no keys', () => {
    const plain = Object.keys(first(cfg({ kind: 'text' })));
    for (const k of keys) assert.ok(!plain.includes(k), k);
    assert.deepStrictEqual(plain, Object.keys(first(cfg({ kind: 'text' }, 1))));
  });
});

test('Fase E2 normalizer: widgetStyle', async (t) => {
  const cfg = (el: Record<string, unknown>, renderRevision: 1 | 2 = 2) =>
    normalizeConfig({
      version: 1,
      renderRevision,
      layoutMode: 'blocks',
      blocks: [{ id: 'cover', kind: 'cover', label: 'S', height: { mode: 'screen' }, elements: [{ id: 'e', kind: 'widget', widgetKey: 'rsvp', ...el }] }],
    });
  const first = (config: any): any => config.blocks[0].elements[0];
  const full = {
    textColor: '#112233',
    accentColor: '#C9A84C',
    backgroundColor: '#FFFFFF80',
    borderColor: '#445566',
    borderWidthPx: 3,
    cornerRadiusPx: 24,
    fontFamily: 'LORA',
  };

  await t.test('keeps a valid widgetStyle at revision 2', () => {
    assert.deepStrictEqual(first(cfg({ widgetStyle: full })).widgetStyle, full);
  });

  await t.test('clamps numbers', () => {
    const hi = first(cfg({ widgetStyle: { borderWidthPx: 99, cornerRadiusPx: 500 } })).widgetStyle;
    assert.deepStrictEqual(hi, { borderWidthPx: 20, cornerRadiusPx: 80 });
    const lo = first(cfg({ widgetStyle: { borderWidthPx: -5, cornerRadiusPx: -1 } })).widgetStyle;
    assert.deepStrictEqual(lo, { borderWidthPx: 0, cornerRadiusPx: 0 });
  });

  await t.test('drops bad fields but keeps good ones', () => {
    const ws = first(cfg({
      widgetStyle: {
        textColor: '#11223380', accentColor: 'red', backgroundColor: 'rgba(0,0,0,.5)', borderColor: '#445566',
        borderWidthPx: 'x', cornerRadiusPx: 12, fontFamily: 'COMIC', boxShadow: 'x',
      },
    })).widgetStyle;
    assert.deepStrictEqual(ws, { borderColor: '#445566', cornerRadiusPx: 12 });
  });

  await t.test('all bad, {} and a non-object give no widgetStyle key', () => {
    for (const widgetStyle of [{ textColor: 'red', fontFamily: 'COMIC' }, {}, null, [], 'x', 5]) {
      assert.ok(!('widgetStyle' in first(cfg({ widgetStyle }))), JSON.stringify(widgetStyle));
    }
    assert.ok(!('widgetStyle' in first(cfg({}))));
  });

  await t.test('dropped on gallery, text and revision 1', () => {
    assert.ok(!('widgetStyle' in first(cfg({ widgetKey: 'gallery', widgetStyle: full }))));
    assert.ok(!('widgetStyle' in first(cfg({ kind: 'text', widgetKey: undefined, widgetStyle: full }))));
    assert.ok(!('widgetStyle' in first(cfg({ widgetStyle: full }, 1))));
  });

  await t.test('rsvpQr keeps it', () => {
    assert.deepStrictEqual(first(cfg({ widgetKey: 'rsvpQr', widgetStyle: full })).widgetStyle, full);
  });
});

test('Fase D3: music options and the music action', async (t) => {
  const cfg = (extra: Record<string, unknown>, interaction?: unknown) => ({
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    blocks: [{ id: 'cv', kind: 'cover', elements: [{ id: 'a', kind: 'text', text: 'x', interaction }] }],
    ...extra,
  });
  const autoplay = { music: { autoplayOnOpen: true } };

  await t.test('autoplayOnOpen survives only as true, on revision 2 blocks', () => {
    assert.deepStrictEqual(normalizeConfig(cfg(autoplay)).music, { autoplayOnOpen: true });
    for (const raw of [
      cfg({ music: { autoplayOnOpen: false } }),
      cfg({ music: { autoplayOnOpen: 'yes' } }),
      cfg({ music: null }),
      cfg({ ...autoplay, renderRevision: 1 }),
      cfg({ ...autoplay, layoutMode: 'legacy' }),
    ]) {
      assert.ok(!('music' in normalizeConfig(raw)));
    }
  });

  await t.test('music action needs a known mode and revision 2', () => {
    const read = (extra: Record<string, unknown>, i: unknown) => normalizeConfig(cfg(extra, i)).blocks![0].elements[0].interaction;
    assert.deepStrictEqual(read({}, { action: 'music', musicMode: 'toggle', press: 'shrink' }), {
      action: 'music', musicMode: 'toggle', press: 'shrink',
    });
    assert.strictEqual(read({}, { action: 'music', musicMode: 'stop' }), undefined);
    assert.strictEqual(read({}, { action: 'music' }), undefined);
    assert.strictEqual(read({ renderRevision: 1 }, { action: 'music', musicMode: 'play' }), undefined);
  });

  await t.test('is idempotent', () => {
    const once = normalizeConfig(cfg(autoplay, { action: 'music', musicMode: 'play' }));
    assert.deepStrictEqual(normalizeConfig(once), once);
  });
});

test('Fase D3: musicToggle and navMenu', async (t) => {
  const cfg = (blocks: unknown[], extra: Record<string, unknown> = {}) => ({
    version: 1, layoutMode: 'blocks', renderRevision: 2, blocks, ...extra,
  });
  const cover = (elements: unknown[] = []) => ({ id: 'cv', kind: 'cover', elements });
  const flow = (elements: unknown[], kind = 'custom') => ({ id: `f-${kind}`, kind, elements });
  const one = (el: unknown) => normalizeConfig(cfg([cover(), flow([el])])).blocks![1].elements[0];
  const ids = (raw: unknown) => normalizeConfig(raw).blocks!.flatMap((b) => b.elements.map((e) => e.id));
  const m = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: 'musicToggle', width: 40, ...extra });
  const n = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: 'navMenu', ...extra });

  await t.test('keeps valid fields and drops or clamps bad ones', () => {
    const good = one(m('a', { musicDock: 'topRight', musicShape: 'square', musicIconColor: '#112233', musicBgColor: '#11223380' }));
    assert.deepStrictEqual(
      [good.width, good.musicDock, good.musicShape, good.musicIconColor, good.musicBgColor],
      [40, 'topRight', 'square', '#112233', '#11223380'],
    );
    const bad = one(m('a', { width: 500, heightPx: 9, musicDock: 'x', musicShape: 1, musicIconColor: '#11223380', musicBgColor: 'red', interaction: { action: 'openInvitation' } }));
    assert.deepStrictEqual(
      [bad.width, bad.heightPx, bad.musicDock, bad.musicShape, bad.musicIconColor, bad.musicBgColor, bad.interaction],
      [96, undefined, 'inline', 'circle', undefined, undefined, undefined],
    );
    assert.strictEqual(one(m('a', { width: 5 })).width, 24);
    const nav = one(n('a', { navFontSize: 40, navDock: 'left', navLayout: 'row', navTextColor: 'red', navBgColor: '#11223380', navFontFamily: 'COMIC' }));
    assert.deepStrictEqual(
      [nav.navFontSize, nav.navDock, nav.navLayout, nav.navTextColor, nav.navBgColor, nav.navFontFamily, nav.navItems],
      [18, 'bottom', 'row', undefined, '#11223380', undefined, []],
    );
  });

  await t.test('cleans the items: at most 8, a missing target is kept, an unknown icon is dropped', () => {
    const nav = one(n('a', { navItems: [
      { blockId: 'tidak-ada', label: 'Acara', icon: 'heart' },
      { blockId: 'x', label: 'Peta', icon: 'star' },
      { blockId: 'a b', label: 'Buruk' }, { blockId: 'x', label: ' ' }, null, 'x',
      { blockId: 'x', label: 'L'.repeat(30) },
    ] }));
    assert.deepStrictEqual(nav.navItems, [
      { blockId: 'tidak-ada', label: 'Acara', icon: 'heart' },
      { blockId: 'x', label: 'Peta' },
      { blockId: 'x', label: 'L'.repeat(24) },
    ]);
    const many = one(n('a', { navItems: Array.from({ length: 12 }, (_, i) => ({ blockId: 'x', label: `${i}` })) }));
    assert.strictEqual(many.navItems!.length, 8);
  });

  await t.test('enforces the limits and the placement', () => {
    assert.deepStrictEqual(ids(cfg([cover([m('1'), n('n0')]), flow([m('2'), n('n1'), m('3'), m('4'), n('n2')])])), ['1', '2', 'n1', '3']);
    assert.deepStrictEqual(ids(cfg([cover(), flow([m('1'), n('n1')], 'popup'), flow([n('n2')])])), ['n2']);
  });

  await t.test('revision 1 and legacy ignore both kinds, never as text', () => {
    assert.deepStrictEqual(ids(cfg([cover(), flow([m('1'), n('n1'), { id: 't', kind: 'text' }])], { renderRevision: 1 })), ['t']);
    const legacy = normalizeConfig({ version: 1, renderRevision: 2, canvasElements: [m('1'), n('n1'), { id: 't', kind: 'text' }] });
    assert.deepStrictEqual(legacy.canvasElements!.map((e) => e.id), ['t']);
  });

  await t.test('is idempotent', () => {
    const once = normalizeConfig(cfg([cover([m('1')]), flow([m('2', { musicDock: 'topLeft' }), n('n', { navItems: [{ blockId: 'x', label: 'A' }] })])]));
    assert.deepStrictEqual(normalizeConfig(once), once);
  });
});
