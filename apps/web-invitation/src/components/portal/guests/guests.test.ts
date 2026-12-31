import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { portalEvent, portalOrder } from '../portal-fixture';
import { GuestsHub } from './guests-hub';
import { GuestListSection } from './guest-list-section';
import { GuestbookSection } from './guestbook-section';
import { GroupLinkSection } from './group-link-section';
import { TablesSection } from './tables-section';
import { WishesSection } from './wishes-section';
import {
  filterGuests,
  formatMealRecapText,
  groupGuestsByTable,
  isNewGuestsApiMissing,
  resolveAttendancePhase,
  resolveGuestbookMode,
  shouldPollAttendance,
  summarizeMealChoices,
  type PortalGuestItem,
  type PortalWishItem,
} from './guests-model';

const makeGuest = (over: Partial<PortalGuestItem> = {}): PortalGuestItem => ({
  id: 'g-1',
  name: 'Budi Santoso',
  category: 'REGULAR',
  phoneNumber: '628123456789',
  email: null,
  tableNumber: null,
  maxPax: 2,
  customGreeting: null,
  createdAt: '2026-12-20T00:00:00.000Z',
  invitation: {
    id: 'inv-1',
    uniqueCode: 'code-1',
    status: 'PENDING',
    rsvpPax: null,
    updatedAt: '2026-12-20T00:00:00.000Z',
  },
  isWaSent: false,
  hasAttended: false,
  ...over,
});

const makeWish = (over: Partial<PortalWishItem> = {}): PortalWishItem => ({
  id: 'w-1',
  name: 'Dr. Ratih Wulandari',
  message: 'Semoga selalu rukun dan saling menjaga.',
  createdAt: '2026-12-25T10:00:00.000Z',
  ...over,
});

