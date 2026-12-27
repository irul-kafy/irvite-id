/**
 * Preview protocol tests — Phase 7B-3
 *
 * Covers:
 * - valid preview message accepted
 * - wrong origin rejected
 * - wrong message type ignored
 * - unsupported protocol version ignored
 * - malformed payload rejected
 * - invalid Config V1 rejected
 * - exact targetOrigin check
 * - preview update serialization
 * - section order parity
 * - section visibility parity
 * - font mapping parity
 * - theme color parity
 *
 * Uses node:test — same infrastructure as web-admin model tests.
 */

import test from 'node:test';
import assert from 'node:assert';
import {
  parsePreviewMessage,
  isTrustedOrigin,
  isTrustedPreviewOrigin,
  PREVIEW_MESSAGE_TYPE,
  PREVIEW_PROTOCOL_VERSION,
  parseStudioHitTest,
  parsePreviewHitResult,
  parsePreviewElementRect,
  buildPreviewHitResult,
  buildPreviewElementRect,
  buildPreviewKeydown,
  previewKeyPreventsDefault,
} from './preview-protocol';
import { normalizeConfig } from '../utils/config-normalizer';

// ── Helpers ──────────────────────────────────────────────────────────────────

function validConfig() {
  return {
    version: 1,
    theme: {
      primaryColor: '#1c1917',
      secondaryColor: '#78716c',
      backgroundColor: '#fafaf9',
      textColor: '#292524',
    },
    typography: {
      headingFont: 'PLAYFAIR_DISPLAY',
      bodyFont: 'LORA',
    },
    sections: [
      { id: 'hero', enabled: true, order: 1, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
    ],
  };
}

function validMessage(overrides?: Record<string, unknown>) {
  return {
    type: PREVIEW_MESSAGE_TYPE,
    version: PREVIEW_PROTOCOL_VERSION,
    payload: {
      name: 'Classic Elegance',
      config: validConfig(),
    },
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test('package preview accepts bounded image blobs but refuses remote URLs and executable media', () => {
  const payload = { name: 'Package', config: validConfig(), assets: [{ slot: 'background', order: 0, blob: new Blob(['test'], { type: 'image/png' }) }] };
  assert.ok(parsePreviewMessage(validMessage({ payload })));
  assert.equal(parsePreviewMessage(validMessage({ payload: { ...payload, assets: [{ slot: 'background', order: 0, src: 'https://example.com/image.png' }] } })), null);
  assert.equal(parsePreviewMessage(validMessage({ payload: { ...payload, assets: [{ slot: 'background', order: 0, blob: new Blob(['<svg/>'], { type: 'image/svg+xml' }) }] } })), null);
});

test('Preview Protocol', async (t) => {

  await t.test('1. Valid message is accepted and returns PreviewMessage', () => {
    const result = parsePreviewMessage(validMessage());
    assert.ok(result !== null, 'Valid message should be parsed');
    assert.strictEqual(result!.type, 'TEMPLATE_PREVIEW_UPDATE');
    assert.strictEqual(result!.version, 1);
    assert.strictEqual(result!.payload.name, 'Classic Elegance');
    assert.strictEqual(result!.payload.config.version, 1);
  });

  await t.test('2. null input returns null', () => {
    assert.strictEqual(parsePreviewMessage(null), null);
  });

  await t.test('3. Non-object input returns null', () => {
    assert.strictEqual(parsePreviewMessage('string'), null);
    assert.strictEqual(parsePreviewMessage(42), null);
    assert.strictEqual(parsePreviewMessage(undefined), null);
    assert.strictEqual(parsePreviewMessage([]), null);
  });

  await t.test('4. Wrong message type is rejected', () => {
    assert.strictEqual(parsePreviewMessage(validMessage({ type: 'SOME_OTHER_TYPE' })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ type: '' })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ type: null })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ type: undefined })), null);
  });

  await t.test('5. Unsupported protocol version is rejected', () => {
    assert.strictEqual(parsePreviewMessage(validMessage({ version: 0 })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ version: 2 })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ version: '1' })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ version: null })), null);
  });

  await t.test('6. Missing payload is rejected', () => {
    assert.strictEqual(parsePreviewMessage(validMessage({ payload: null })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ payload: undefined })), null);
    assert.strictEqual(parsePreviewMessage(validMessage({ payload: 'bad' })), null);
  });

  await t.test('7. Payload with missing name is rejected', () => {
    const msg = { ...validMessage(), payload: { config: validConfig() } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('8. Payload with non-string name is rejected', () => {
    const msg = {
      ...validMessage(),
      payload: { name: 123, config: validConfig() },
    };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('9. Invalid Config V1 — missing config — rejected', () => {
    const msg = { ...validMessage(), payload: { name: 'X', config: null } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('10. Invalid Config V1 — wrong version — rejected', () => {
    const bad = { ...validConfig(), version: 2 };
    const msg = { ...validMessage(), payload: { name: 'X', config: bad } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('11. Invalid Config V1 — missing theme — rejected', () => {
    const bad = { ...validConfig(), theme: undefined };
    const msg = { ...validMessage(), payload: { name: 'X', config: bad } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('12. Invalid Config V1 — theme with non-string color field — rejected', () => {
    const bad = { ...validConfig(), theme: { primaryColor: 123, secondaryColor: '#aaa', backgroundColor: '#bbb', textColor: '#ccc' } };
    const msg = { ...validMessage(), payload: { name: 'X', config: bad } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('13. Invalid Config V1 — missing typography — rejected', () => {
    const bad = { ...validConfig(), typography: null };
    const msg = { ...validMessage(), payload: { name: 'X', config: bad } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('14. Invalid Config V1 — typography with non-string font — rejected', () => {
    const bad = { ...validConfig(), typography: { headingFont: null, bodyFont: 'INTER' } };
    const msg = { ...validMessage(), payload: { name: 'X', config: bad } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  await t.test('15. Invalid Config V1 — sections not an array — rejected', () => {
    const bad = { ...validConfig(), sections: 'not-array' };
    const msg = { ...validMessage(), payload: { name: 'X', config: bad } };
    assert.strictEqual(parsePreviewMessage(msg), null);
  });

  // ── Origin validation ────────────────────────────────────────────────────────

  await t.test('16. isTrustedOrigin — exact match passes', () => {
    assert.strictEqual(isTrustedOrigin('http://localhost:3001', 'http://localhost:3001'), true);
  });

  await t.test('17. isTrustedOrigin — different origin rejected', () => {
    assert.strictEqual(isTrustedOrigin('http://localhost:3002', 'http://localhost:3001'), false);
    assert.strictEqual(isTrustedOrigin('https://evil.com', 'http://localhost:3001'), false);
    assert.strictEqual(isTrustedOrigin('', 'http://localhost:3001'), false);
  });

  await t.test('18. isTrustedOrigin — wildcard-style or prefix match rejected', () => {
    assert.strictEqual(isTrustedOrigin('http://localhost:30010', 'http://localhost:3001'), false);
    assert.strictEqual(isTrustedOrigin('http://localhost:3001.evil.com', 'http://localhost:3001'), false);
  });

  await t.test('19. isTrustedOrigin — empty trusted origin always rejects', () => {
    assert.strictEqual(isTrustedOrigin('http://localhost:3001', ''), false);
    assert.strictEqual(isTrustedOrigin('http://anything.com', ''), false);
  });

  await t.test('20. isTrustedOrigin — case-sensitive (http vs https)', () => {
    assert.strictEqual(isTrustedOrigin('https://localhost:3001', 'http://localhost:3001'), false);
  });

  // ── Preview update serialization parity ──────────────────────────────────────

  await t.test('21. Preview update preserves config fields through serialization', () => {
    const original = validConfig();
    const msg = validMessage();
    const parsed = parsePreviewMessage(JSON.parse(JSON.stringify(msg)));
    assert.ok(parsed !== null);
    assert.deepStrictEqual(parsed!.payload.config.theme, original.theme);
    assert.deepStrictEqual(parsed!.payload.config.typography, original.typography);
    assert.deepStrictEqual(parsed!.payload.config.sections, original.sections);
  });

  // ── Section order parity ─────────────────────────────────────────────────────

  await t.test('22. Section order is preserved through parsing', () => {
    const cfg = {
      ...validConfig(),
      sections: [
        { id: 'rsvp', enabled: true, order: 1, variant: 'default' },
        { id: 'hero', enabled: true, order: 2, variant: 'default' },
        { id: 'eventDetails', enabled: true, order: 3, variant: 'default' },
      ],
    };
    const msg = { ...validMessage(), payload: { name: 'Test', config: cfg } };
    const parsed = parsePreviewMessage(msg);
    assert.ok(parsed !== null);
    const sections = parsed!.payload.config.sections;
    assert.strictEqual(sections[0].id, 'rsvp');
    assert.strictEqual(sections[0].order, 1);
    assert.strictEqual(sections[1].id, 'hero');
    assert.strictEqual(sections[1].order, 2);
  });

  // ── Section visibility parity ────────────────────────────────────────────────

  await t.test('23. Section enabled/disabled state is preserved through parsing', () => {
    const cfg = {
      ...validConfig(),
      sections: [
        { id: 'hero', enabled: false, order: 1, variant: 'default' },
        { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
        { id: 'gallery', enabled: false, order: 3, variant: 'default' },
      ],
    };
    const msg = { ...validMessage(), payload: { name: 'Test', config: cfg } };
    const parsed = parsePreviewMessage(msg);
    assert.ok(parsed !== null);
    const hero = parsed!.payload.config.sections.find((s) => s.id === 'hero');
    const eventDetails = parsed!.payload.config.sections.find((s) => s.id === 'eventDetails');
    assert.strictEqual(hero?.enabled, false);
    assert.strictEqual(eventDetails?.enabled, true);
  });

  // ── Font mapping parity ──────────────────────────────────────────────────────

  await t.test('24. Font keys are preserved through parsing', () => {
    const cfg = {
      ...validConfig(),
      typography: { headingFont: 'MONTSERRAT', bodyFont: 'INTER' },
    };
    const msg = { ...validMessage(), payload: { name: 'Test', config: cfg } };
    const parsed = parsePreviewMessage(msg);
    assert.ok(parsed !== null);
    assert.strictEqual(parsed!.payload.config.typography.headingFont, 'MONTSERRAT');
    assert.strictEqual(parsed!.payload.config.typography.bodyFont, 'INTER');
  });

  // ── Theme color parity ───────────────────────────────────────────────────────

  await t.test('25. Theme colors are preserved through parsing', () => {
    const cfg = {
      ...validConfig(),
      theme: {
        primaryColor: '#881337',
        secondaryColor: '#9f1239',
        backgroundColor: '#fff1f2',
        textColor: '#4c0519',
      },
    };
    const msg = { ...validMessage(), payload: { name: 'Test', config: cfg } };
    const parsed = parsePreviewMessage(msg);
    assert.ok(parsed !== null);
    assert.strictEqual(parsed!.payload.config.theme.primaryColor, '#881337');
    assert.strictEqual(parsed!.payload.config.theme.secondaryColor, '#9f1239');
    assert.strictEqual(parsed!.payload.config.theme.backgroundColor, '#fff1f2');
    assert.strictEqual(parsed!.payload.config.theme.textColor, '#4c0519');
  });

  // ── Exact targetOrigin test (logic parity) ───────────────────────────────────

  await t.test('26. Only exact trusted origin strings pass, not supersets or subsets', () => {
    const trusted = 'http://localhost:3001';

    // Exact — passes
    assert.strictEqual(isTrustedOrigin(trusted, trusted), true);

    // Superset — rejected (attacker adds suffix)
    assert.strictEqual(isTrustedOrigin('http://localhost:3001.attacker.com', trusted), false);

    // Substring — rejected (attacker uses port truncation)
    assert.strictEqual(isTrustedOrigin('http://localhost:300', trusted), false);

    // Protocol mismatch — rejected
    assert.strictEqual(isTrustedOrigin('https://localhost:3001', trusted), false);

    // Wrong port — rejected
    assert.strictEqual(isTrustedOrigin('http://localhost:3002', trusted), false);

    // localhost vs 127.0.0.1 — rejected (not same string)
    assert.strictEqual(isTrustedOrigin('http://127.0.0.1:3001', trusted), false);
  });
});

test('preview UI state (focus, replay, selection, section jump) survives parsing', () => {
  const base = {
    type: PREVIEW_MESSAGE_TYPE,
    version: PREVIEW_PROTOCOL_VERSION,
  };
  const msg = parsePreviewMessage({
    ...base,
    payload: {
      name: 'T',
      config: validConfig(),
      previewFocus: 'page',
      replayNonce: 3,
      selectedLayerId: 'el_cover_names',
      scrollToSectionId: 'gallery',
    },
  });
  assert.ok(msg);
  assert.strictEqual(msg.payload.previewFocus, 'page');
  assert.strictEqual(msg.payload.replayNonce, 3);
  assert.strictEqual(msg.payload.selectedLayerId, 'el_cover_names');
  assert.strictEqual(msg.payload.scrollToSectionId, 'gallery');

  const cleared = parsePreviewMessage({
    ...base,
    payload: { name: 'T', config: validConfig(), selectedLayerId: null, scrollToSectionId: null },
  });
  assert.ok(cleared);
  assert.strictEqual(cleared.payload.selectedLayerId, null);
  assert.strictEqual(cleared.payload.scrollToSectionId, null);

  // Invalid values are dropped instead of trusted.
  const bad = parsePreviewMessage({
    ...base,
    payload: {
      name: 'T',
      config: validConfig(),
      previewFocus: 'everything',
      replayNonce: 'x',
      selectedLayerId: 42,
      scrollToSectionId: 'a'.repeat(500),
    },
  });
  assert.ok(bad);
  assert.strictEqual(bad.payload.previewFocus, undefined);
  assert.strictEqual(bad.payload.replayNonce, undefined);
  assert.strictEqual(bad.payload.selectedLayerId, undefined);
  assert.strictEqual(bad.payload.scrollToSectionId, undefined);
});

test('parsePreviewMessage keeps block ids and rejects overlong ones', () => {
  const base = { type: PREVIEW_MESSAGE_TYPE, version: PREVIEW_PROTOCOL_VERSION };
  const ok = parsePreviewMessage({
    ...base,
    payload: { name: 'T', config: validConfig(), selectedBlockId: 'blk_1', scrollToBlockId: null },
  });
  assert.ok(ok);
  assert.strictEqual(ok.payload.selectedBlockId, 'blk_1');
  assert.strictEqual(ok.payload.scrollToBlockId, null);

  const bad = parsePreviewMessage({
    ...base,
    payload: { name: 'T', config: validConfig(), selectedBlockId: 'a'.repeat(200), scrollToBlockId: 7 },
  });
  assert.ok(bad);
  assert.strictEqual(bad.payload.selectedBlockId, undefined);
  assert.strictEqual(bad.payload.scrollToBlockId, undefined);
});

test('parsePreviewMessage accepts image asset orders 0-23 only', () => {
  const base = { type: PREVIEW_MESSAGE_TYPE, version: PREVIEW_PROTOCOL_VERSION };
  const blob = (order: number) => ({ slot: 'image', order, blob: new Blob(['x'], { type: 'image/png' }) });
  assert.ok(parsePreviewMessage({ ...base, payload: { name: 'T', config: validConfig(), assets: [blob(23)] } }));
  assert.strictEqual(
    parsePreviewMessage({ ...base, payload: { name: 'T', config: validConfig(), assets: [blob(24)] } }),
    null,
  );
  const many = Array.from({ length: 24 }, (_, i) => blob(i));
  assert.ok(parsePreviewMessage({ ...base, payload: { name: 'T', config: validConfig(), assets: many } }));
});

test('STUDIO_HIT_TEST parses finite client coordinates only', () => {
  assert.deepStrictEqual(parseStudioHitTest({ type: 'STUDIO_HIT_TEST', version: 1, clientX: 120, clientY: 300.5 }), {
    type: 'STUDIO_HIT_TEST',
    version: 1,
    clientX: 120,
    clientY: 300.5,
  });
  assert.strictEqual(parseStudioHitTest({ type: 'STUDIO_HIT_TEST', version: 1, clientX: Number.NaN, clientY: 1 }), null);
  assert.strictEqual(parseStudioHitTest({ type: 'STUDIO_HIT_TEST', version: 1, clientX: 1, clientY: Infinity }), null);
  assert.strictEqual(parseStudioHitTest({ type: 'STUDIO_HIT_TEST', version: 1, clientX: '1', clientY: 1 }), null);
  assert.strictEqual(parseStudioHitTest({ type: 'STUDIO_HIT_TEST', version: 2, clientX: 1, clientY: 1 }), null);
  assert.strictEqual(parseStudioHitTest({ type: 'TEMPLATE_PREVIEW_UPDATE', version: 1, clientX: 1, clientY: 1 }), null);
  assert.strictEqual(parseStudioHitTest(null), null);
  // A hit test is never mistaken for a preview update.
  assert.strictEqual(parsePreviewMessage({ type: 'STUDIO_HIT_TEST', version: 1, clientX: 1, clientY: 1 }), null);
});

test('PREVIEW_HIT_RESULT round-trips and rejects non-finite yPx', () => {
  const msg = buildPreviewHitResult('blk_a', 412.25);
  assert.deepStrictEqual(msg, { type: 'PREVIEW_HIT_RESULT', version: 1, blockId: 'blk_a', yPx: 412.25 });
  assert.deepStrictEqual(parsePreviewHitResult(msg), msg);
  assert.deepStrictEqual(parsePreviewHitResult(buildPreviewHitResult(null, 0)), {
    type: 'PREVIEW_HIT_RESULT',
    version: 1,
    blockId: null,
    yPx: 0,
  });
  assert.strictEqual(parsePreviewHitResult({ type: 'PREVIEW_HIT_RESULT', version: 1, blockId: 'b', yPx: Number.NaN }), null);
  assert.strictEqual(parsePreviewHitResult({ type: 'PREVIEW_HIT_RESULT', version: 1, blockId: 'b', yPx: -Infinity }), null);
  assert.strictEqual(parsePreviewHitResult({ type: 'PREVIEW_HIT_RESULT', version: 1, blockId: 7, yPx: 1 }), null);
  assert.strictEqual(parsePreviewHitResult({ type: 'PREVIEW_HIT_RESULT', version: 1, blockId: 'x'.repeat(121), yPx: 1 }), null);
});

test('PREVIEW_ELEMENT_RECT round-trips; null rect means hidden; bad numbers rejected', () => {
  const msg = buildPreviewElementRect('el_a', { x: 10, y: 20, width: 100, height: 40 });
  assert.deepStrictEqual(msg, {
    type: 'PREVIEW_ELEMENT_RECT',
    version: 1,
    elementId: 'el_a',
    rect: { x: 10, y: 20, width: 100, height: 40 },
  });
  assert.deepStrictEqual(parsePreviewElementRect(msg), msg);
  assert.deepStrictEqual(parsePreviewElementRect(buildPreviewElementRect('el_a', null)), {
    type: 'PREVIEW_ELEMENT_RECT',
    version: 1,
    elementId: 'el_a',
    rect: null,
  });
  const bad = (rect: unknown) => parsePreviewElementRect({ type: 'PREVIEW_ELEMENT_RECT', version: 1, elementId: 'el_a', rect });
  assert.strictEqual(bad({ x: Number.NaN, y: 0, width: 1, height: 1 }), null);
  assert.strictEqual(bad({ x: 0, y: Infinity, width: 1, height: 1 }), null);
  assert.strictEqual(bad({ x: 0, y: 0, width: -1, height: 1 }), null);
  assert.strictEqual(bad({ x: 0, y: 0, width: 1 }), null);
  assert.strictEqual(bad('rect'), null);
  assert.strictEqual(parsePreviewElementRect({ type: 'PREVIEW_ELEMENT_RECT', version: 1, elementId: '', rect: null }), null);
});

test('PREVIEW_ELEMENT_RECT carries measured element heights; bad entries are dropped (I6)', () => {
  const msg = buildPreviewElementRect('el_a', { x: 1, y: 2, width: 3, height: 4 }, { el_a: 42.5, el_b: 18 });
  assert.deepStrictEqual(msg.heights, { el_a: 42.5, el_b: 18 });
  assert.deepStrictEqual(parsePreviewElementRect(msg), msg);
  assert.strictEqual('heights' in buildPreviewElementRect('el_a', null, {}), false);
  const parsed = parsePreviewElementRect({
    type: 'PREVIEW_ELEMENT_RECT',
    version: 1,
    elementId: 'el_a',
    rect: null,
    heights: { el_a: 30, bad: Number.NaN, neg: -1, huge: 99999, ['x'.repeat(121)]: 5 },
  });
  assert.deepStrictEqual(parsed?.heights, { el_a: 30 });
  const notObject = parsePreviewElementRect({ type: 'PREVIEW_ELEMENT_RECT', version: 1, elementId: 'el_a', rect: null, heights: 'x' });
  assert.strictEqual(notObject && 'heights' in notObject, false);
});

test('PREVIEW_KEYDOWN forwards only the studio shortcut set, never from editable targets (I3)', () => {
  const base = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, targetIsEditable: false };
  assert.deepStrictEqual(buildPreviewKeydown({ ...base, key: 'G', ctrlKey: true, shiftKey: true }), {
    type: 'PREVIEW_KEYDOWN',
    version: 1,
    key: 'g',
    ctrlKey: true,
    metaKey: false,
    shiftKey: true,
    altKey: false,
  });
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'c', metaKey: true })?.key, 'c');
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'Delete' })?.key, 'Delete');
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'ArrowUp', shiftKey: true })?.shiftKey, true);
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'Escape' })?.key, 'Escape');
  // Letters need Ctrl/Cmd; other keys are never forwarded.
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'c' }), null);
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'a', ctrlKey: true }), null);
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'Enter' }), null);
  assert.strictEqual(buildPreviewKeydown({ ...base, key: 'Delete', targetIsEditable: true }), null);
  // Browser defaults: find-next/bookmark always, page scroll only while something is selected.
  assert.strictEqual(previewKeyPreventsDefault(buildPreviewKeydown({ ...base, key: 'g', ctrlKey: true })!, false), true);
  assert.strictEqual(previewKeyPreventsDefault(buildPreviewKeydown({ ...base, key: 'ArrowDown' })!, false), false);
  assert.strictEqual(previewKeyPreventsDefault(buildPreviewKeydown({ ...base, key: 'ArrowDown' })!, true), true);
  assert.strictEqual(previewKeyPreventsDefault(buildPreviewKeydown({ ...base, key: 'c', ctrlKey: true })!, true), false);
});

