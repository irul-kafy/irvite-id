import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeHttpsUrl, isValidWhatsappPhone, interactionErrors } from './interaction-rules';
import type { CanvasElement } from './template-studio-model';

const el = (over: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'e1',
  kind: 'button',
  label: 'Tombol RSVP',
  scope: 'page',
  x: 10,
  y: 10,
  width: 30,
  zIndex: 1,
  opacity: 1,
  ...over,
});

test('isSafeHttpsUrl accepts plain https and rejects everything else', () => {
  assert.equal(isSafeHttpsUrl('https://example.com/a?b=1#c'), true);
  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,x',
    'http://x.com',
    '//evil.com',
    'HTTPS://x.com',
    'https://',
    'https:///x',
    'https://exa mple.com',
    'https://a.com/\nb',
    'https://user:pw@x.com',
    'https://user@x.com',
    '',
  ]) {
    assert.equal(isSafeHttpsUrl(bad), false, bad);
  }
  assert.equal(isSafeHttpsUrl(undefined), false);
});

test('isValidWhatsappPhone normalizes like the invitation runtime', () => {
  assert.equal(isValidWhatsappPhone('+62 812-3456-7890'), true);
  assert.equal(isValidWhatsappPhone('0812 3456 7890'), true);
  assert.equal(isValidWhatsappPhone('0062 812 3456 78'), true);
  assert.equal(isValidWhatsappPhone('620812345678'), true);
  assert.equal(isValidWhatsappPhone(''), false);
  assert.equal(isValidWhatsappPhone('()-+ '), false);
  assert.equal(isValidWhatsappPhone('0812'), false);
  assert.equal(isValidWhatsappPhone('1234567890123456'), false);
  assert.equal(isValidWhatsappPhone(undefined), false);
});

test('interactionErrors: valid interactions pass', () => {
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'openInvitation' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'openLink', url: 'https://x.com', press: 'shrink', pressEffect: 'pulse' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'jumpToBlock', blockId: 'blk_1' } })), []);
  assert.deepEqual(interactionErrors(el({ kind: 'photoFrame', interaction: { action: 'zoomPhoto' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'copyText', text: 'Halo\n😀' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'maps', query: '' } })), []);
});

test('interactionErrors: unfinished url/phone are left to the readiness warnings', () => {
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'openLink', url: '' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'whatsapp', phone: '' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'copyText' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'jumpToBlock', blockId: '' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'jumpToBlock' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'openLink' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'whatsapp' } })), []);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'copyText', text: '' } })), []);
});

test('interactionErrors: rejects invalid interactions with Indonesian messages', () => {
  const bad = (interaction: unknown, over: Partial<CanvasElement> = {}) =>
    interactionErrors(el({ ...over, interaction: interaction as CanvasElement['interaction'] }));
  assert.deepEqual(bad({ action: 'openLink', url: 'javascript:alert(1)' }), [
    'Tautan "javascript:alert(1)" tidak valid pada elemen "Tombol RSVP"',
  ]);
  assert.equal(bad({ action: 'openLink', url: 'data:text/html,x' }).length, 1);
  assert.equal(bad({ action: 'openLink', url: 'http://x.com' }).length, 1);
  assert.equal(bad({ action: 'openLink', url: '//evil.com' }).length, 1);
  assert.equal(bad({ action: 'openLink', url: 'https://a b.com' }).length, 1);
  assert.equal(bad({ action: 'openLink', url: `https://x.com/${'a'.repeat(500)}` }).length, 1);
  assert.equal(bad({ action: 'zoomPhoto' }).length, 1);
  assert.equal(bad({ action: 'zoomPhoto' }, { kind: 'text' })[0], 'Aksi "Perbesar foto" hanya untuk bingkai foto (elemen "Tombol RSVP")');
  assert.equal(bad({ action: 'openInvitation' }, { kind: 'widget' })[0], 'Elemen "Tombol RSVP" tidak mendukung aksi klik');
  assert.equal(bad({ action: 'openInvitation' }, { kind: 'video' }).length, 1);
  assert.equal(bad({ action: 'copyText', text: 'a'.repeat(501) }).length, 1);
  assert.equal(bad({ action: 'hack' }).length, 1);
  assert.equal(bad({}).length, 1);
  assert.equal(bad('x').length, 1);
  assert.equal(bad({ action: 'whatsapp', phone: 'abc123' }).length, 1);
  assert.equal(bad({ action: 'whatsapp', phone: '1'.repeat(26) }).length, 1);
  assert.equal(bad({ action: 'whatsapp', phone: '081234567890', message: 'a'.repeat(501) }).length, 1);
  assert.equal(bad({ action: 'maps', query: 'a'.repeat(201) }).length, 1);
  assert.equal(bad({ action: 'jumpToBlock', blockId: 'bad id!' }).length, 1);
  assert.equal(bad({ action: 'openInvitation', press: 'spin' }).length, 1);
  assert.equal(bad({ action: 'openInvitation', pressEffect: 'wobble' }).length, 1);
});