describe('guests-model pure helpers', () => {
  it('resolves attendance phase accurately in Asia/Jakarta', () => {
    const now = new Date('2026-12-26T05:00:00.000Z'); // 2026-12-26 12:00 WIB
    assert.equal(resolveAttendancePhase('2026-12-27T02:00:00.000Z', now), 'before');
    assert.equal(resolveAttendancePhase('2026-12-26T10:00:00.000Z', now), 'today');
    assert.equal(resolveAttendancePhase('2026-12-25T10:00:00.000Z', now), 'after');
  });

  it('polls attendance every 10s ONLY on event day while tab is visible', () => {
    assert.equal(shouldPollAttendance('today', 'visible'), true);
    assert.equal(shouldPollAttendance('today', 'hidden'), false);
    assert.equal(shouldPollAttendance('before', 'visible'), false);
    assert.equal(shouldPollAttendance('after', 'visible'), false);
  });

  it('resolves guestbook mode strictly from staff-included packages', () => {
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, order: portalOrder({ packageCode: 'SIGNATURE', status: 'LIVE' }) })),
      'staff',
    );
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, order: portalOrder({ packageCode: 'MAJESTIC', status: 'LIVE' }) })),
      'staff',
    );
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, order: portalOrder({ packageCode: 'INTIMATE', status: 'LIVE' }) })),
      'staff',
    );
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, order: portalOrder({ packageCode: 'SACRED', status: 'LIVE' }) })),
      'inactive',
    );
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, order: portalOrder({ packageCode: 'SEWA_SISTEM', status: 'LIVE' }) })),
      'inactive',
    );
    assert.equal(resolveGuestbookMode(portalEvent({ isActivated: false, order: null })), 'inactive');
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, familyScannerEnabled: true, readOnly: false })),
      'family',
    );
    assert.equal(
      resolveGuestbookMode(portalEvent({ isActivated: true, familyScannerEnabled: true, readOnly: true })),
      'inactive',
    );
  });

  it('filters 1,000 guests accurately and handles empty input', () => {
    assert.deepEqual(filterGuests([], 'budi', 'semua'), []);
    const thousand: PortalGuestItem[] = Array.from({ length: 1000 }, (_, i) =>
      makeGuest({
        id: `g-${i}`,
        name: i === 777 ? 'Keluarga Besar Haji Ahmad Sulaiman Panjang Sekali' : `Tamu Nomor ${i}`,
        tableNumber: i % 10 === 0 ? `A-${i / 10}` : null,
        isWaSent: i % 2 === 0,
        invitation: {
          id: `inv-${i}`,
          uniqueCode: `code-${i}`,
          status: i % 3 === 0 ? 'RSVP_YES' : i % 3 === 1 ? 'RSVP_NO' : 'PENDING',
          rsvpPax: i % 3 === 0 ? 2 : null,
          updatedAt: '2026-12-20T00:00:00.000Z',
        },
      }),
    );

    assert.equal(filterGuests(thousand, '', 'semua').length, 1000);
    assert.equal(filterGuests(thousand, 'Haji Ahmad Sulaiman', 'semua').length, 1);
    assert.equal(filterGuests(thousand, '', 'belum').length, 500);
    assert.equal(filterGuests(thousand, '', 'hadir').length, 334);
    assert.equal(filterGuests(thousand, '', 'tidak').length, 333);
    assert.equal(filterGuests(thousand, '', 'menunggu').length, 333);
  });

  it('groups guests by optional tableNumber and detects 404 fallback', () => {
    const grouped = groupGuestsByTable([
      makeGuest({ id: 'g-1', name: 'Budi', tableNumber: 'A-2', maxPax: 2 }),
      makeGuest({ id: 'g-2', name: 'Siti', tableNumber: 'A-1', maxPax: 3 }),
      makeGuest({ id: 'g-3', name: 'Andi', tableNumber: 'A-1', maxPax: 2, invitation: { id: 'i3', uniqueCode: 'c3', status: 'RSVP_NO', rsvpPax: null, updatedAt: '' } }),
      makeGuest({ id: 'g-4', name: 'Tanpa Meja', tableNumber: '  ' }),
    ]);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].table, 'A-1');
    assert.equal(grouped[0].guests.length, 2);
    assert.equal(grouped[0].expectedPax, 3); // RSVP_NO excluded from expected seats
    assert.equal(grouped[1].table, 'A-2');

    assert.equal(isNewGuestsApiMissing(404), true);
    assert.equal(isNewGuestsApiMissing(500), false);
  });

  it('summarizes meal choices excluding RSVP_NO, preserves removed options, and formats recap text', () => {
    const mealGuests: PortalGuestItem[] = [
      makeGuest({
        id: 'g-1',
        name: 'Budi',
        maxPax: 2,
        invitation: { id: 'i1', uniqueCode: 'c1', status: 'RSVP_YES', rsvpPax: 3, mealChoice: 'paket ayam', updatedAt: '' },
      }),
      makeGuest({
        id: 'g-2',
        name: 'Siti',
        maxPax: 2,
        invitation: { id: 'i2', uniqueCode: 'c2', status: 'RSVP_YES', rsvpPax: 2, mealChoice: 'Vegetarian', updatedAt: '' },
      }),
      makeGuest({
        id: 'g-3',
        name: 'Andi',
        maxPax: 2,
        invitation: { id: 'i3', uniqueCode: 'c3', status: 'RSVP_NO', rsvpPax: null, mealChoice: 'Paket Ayam', updatedAt: '' },
      }),
      makeGuest({
        id: 'g-4',
        name: 'Dewi',
        maxPax: 1,
        invitation: { id: 'i4', uniqueCode: 'c4', status: 'RSVP_YES', rsvpPax: 2, mealChoice: null, updatedAt: '' },
      }),
      makeGuest({
        id: 'g-5',
        name: 'Raka',
        maxPax: 1,
        invitation: { id: 'i5', uniqueCode: 'c5', status: 'RSVP_YES', rsvpPax: 1, mealChoice: 'Sate Lama', updatedAt: '' },
      }),
    ];

    const summary = summarizeMealChoices(mealGuests, ['Paket Ayam', 'Vegetarian']);
    assert.equal(summary.totalSelectedGuests, 3);
    assert.equal(summary.totalSelectedPax, 6);
    assert.equal(summary.unselectedAttendingGuests, 1);
    assert.equal(summary.unselectedAttendingPax, 2);
    assert.equal(summary.groups[0].option, 'Paket Ayam');
    assert.equal(summary.groups[0].paxCount, 3);
    assert.equal(summary.groups[1].option, 'Vegetarian');
    assert.equal(summary.groups[1].paxCount, 2);
    assert.equal(summary.groups[2].option, 'Sate Lama');
    assert.equal(summary.groups[2].isRemoved, true);

    const recap = formatMealRecapText('Anindya & Rafi', summary);
    assert.match(recap, /Rekap Menu - Anindya & Rafi/);
    assert.match(recap, /- Paket Ayam: 3 porsi \(1 undangan\)/);
    assert.match(recap, /- Sate Lama \(menu lama\): 1 porsi \(1 undangan\)/);
    assert.match(recap, /Belum memilih \(sudah RSVP hadir\): 2 orang \(1 undangan\)/);
  });
});