// ── Video assets (Fase B3) ────────────────────────────────────────────────────

const MB = 1024 * 1024;

/** A Blob that reports a given size without allocating it. */
function sizedBlob(type: string, size: number): Blob {
  const blob = new Blob(['x'], { type });
  Object.defineProperty(blob, 'size', { value: size });
  return blob;
}

function withAssets(assets: unknown[]) {
  return parsePreviewMessage({
    type: PREVIEW_MESSAGE_TYPE,
    version: PREVIEW_PROTOCOL_VERSION,
    payload: { name: 'T', config: validConfig(), assets },
  });
}

test('parsePreviewMessage accepts video (mp4/webm, up to 30 MB, orders 0-2) and videoPoster images', () => {
  const ok = withAssets([
    { slot: 'video', order: 0, blob: sizedBlob('video/mp4', 30 * MB) },
    { slot: 'video', order: 1, blob: sizedBlob('video/webm', 1 * MB) },
    { slot: 'video', order: 2, blob: sizedBlob('video/mp4', 1 * MB) },
    { slot: 'videoPoster', order: 0, blob: sizedBlob('image/jpeg', 200_000) },
    { slot: 'videoPoster', order: 2, blob: sizedBlob('image/webp', 5 * MB) },
  ]);
  assert.ok(ok);
  assert.equal(ok.payload.assets?.length, 5);
});

