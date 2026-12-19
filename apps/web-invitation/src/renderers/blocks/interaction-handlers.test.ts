import test from 'node:test';
import assert from 'node:assert';
import {
  interactionLabel,
  runInteraction,
  scrollToBlock,
  type InteractionRuntime,
} from './interaction-handlers';

function fakeRuntime(over: Partial<InteractionRuntime> = {}) {
  const calls: string[] = [];
  const rt: InteractionRuntime = {
    openCover: () => calls.push('cover'),
    toast: (m, tone) => calls.push(`toast:${tone}:${m}`),
    zoomPhoto: () => calls.push('zoom'),
    openUrl: (u) => calls.push(`open:${u}`),
    jumpToBlock: (id) => calls.push(`jump:${id}`),
    copyText: async (t) => {
      calls.push(`copy:${t}`);
      return true;
    },
    downloadFile: (name, content) => calls.push(`download:${name}:${content.includes('BEGIN:VCALENDAR')}`),
    event: { title: 'Raka & Sinta', startIso: '2026-10-18T00:30:00.000Z', location: 'Masjid Agung, Jl. Merdeka 1' },
    ...over,
  };
  return { rt, calls };
}

test('scrollToBlock: unknown id does nothing and does not throw', () => {
  const doc = { getElementById: () => null };
  assert.doesNotThrow(() => scrollToBlock('nope', doc));
  assert.equal(scrollToBlock('nope', doc), false);
});

test('scrollToBlock: a hidden block is a no-op; a visible one scrolls smoothly', () => {
  const scrolled: unknown[] = [];
  const node = (hidden: boolean) => ({
    classList: { contains: (c: string) => hidden && c === 'gt-block--hidden' },
    scrollIntoView: (opts: unknown) => scrolled.push(opts),
  });
  assert.equal(scrollToBlock('h', { getElementById: () => node(true) as unknown as HTMLElement }), false);
  assert.equal(scrolled.length, 0);
  const ids: string[] = [];
  const ok = scrollToBlock('v', {
    getElementById: (id: string) => {
      ids.push(id);
      return node(false) as unknown as HTMLElement;
    },
  });
  assert.equal(ok, true);
  assert.deepEqual(ids, ['blk-v']);
  assert.deepEqual(scrolled, [{ behavior: 'smooth', block: 'start' }]);
});

test('runInteraction: openInvitation, jumpToBlock, zoomPhoto', async () => {
  const { rt, calls } = fakeRuntime();
  await runInteraction({ action: 'openInvitation' }, rt);
  await runInteraction({ action: 'jumpToBlock', blockId: 'b1' }, rt);
  await runInteraction({ action: 'zoomPhoto' }, rt);
  assert.deepEqual(calls, ['cover', 'jump:b1', 'zoom']);
});

test('runInteraction: openLink re-validates https at runtime', async () => {
  const { rt, calls } = fakeRuntime();
  await runInteraction({ action: 'openLink', url: 'https://example.com/a' }, rt);
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'http://x.com', '//evil.com', 'https://a b.com']) {
    await runInteraction({ action: 'openLink', url }, rt);
  }
  await runInteraction({ action: 'openLink' }, rt);
  assert.deepEqual(calls, ['open:https://example.com/a']);
});

test('runInteraction: whatsapp builds wa.me; an invalid phone is a no-op', async () => {
  const { rt, calls } = fakeRuntime();
  await runInteraction({ action: 'whatsapp', phone: '0812-3456-789', message: 'Halo' }, rt);
  await runInteraction({ action: 'whatsapp', phone: '' }, rt);
  assert.deepEqual(calls, ['open:https://wa.me/628123456789?text=Halo']);
});

test('runInteraction: maps uses the query, else the event location; nothing at all is a no-op', async () => {
  const { rt, calls } = fakeRuntime();
  await runInteraction({ action: 'maps', query: 'Monas' }, rt);
  await runInteraction({ action: 'maps' }, rt);
  assert.deepEqual(calls, [
    'open:https://www.google.com/maps/search/?api=1&query=Monas',
    `open:https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Masjid Agung, Jl. Merdeka 1')}`,
  ]);
  const empty = fakeRuntime({ event: { title: 'x', startIso: null, location: '' } });
  await runInteraction({ action: 'maps' }, empty.rt);
  assert.deepEqual(empty.calls, []);
});

test('runInteraction: copyText toasts Tersalin or Tidak dapat menyalin', async () => {
  const ok = fakeRuntime();
  await runInteraction({ action: 'copyText', text: 'Halo 👋\nbaris dua' }, ok.rt);
  assert.deepEqual(ok.calls, ['copy:Halo 👋\nbaris dua', 'toast:success:Tersalin']);
  const bad = fakeRuntime({ copyText: async () => false });
  await runInteraction({ action: 'copyText', text: 'x' }, bad.rt);
  assert.deepEqual(bad.calls, ['toast:error:Tidak dapat menyalin']);
  const thrown = fakeRuntime({
    copyText: async () => {
      throw new Error('denied');
    },
  });
  await runInteraction({ action: 'copyText', text: 'x' }, thrown.rt);
  assert.deepEqual(thrown.calls, ['toast:error:Tidak dapat menyalin']);
});

test('runInteraction: addToCalendar downloads an .ics, or toasts when there is no date', async () => {
  const { rt, calls } = fakeRuntime();
  await runInteraction({ action: 'addToCalendar' }, rt);
  assert.deepEqual(calls, ['download:undangan.ics:true']);
  const none = fakeRuntime({ event: { title: 'x', startIso: null, location: '' } });
  await runInteraction({ action: 'addToCalendar' }, none.rt);
  assert.deepEqual(none.calls, ['toast:error:Tanggal acara belum diisi']);
});

test('interactionLabel is Indonesian and includes the element text when there is one', () => {
  assert.equal(interactionLabel({ action: 'openLink', url: 'https://x.com' }), 'Buka tautan');
  assert.equal(interactionLabel({ action: 'copyText', text: 'x' }, '  Salin rekening '), 'Salin teks: Salin rekening');
  assert.equal(interactionLabel({ action: 'zoomPhoto' }), 'Perbesar foto');
});

test('ICS download URL is revoked after a delay long enough for the download to start', async () => {
  const { ICS_REVOKE_DELAY_MS } = await import('./interaction-handlers');
  assert.ok(ICS_REVOKE_DELAY_MS >= 4000);
});
