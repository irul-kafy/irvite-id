import test from 'node:test';
import assert from 'node:assert';
import {
  COVER_EXIT_MS,
  interactionEventDates,
  interactionLabel,
  openPopupState,
  runCoverOpen,
  keepValidOpenPopup,
  runInteraction,
  scrollToBlock,
  toggleElementIds,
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
    openPopup: (id, trigger) => calls.push(`popup:${id}:${(trigger as unknown as { id?: string } | null)?.id ?? ''}`),
    toggleElements: (ids) => calls.push(`toggle:${ids.join(',')}`),
    music: (mode) => calls.push(`music:${mode}`),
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

test('runInteraction: jumpToBlock on a closed cover opens it first, then scrolls after the exit transition', async () => {
  const scheduled: Array<{ fn: () => void; ms: number }> = [];
  const { rt, calls } = fakeRuntime({
    coverClosed: true,
    schedule: (fn, ms) => {
      scheduled.push({ fn, ms });
    },
  });
  await runInteraction({ action: 'jumpToBlock', blockId: 'b2' }, rt);
  assert.deepEqual(calls, ['cover']);
  assert.equal(scheduled.length, 1);
  assert.ok(scheduled[0].ms > COVER_EXIT_MS, 'scrolls only after the cover has gone');
  scheduled[0].fn();
  assert.deepEqual(calls, ['cover', 'jump:b2']);
  // An open cover (or no cover) jumps right away.
  const open = fakeRuntime({ coverClosed: false });
  await runInteraction({ action: 'jumpToBlock', blockId: 'b2' }, open.rt);
  assert.deepEqual(open.calls, ['jump:b2']);
  // No blockId: nothing, not even the cover.
  const empty = fakeRuntime({ coverClosed: true, schedule: () => assert.fail('no schedule') });
  await runInteraction({ action: 'jumpToBlock' }, empty.rt);
  assert.deepEqual(empty.calls, []);
});

test('interactionEventDates: ceremony time wins; a date-only event date is all-day; nothing is null', () => {
  const start = Date.UTC(2026, 11, 19, 3, 0);
  const end = Date.UTC(2026, 11, 19, 5, 0);
  assert.deepEqual(interactionEventDates(start, end, '2026-12-19T00:00:00.000Z'), {
    startIso: '2026-12-19T03:00:00.000Z',
    endIso: '2026-12-19T05:00:00.000Z',
    allDay: false,
  });
  assert.deepEqual(interactionEventDates(start, null, null), {
    startIso: '2026-12-19T03:00:00.000Z',
    endIso: null,
    allDay: false,
  });
  assert.deepEqual(interactionEventDates(null, end, '2026-12-19T00:00:00.000Z'), {
    startIso: '2026-12-19T00:00:00.000Z',
    endIso: null,
    allDay: true,
  });
  assert.deepEqual(interactionEventDates(null, null, 'bukan tanggal'), { startIso: null, endIso: null, allDay: false });
  assert.deepEqual(interactionEventDates(null, null, undefined), { startIso: null, endIso: null, allDay: false });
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
  const allDay = fakeRuntime({
    event: { title: 'x', startIso: '2026-12-19T00:00:00.000Z', allDay: true, location: '' },
    downloadFile: (_name, content) => allDay.calls.push(content.includes('DTSTART;VALUE=DATE:20261219') ? 'allday' : 'timed'),
  });
  await runInteraction({ action: 'addToCalendar' }, allDay.rt);
  assert.deepEqual(allDay.calls, ['allday']);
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

test('Fase D2: toggleElements flips visibility for each target and ignores unknown ids', async () => {
  const known = new Set(['a', 'b', 'c']);
  const next = toggleElementIds(new Set(['a']), ['a', 'b', 'zz'], known);
  assert.deepEqual([...next].sort(), ['b']);
  assert.deepEqual([...toggleElementIds(next, ['b'], known)], []);
  assert.doesNotThrow(() => toggleElementIds(new Set(), [], known));
  const { rt, calls } = fakeRuntime();
  await runInteraction({ action: 'toggleElements', targetIds: ['a', 'b'] }, rt);
  await runInteraction({ action: 'toggleElements', targetIds: [] }, rt);
  await runInteraction({ action: 'toggleElements' }, rt);
  assert.deepEqual(calls, ['toggle:a,b']);
});

test('Fase D2: openPopup with unknown id is a no-op', async () => {
  const trigger = { id: 't' } as unknown as HTMLElement;
  assert.equal(openPopupState(null, 'nope', trigger, ['pop']), null);
  const open = { id: 'pop', trigger };
  assert.equal(openPopupState(open, 'nope', null, ['pop']), open);
  const { rt, calls } = fakeRuntime({ trigger });
  await runInteraction({ action: 'openPopup', popupBlockId: 'pop' }, rt);
  await runInteraction({ action: 'openPopup' }, rt);
  assert.deepEqual(calls, ['popup:pop:t']);
});

test('Fase D2: openPopup closes the current popup first (one at a time, original trigger kept)', () => {
  const first = { id: 't1' } as unknown as HTMLElement;
  const second = { id: 't2' } as unknown as HTMLElement;
  const a = openPopupState(null, 'p1', first, ['p1', 'p2']);
  assert.deepEqual(a, { id: 'p1', trigger: first });
  const b = openPopupState(a, 'p2', second, ['p1', 'p2']);
  assert.deepEqual(b, { id: 'p2', trigger: first });
});

test('Fase D2: jumpToBlock ignores popup ids', () => {
  const scrolled: unknown[] = [];
  const popupNode = {
    classList: { contains: (c: string) => c === 'gt-block--popup' },
    scrollIntoView: (o: unknown) => scrolled.push(o),
  } as unknown as HTMLElement;
  assert.equal(scrollToBlock('pop', { getElementById: () => popupNode }), false);
  assert.equal(scrolled.length, 0);
});

test('keepValidOpenPopup clears an open popup whose id is no longer a valid popup', () => {
  const trigger = { id: 't' } as unknown as HTMLElement;
  const open = { id: 'pop', trigger };
  assert.equal(keepValidOpenPopup(open, ['pop', 'other']), open);
  assert.equal(keepValidOpenPopup(open, ['other']), null);
  assert.equal(keepValidOpenPopup(open, []), null);
  assert.equal(keepValidOpenPopup(null, ['pop']), null);
});

test('Fase D3: the music action runs its mode and never opens the cover', async () => {
  const { rt, calls } = fakeRuntime({ coverClosed: true });
  await runInteraction({ action: 'music', musicMode: 'pause' }, rt);
  await runInteraction({ action: 'music' }, rt);
  assert.deepEqual(calls, ['music:pause']);
  assert.equal(interactionLabel({ action: 'music', musicMode: 'play' }), 'Putar atau jeda musik');
});

test('Fase D3: opening the cover runs `start` in the click, the rest after the exit transition', () => {
  const calls: string[] = [];
  let later: (() => void) | undefined;
  runCoverOpen({
    start: () => calls.push('start'),
    setExiting: (v) => calls.push(`exiting:${v}`),
    opened: () => calls.push('opened'),
    schedule: (fn, ms) => {
      assert.equal(ms, COVER_EXIT_MS);
      later = fn;
    },
  });
  assert.deepEqual(calls, ['start', 'exiting:true']);
  later?.();
  assert.deepEqual(calls, ['start', 'exiting:true', 'opened', 'exiting:false']);
});

test('Fase D3: scrollToBlock jumps without smooth scrolling under reduced motion', () => {
  const scrolled: unknown[] = [];
  const node = { classList: { contains: () => false }, scrollIntoView: (o: unknown) => scrolled.push(o) } as unknown as HTMLElement;
  const doc = { getElementById: () => node };
  scrollToBlock('a', doc, { reducedMotion: true });
  scrollToBlock('a', doc, { reducedMotion: false });
  assert.deepEqual(scrolled, [{ behavior: 'auto', block: 'start' }, { behavior: 'smooth', block: 'start' }]);
});