test('parsePreviewMessage refuses bad video assets', () => {
  assert.equal(withAssets([{ slot: 'video', order: 0, blob: sizedBlob('video/mp4', 30 * MB + 1) }]), null);
  assert.equal(withAssets([{ slot: 'video', order: 3, blob: sizedBlob('video/mp4', MB) }]), null);
  assert.equal(withAssets([{ slot: 'video', order: 0, blob: sizedBlob('video/quicktime', MB) }]), null);
  assert.equal(withAssets([{ slot: 'video', order: 0, blob: sizedBlob('image/png', MB) }]), null);
  assert.equal(withAssets([{ slot: 'videoPoster', order: 3, blob: sizedBlob('image/png', MB) }]), null);
  assert.equal(withAssets([{ slot: 'videoPoster', order: 0, blob: sizedBlob('video/mp4', MB) }]), null);
  assert.equal(withAssets([{ slot: 'videoPoster', order: 0, blob: sizedBlob('image/png', 5 * MB + 1) }]), null);
});

test('parsePreviewMessage allows 150 MB in total, not more', () => {
  const images = Array.from({ length: 12 }, (_, order) => ({ slot: 'image', order, blob: sizedBlob('image/jpeg', 5 * MB) }));
  const videos = [0, 1, 2].map((order) => ({ slot: 'video', order, blob: sizedBlob('video/mp4', 30 * MB) }));
  // 3 × 30 + 12 × 5 = 150 MB
  assert.ok(withAssets([...videos, ...images]));
  assert.equal(
    withAssets([...videos, ...images, { slot: 'videoPoster', order: 0, blob: sizedBlob('image/jpeg', 1) }]),
    null,
  );
});