test('interactionErrors: openPopup and toggleElements (Fase D2)', () => {
  const bad = (interaction: unknown) =>
    interactionErrors(el({ interaction: interaction as CanvasElement['interaction'] }));
  // Finished values pass.
  assert.deepEqual(bad({ action: 'openPopup', popupBlockId: 'blk_pop' }), []);
  assert.deepEqual(bad({ action: 'toggleElements', targetIds: ['a', 'b_2', 'c-3'] }), []);
  // Unfinished values stay non-blocking (the readiness check warns instead).
  assert.deepEqual(bad({ action: 'openPopup' }), []);
  assert.deepEqual(bad({ action: 'openPopup', popupBlockId: '' }), []);
  assert.deepEqual(bad({ action: 'toggleElements' }), []);
  assert.deepEqual(bad({ action: 'toggleElements', targetIds: [] }), []);
  // Present but wrong values block.
  assert.equal(bad({ action: 'openPopup', popupBlockId: 'a b' }).length, 1);
  assert.equal(bad({ action: 'openPopup', popupBlockId: 7 }).length, 1);
  // Id references share the element/block id cap of 64 (M-7).
  assert.deepEqual(bad({ action: 'openPopup', popupBlockId: 'p'.repeat(64) }), []);
  assert.equal(bad({ action: 'openPopup', popupBlockId: 'p'.repeat(65) }).length, 1);
  assert.deepEqual(bad({ action: 'toggleElements', targetIds: ['t'.repeat(64)] }), []);
  assert.equal(bad({ action: 'toggleElements', targetIds: ['t'.repeat(65)] }).length, 1);
  assert.deepEqual(bad({ action: 'jumpToBlock', blockId: 'b'.repeat(64) }), []);
  assert.equal(bad({ action: 'jumpToBlock', blockId: 'b'.repeat(65) }).length, 1);
});

test('interactionErrors flags toggleElements with an invalid target id', () => {
  const bad = (targetIds: unknown) =>
    interactionErrors(el({ interaction: { action: 'toggleElements', targetIds } as CanvasElement['interaction'] }));
  assert.deepEqual(bad(['ok', 'a b']), ['Target tampil/sembunyi pada elemen "Tombol RSVP" tidak valid']);
  assert.equal(bad(['ok', '']).length, 1);
  assert.equal(bad(['ok', 3]).length, 1);
  assert.equal(bad('abc').length, 1);
  assert.equal(bad(Array.from({ length: 11 }, (_, i) => `e${i}`)).length, 1);
  assert.deepEqual(bad(Array.from({ length: 10 }, (_, i) => `e${i}`)), []);
});

test('D3 music action needs a musicMode and revision 2', () => {
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'music', musicMode: 'toggle' } })), []);
  for (const musicMode of ['play', 'pause'] as const) {
    assert.deepEqual(interactionErrors(el({ interaction: { action: 'music', musicMode } }), 2), []);
  }
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'music' } })), ['Mode musik pada elemen "Tombol RSVP" belum dipilih']);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'music', musicMode: 'stop' as never } })), ['Mode musik pada elemen "Tombol RSVP" belum dipilih']);
  assert.deepEqual(interactionErrors(el({ interaction: { action: 'music', musicMode: 'play' } }), 1), ['Aksi musik pada elemen "Tombol RSVP" hanya untuk template revisi 2']);
});

test('D3 menu and music button take no click action', () => {
  for (const kind of ['navMenu', 'musicToggle'] as const) {
    assert.deepEqual(interactionErrors(el({ kind, interaction: { action: 'openInvitation' } })), ['Elemen "Tombol RSVP" tidak mendukung aksi klik']);
  }
});