describe('Guests UI sections (Tahap 1.6 & 5.2)', () => {
  it('GuestsHub renders exactly 6 cards, omits Hadiah/scanner/demo, includes Meja & menu, and includes Alat lainnya link', () => {
    const html = renderToStaticMarkup(
      createElement(GuestsHub, {
        event: portalEvent({ managePath: '/kelola/ev-1~kunci' }),
        guests: [makeGuest()],
        wishes: [makeWish()],
        mealOptions: ['Paket Ayam', 'Vegetarian'],
        onOpen: () => {},
      }),
    );

    for (const label of ['Daftar tamu', 'Kehadiran', 'Buku tamu', 'Meja &amp; menu', '2 menu', 'Ucapan', 'Link grup WA', 'Alat lainnya']) {
      assert.ok(html.includes(label), `missing ${label}`);
    }
    assert.ok(html.includes('href="/kelola/ev-1~kunci"'), 'missing managePath link');
    assert.doesNotMatch(html, /Hadiah|Buka scanner|Khusus contoh/);
  });

  it('GuestListSection handles empty state, long names, pagination for 1000 guests, and readOnly mode', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(GuestListSection, {
        event: portalEvent(),
        guests: [],
        onOpenImport: () => {},
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(emptyHtml, /Belum ada tamu/);

    const longName = 'Prof. Dr. H. Raden Mas Suryo Wijoyo Kusumo Diningrat'.repeat(3);
    const thousand = Array.from({ length: 1000 }, (_, i) =>
      makeGuest({ id: `g-${i}`, name: i === 0 ? longName : `Tamu ${i}` }),
    );
    const bigHtml = renderToStaticMarkup(
      createElement(GuestListSection, {
        event: portalEvent({ readOnly: true }),
        guests: thousand,
        onOpenImport: () => {},
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.ok(bigHtml.includes(longName.slice(0, 60)));
    assert.match(bigHtml, /1000 undangan/);
    assert.match(bigHtml, /Halaman 1 dari 20/);
    assert.doesNotMatch(bigHtml, /Tambah manual|Impor/);
  });

  it('GuestbookSection renders staff vs inactive without any scanner button', () => {
    const staffHtml = renderToStaticMarkup(
      createElement(GuestbookSection, {
        event: portalEvent({ isActivated: true, order: portalOrder({ packageCode: 'SIGNATURE', status: 'LIVE' }) }),
        onOpenAttendance: () => {},
      }),
    );
    assert.match(staffHtml, /Ditangani petugas IRVITE/);
    assert.doesNotMatch(staffHtml, /Buka scanner/);

    const inactiveHtml = renderToStaticMarkup(
      createElement(GuestbookSection, {
        event: portalEvent({ isActivated: false, order: null }),
        onOpenAttendance: () => {},
      }),
    );
    assert.match(inactiveHtml, /Belum aktif/);
    assert.match(inactiveHtml, /Hubungi admin/);
    assert.doesNotMatch(inactiveHtml, /Buka Scanner QR/);

    const familyHtml = renderToStaticMarkup(
      createElement(GuestbookSection, {
        event: portalEvent({ isActivated: true, familyScannerEnabled: true, readOnly: false }),
        onOpenAttendance: () => {},
      }),
    );
    assert.match(familyHtml, /Scanner keluarga aktif/);
    assert.match(familyHtml, /Buka Scanner QR/);
  });

  it('TablesSection and WishesSection handle empty state, meal menu counts, and readOnly cleanly', () => {
    const emptyTables = renderToStaticMarkup(
      createElement(TablesSection, {
        event: portalEvent(),
        guests: [],
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(emptyTables, /Belum ada nomor meja/);
    assert.match(emptyTables, /Pilihan menu/);
    assert.match(emptyTables, /Belum ada menu\./);

    const withMenus = renderToStaticMarkup(
      createElement(TablesSection, {
        event: portalEvent({ readOnly: false }),
        guests: [
          makeGuest({
            id: 'g-1',
            name: 'Budi',
            invitation: { id: 'i1', uniqueCode: 'c1', status: 'RSVP_YES', rsvpPax: 3, mealChoice: 'Paket Ayam', updatedAt: '' },
          }),
          makeGuest({
            id: 'g-2',
            name: 'Citra',
            invitation: { id: 'i2', uniqueCode: 'c2', status: 'RSVP_YES', rsvpPax: 2, mealChoice: null, updatedAt: '' },
          }),
          makeGuest({
            id: 'g-3',
            name: 'Dodi',
            invitation: { id: 'i3', uniqueCode: 'c3', status: 'RSVP_NO', rsvpPax: null, mealChoice: 'Paket Ayam', updatedAt: '' },
          }),
        ],
        mealOptions: ['Paket Ayam', 'Vegetarian'],
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(withMenus, /Paket Ayam/);
    assert.match(withMenus, /3 porsi · 1 undangan/);
    assert.match(withMenus, /1 undangan yang hadir \(2 orang\) belum memilih menu/);
    assert.match(withMenus, /Salin rekap/);

    const readOnlyMenus = renderToStaticMarkup(
      createElement(TablesSection, {
        event: portalEvent({ readOnly: true }),
        guests: [],
        mealOptions: ['Paket Ayam'],
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.doesNotMatch(readOnlyMenus, /Hapus menu|Tambah menu/);

    const wishesReadOnly = renderToStaticMarkup(
      createElement(WishesSection, {
        event: portalEvent({ readOnly: true }),
        wishes: [makeWish()],
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(wishesReadOnly, /Semoga selalu rukun/);
    assert.doesNotMatch(wishesReadOnly, /Hapus/);
  });

  it('GroupLinkSection uses two-column layout (.prt-gl) with form on left and preview + actions on right', () => {
    const inactiveHtml = renderToStaticMarkup(
      createElement(GroupLinkSection, {
        event: portalEvent({ isLive: false, readOnly: false }),
      }),
    );
    assert.ok(inactiveHtml.includes('class="prt-gl"'), 'missing .prt-gl container');
    assert.ok(inactiveHtml.includes('class="prt-gl__form"'), 'missing .prt-gl__form column');
    assert.ok(inactiveHtml.includes('class="prt-gl__preview"'), 'missing .prt-gl__preview column');
    assert.match(inactiveHtml, /Gaya bahasa pesan/);
    assert.match(inactiveHtml, /Pesan yang dikirim/);
    assert.match(inactiveHtml, /Salin pesan/);
    assert.match(inactiveHtml, /Link grup baru bisa dibuka tamu setelah undangan aktif/);
    assert.doesNotMatch(inactiveHtml, /Bagikan ke WA/);

    const liveHtml = renderToStaticMarkup(
      createElement(GroupLinkSection, {
        event: portalEvent({ isLive: true, readOnly: false }),
      }),
    );
    assert.match(liveHtml, /Bagikan ke WA/);
    assert.doesNotMatch(liveHtml, /Link grup baru bisa dibuka tamu setelah undangan aktif/);
  });
});