test('parsePreviewMessage allows every slot filled (41 assets)', () => {
  const all = [
    { slot: 'thumbnail', order: 0, blob: sizedBlob('image/png', 10) },
    { slot: 'background', order: 0, blob: sizedBlob('image/png', 10) },
    { slot: 'music', order: 0, blob: sizedBlob('audio/mpeg', 10) },
    ...Array.from({ length: 8 }, (_, order) => ({ slot: 'ornament', order, blob: sizedBlob('image/png', 10) })),
    ...Array.from({ length: 24 }, (_, order) => ({ slot: 'image', order, blob: sizedBlob('image/png', 10) })),
    ...[0, 1, 2].map((order) => ({ slot: 'video', order, blob: sizedBlob('video/mp4', 10) })),
    ...[0, 1, 2].map((order) => ({ slot: 'videoPoster', order, blob: sizedBlob('image/jpeg', 10) })),
  ];
  assert.equal(all.length, 41);
  assert.ok(withAssets(all));
  assert.equal(withAssets([...all, { slot: 'image', order: 0, blob: sizedBlob('image/png', 10) }]), null);
});

test('the legacy background slot keeps its rules: video up to 8 MB, order 0 only', () => {
  assert.ok(withAssets([{ slot: 'background', order: 0, blob: sizedBlob('video/mp4', 8 * MB) }]));
  assert.equal(withAssets([{ slot: 'background', order: 0, blob: sizedBlob('video/mp4', 8 * MB + 1) }]), null);
  assert.equal(withAssets([{ slot: 'background', order: 1, blob: sizedBlob('image/png', MB) }]), null);
  assert.equal(withAssets([{ slot: 'background', order: 0, blob: sizedBlob('image/png', 5 * MB + 1) }]), null);
});

test('asset rev: a short string passes through, anything else rejects the message', () => {
  const asset = (rev: unknown) => ({ slot: 'video', order: 0, blob: sizedBlob('video/mp4', 10), rev });
  const ok = withAssets([asset('r12')]);
  assert.ok(ok);
  assert.equal((ok.payload.assets ?? [])[0].rev, 'r12');
  assert.ok(withAssets([{ slot: 'video', order: 0, blob: sizedBlob('video/mp4', 10) }]));
  assert.equal(withAssets([asset(12)]), null);
  assert.equal(withAssets([asset('x'.repeat(65))]), null);
});

test('Fase C1: parsePreviewMessage validates selectedLayerIds and layoutLocked', () => {
  const base = validMessage();
  const parsed = parsePreviewMessage({
    ...base,
    payload: {
      ...base.payload,
      selectedLayerIds: ['el_1', 'el_2'],
      layoutLocked: true,
    },
  });
  assert.ok(parsed);
  assert.deepEqual(parsed.payload.selectedLayerIds, ['el_1', 'el_2']);
  assert.equal(parsed.payload.layoutLocked, true);

  const sanitized = parsePreviewMessage({
    ...base,
    payload: {
      ...base.payload,
      selectedLayerIds: ['el_1', 123, '', 'x'.repeat(121), 'el_2'],
      layoutLocked: 'yes',
    },
  });
  assert.ok(sanitized);
  assert.deepEqual(sanitized.payload.selectedLayerIds, ['el_1', 'el_2']);
  assert.equal(sanitized.payload.layoutLocked, undefined);
});

test('Fase D1: parsePreviewMessage keeps a boolean interactionsLive and strips anything else', () => {
  const base = validMessage();
  const live = parsePreviewMessage({ ...base, payload: { ...base.payload, interactionsLive: true } });
  assert.ok(live);
  assert.equal(live.payload.interactionsLive, true);
  const off = parsePreviewMessage({ ...base, payload: { ...base.payload, interactionsLive: false } });
  assert.ok(off);
  assert.equal(off.payload.interactionsLive, false);
  const junk = parsePreviewMessage({ ...base, payload: { ...base.payload, interactionsLive: 'yes' } });
  assert.ok(junk);
  assert.equal(junk.payload.interactionsLive, undefined);
  assert.equal('interactionsLive' in junk.payload, false);
});

test('Fase C1: normalizeConfig preserves valid groupId, drops invalid groupId, and keeps legacy elements without groupId', () => {
  const normalized = normalizeConfig({
    ...validConfig(),
    layoutMode: 'blocks',
    blocks: [
      {
        id: 'b_cover',
        kind: 'cover',
        label: 'Sampul',
        height: { mode: 'screen' },
        elements: [
          {
            id: 'e1',
            kind: 'text',
            label: 'Judul',
            scope: 'page',
            positionMode: 'free',
            x: 10,
            y: 20,
            width: 200,
            zIndex: 1,
            opacity: 1,
            groupId: 'grp_01',
          },
          {
            id: 'e2',
            kind: 'text',
            label: 'Bad Group',
            scope: 'page',
            positionMode: 'free',
            x: 10,
            y: 60,
            width: 200,
            zIndex: 1,
            opacity: 1,
            groupId: 'bad<script>',
          },
          {
            id: 'e3',
            kind: 'text',
            label: 'Legacy No Group',
            scope: 'page',
            positionMode: 'free',
            x: 10,
            y: 100,
            width: 200,
            zIndex: 1,
            opacity: 1,
          },
        ],
      },
    ],
  });
  const els = normalized.blocks?.[0]?.elements ?? [];
  assert.equal(els[0].groupId, 'grp_01');
  assert.equal(els[1].groupId, undefined);
  assert.equal(els[2].groupId, undefined);
});

test('Fase C2: libraryKey travels through the preview message and normalizeConfig keeps only well-formed keys on ornaments', () => {
  const orn = (id: string, extra: Record<string, unknown>) => ({
    id,
    kind: 'ornament',
    label: 'Hiasan',
    scope: 'page',
    positionMode: 'free',
    x: 10,
    y: 20,
    width: 120,
    zIndex: 1,
    opacity: 1,
    ...extra,
  });
  const config = {
    ...validConfig(),
    layoutMode: 'blocks',
    blocks: [
      {
        id: 'b_cover',
        kind: 'cover',
        label: 'Sampul',
        height: { mode: 'screen' },
        elements: [
          orn('e1', { libraryKey: 'bunga-melati', color: '#8a6d3b' }),
          orn('e2', { libraryKey: 'Bad Key!' }),
          orn('e3', { libraryKey: 'x'.repeat(61) }),
          orn('e4', { assetOrder: 2 }),
          { ...orn('e5', { libraryKey: 'bunga-melati' }), kind: 'text' },
          orn('e6', { libraryKey: 'kunci-tak-dikenal' }),
        ],
      },
    ],
  };
  const parsed = parsePreviewMessage(validMessage({ payload: { name: 'C2', config } }));
  assert.ok(parsed);
  const normalized = normalizeConfig(parsed.payload.config);
  const els = normalized.blocks?.[0]?.elements ?? [];
  assert.equal(els[0].libraryKey, 'bunga-melati');
  assert.equal(els[0].color, '#8a6d3b');
  // Malformed: kept as the empty marker so the renderer draws nothing (never template ornament 0).
  assert.equal(els[1].libraryKey, '');
  assert.equal(els[2].libraryKey, '');
  assert.equal(els[3].libraryKey, undefined);
  assert.equal(els[3].assetOrder, 2);
  assert.equal(els[4].libraryKey, undefined, 'libraryKey is only for ornaments');
  // Well-formed but unknown: kept so the renderer draws nothing instead of the asset fallback.
  assert.equal(els[5].libraryKey, 'kunci-tak-dikenal');
  assert.ok(!('libraryKey' in els[3]), 'no libraryKey property on asset ornaments');
});

test('Fase D2: a Coba message carries startHidden, popups and both new actions through normalizeConfig', () => {
  const el = (id: string, extra: Record<string, unknown> = {}) => ({
    id, kind: 'text', label: id, scope: 'page', positionMode: 'free', x: 10, y: 20, width: 120, zIndex: 1, opacity: 1, ...extra,
  });
  const config = {
    ...validConfig(),
    layoutMode: 'blocks',
    renderRevision: 2,
    blocks: [
      {
        id: 'b_cover', kind: 'cover', label: 'Sampul', height: { mode: 'screen' },
        elements: [
          el('open', { interaction: { action: 'openPopup', popupBlockId: 'b_pop' } }),
          el('show', { interaction: { action: 'toggleElements', targetIds: ['secret'] } }),
          el('secret', { startHidden: true }),
        ],
      },
      { id: 'b_pop', kind: 'popup', label: 'Amplop', height: { mode: 'auto' }, elements: [el('inside')] },
    ],
  };
  const base = validMessage();
  const msg = parsePreviewMessage({ ...base, payload: { ...base.payload, config, interactionsLive: true } });
  assert.ok(msg);
  assert.equal(msg.payload.interactionsLive, true);
  const safe = normalizeConfig(msg.payload.config);
  const cover = safe.blocks?.find((b) => b.id === 'b_cover');
  assert.deepEqual(cover?.elements.find((e) => e.id === 'open')?.interaction, { action: 'openPopup', popupBlockId: 'b_pop' });
  assert.deepEqual(cover?.elements.find((e) => e.id === 'show')?.interaction?.targetIds, ['secret']);
  assert.equal(cover?.elements.find((e) => e.id === 'secret')?.startHidden, true);
  assert.equal(safe.blocks?.find((b) => b.id === 'b_pop')?.kind, 'popup');
});

// ── Event data (Fase F2) ─────────────────────────────────────────────────────

const previewEvent = {
  title: 'Budi & Sari',
  description: null,
  eventDate: '2027-02-14T02:00:00.000Z',
  locationDetails: null,
  content: {},
  media: [],
};

test('a message without event data has no event', () => {
  const parsed = parsePreviewMessage(validMessage());
  assert.ok(parsed);
  assert.equal('event' in parsed.payload, false);
});

test('event data comes along, and wrong event data never costs the design', () => {
  const withEvent = (event: unknown) => {
    const msg = validMessage() as { payload: Record<string, unknown> };
    return parsePreviewMessage({ ...msg, payload: { ...msg.payload, event } });
  };
  assert.equal(withEvent(previewEvent)?.payload.event?.title, 'Budi & Sari');
  const broken = withEvent({ ...previewEvent, eventDate: 'besok' });
  assert.ok(broken, 'the design is still shown');
  assert.equal(broken.payload.event, undefined);
});

test('isTrustedPreviewOrigin enforces exact match against the allowed list only', () => {
  const allowed = ['https://admin.irvite.id', 'https://irvite.id'];
  assert.equal(isTrustedPreviewOrigin('https://admin.irvite.id', allowed), true);
  assert.equal(isTrustedPreviewOrigin('https://irvite.id', allowed), true);
  assert.equal(isTrustedPreviewOrigin('https://evil.example', allowed), false);
  assert.equal(isTrustedPreviewOrigin('', allowed), false);
  assert.equal(isTrustedPreviewOrigin('*', allowed), false);
  assert.equal(isTrustedPreviewOrigin('https://admin.irvite.id.evil.com', allowed), false);
  assert.equal(isTrustedPreviewOrigin('http://admin.irvite.id', allowed), false);
  assert.equal(isTrustedPreviewOrigin('https://irvite.id', []), false);
  assert.equal(isTrustedPreviewOrigin('https://irvite.id', ['', '*']), false);
});

test('parsePreviewMessage accepts delta flags and ignores invalid values', () => {
  const base = validMessage() as { payload: Record<string, unknown> };
  const ok = parsePreviewMessage({
    ...base,
    payload: { ...base.payload, assetsUnchanged: true, eventUnchanged: true, configRev: 4 },
  });
  assert.ok(ok);
  assert.equal(ok.payload.assetsUnchanged, true);
  assert.equal(ok.payload.eventUnchanged, true);
  assert.equal(ok.payload.configRev, 4);

  const bad = parsePreviewMessage({
    ...base,
    payload: { ...base.payload, assetsUnchanged: 'yes', eventUnchanged: 1, configRev: -2 },
  });
  assert.ok(bad);
  assert.equal(bad.payload.assetsUnchanged, undefined);
  assert.equal(bad.payload.eventUnchanged, undefined);
  assert.equal(bad.payload.configRev, undefined);

  const floatRev = parsePreviewMessage({
    ...base,
    payload: { ...base.payload, configRev: 1.5 },
  });
  assert.ok(floatRev);
  assert.equal(floatRev.payload.configRev, undefined);
});
