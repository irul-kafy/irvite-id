import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { generateGroupInvitationShareMessage } from '@/utils/whatsapp-share';
import { portalEvent, portalOrder } from '../portal-fixture';
import { GiftsSection } from './gifts-section';
import { GroupLinkSection } from './group-link-section';
import { GuestListSection } from './guest-list-section';
import { GuestbookSection } from './guestbook-section';
import { GuestsHub } from './guests-hub';
import { TablesSection } from './tables-section';
import { WishesSection } from './wishes-section';
import {
  filterGiftNotes,
  filterGuests,
  formatGiftRecapText,
  formatMealRecapText,
  formatRupiah,
  groupGuestsByTable,
  isNewGuestsApiMissing,
  resolveAttendancePhase,
  resolveGuestbookMode,
  shouldPollAttendance,
  splitGroupGuests,
  summarizeGiftNotes,
  summarizeGroupMembers,
  summarizeMealChoices,
  type PortalGiftNoteItem,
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

describe('Guests UI sections (Tahap 1.6 & 5.2 & 5.3)', () => {
  it('GuestsHub renders 7 cards including Meja & menu and Hadiah, omits scanner/demo, and includes Alat lainnya link', () => {
    const html = renderToStaticMarkup(
      createElement(GuestsHub, {
        event: portalEvent({ managePath: '/kelola/ev-1~kunci' }),
        guests: [makeGuest()],
        wishes: [makeWish()],
        mealOptions: ['Paket Ayam', 'Vegetarian'],
        giftNotesCount: 3,
        onOpen: () => {},
      }),
    );

    for (const label of ['Daftar tamu', 'Kehadiran', 'Buku tamu', 'Meja &amp; menu', '2 menu', 'Ucapan', 'Hadiah', '3 catatan', 'Link grup WA', 'Alat lainnya']) {
      assert.ok(html.includes(label), `missing ${label}`);
    }
    assert.ok(html.includes('href="/kelola/ev-1~kunci"'), 'missing managePath link');
    assert.doesNotMatch(html, /Buka scanner|Khusus contoh/);
  });

  it('gift notes helpers compute totals, filter properly, and format recap text', () => {
    const items: PortalGiftNoteItem[] = [
      {
        id: 'gn-1',
        senderName: 'Budi Santoso',
        kind: 'TRANSFER',
        amount: 500_000,
        itemName: null,
        notes: 'BCA',
        thankedAt: '2026-12-31T00:00:00.000Z',
        createdAt: '2026-12-31T00:00:00.000Z',
        updatedAt: '2026-12-31T00:00:00.000Z',
      },
      {
        id: 'gn-2',
        senderName: 'Citra Dewi',
        kind: 'CASH',
        amount: 200_000,
        itemName: null,
        notes: null,
        thankedAt: null,
        createdAt: '2026-12-31T00:00:00.000Z',
        updatedAt: '2026-12-31T00:00:00.000Z',
      },
      {
        id: 'gn-3',
        senderName: 'Raka Pratama',
        kind: 'ITEM',
        amount: null,
        itemName: 'Set peralatan makan',
        notes: null,
        thankedAt: null,
        createdAt: '2026-12-31T00:00:00.000Z',
        updatedAt: '2026-12-31T00:00:00.000Z',
      },
    ];

    const summary = summarizeGiftNotes(items);
    assert.deepEqual(summary, {
      totalNotes: 3,
      transferAmount: 500_000,
      cashAmount: 200_000,
      totalAmount: 700_000,
      itemCount: 1,
      thankedCount: 1,
    });
    assert.equal(formatRupiah(700_000), 'Rp 700.000');
    assert.equal(filterGiftNotes(items, 'peralatan', 'semua').length, 1);
    assert.equal(filterGiftNotes(items, '', 'belum-terima-kasih').length, 2);
    assert.equal(filterGiftNotes(items, '', 'ITEM').length, 1);

    const recap = formatGiftRecapText('Rina & Budi', items, summary);
    assert.match(recap, /Catatan Hadiah - Rina & Budi/);
    assert.match(recap, /Total uang masuk: Rp 700\.000/);
    assert.match(recap, /Budi Santoso \(Transfer\): Rp 500\.000 \[Sudah terima kasih\]/);
    assert.match(recap, /Raka Pratama \(Barang\): Set peralatan makan/);
  });

  it('GiftsSection renders empty state, populated summary/list, readOnly mode, and Isi Hadiah link', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(GiftsSection, {
        event: portalEvent(),
        initialData: {
          items: [],
          summary: {
            totalNotes: 0,
            transferAmount: 0,
            cashAmount: 0,
            totalAmount: 0,
            itemCount: 0,
            thankedCount: 0,
          },
        },
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(emptyHtml, /Belum ada catatan/);
    assert.match(emptyHtml, /Catatan pribadi Anda\. Tamu tidak melihatnya\./);
    assert.match(emptyHtml, /href="\/undangan-saya\/ev-1\/data\?bagian=hadiah"/);
    assert.match(emptyHtml, /\+ Catat hadiah/);

    const populatedHtml = renderToStaticMarkup(
      createElement(GiftsSection, {
        event: portalEvent({ readOnly: true }),
        initialData: {
          items: [
            {
              id: 'gn-1',
              senderName: 'Budi Santoso',
              kind: 'TRANSFER',
              amount: 500_000,
              itemName: null,
              notes: 'Transfer Mandiri',
              thankedAt: null,
              createdAt: '2026-12-31T00:00:00.000Z',
              updatedAt: '2026-12-31T00:00:00.000Z',
            },
          ],
          summary: {
            totalNotes: 1,
            transferAmount: 500_000,
            cashAmount: 0,
            totalAmount: 500_000,
            itemCount: 0,
            thankedCount: 0,
          },
        },
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(populatedHtml, /Total uang masuk/);
    assert.match(populatedHtml, /Rp 500\.000/);
    assert.match(populatedHtml, /Budi Santoso/);
    assert.match(populatedHtml, /Belum terima kasih/);
    assert.doesNotMatch(populatedHtml, /\+ Catat hadiah|>Ubah<|>Hapus</);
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
        wishes: [makeWish(), makeWish({ id: 'w-2', message: 'Disembunyikan', hiddenAt: '2026-12-31T01:00:00.000Z' })],
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(wishesReadOnly, /Semoga selalu rukun/);
    assert.match(wishesReadOnly, /1 ucapan tampil di undangan · 1 disembunyikan/);
    assert.match(wishesReadOnly, /Disembunyikan/);
    assert.doesNotMatch(wishesReadOnly, />Hapus<|>Sembunyikan<|>Tampilkan</);

    const wishesEditable = renderToStaticMarkup(
      createElement(WishesSection, {
        event: portalEvent({ readOnly: false }),
        wishes: [
          makeWish({ id: 'w-1', hiddenAt: null }),
          makeWish({ id: 'w-2', message: 'Ucapan tersembunyi', hiddenAt: '2026-12-31T01:00:00.000Z' }),
        ],
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(wishesEditable, />Sembunyikan</);
    assert.match(wishesEditable, />Tampilkan</);
    assert.match(wishesEditable, /prt-wish--hidden/);
  });

  it('GuestsHub excludes hidden wishes from quote preview and count, and GuestListSection shows Ubah pesan WA button only when writable', () => {
    const hubHtml = renderToStaticMarkup(
      createElement(GuestsHub, {
        event: portalEvent(),
        guests: [makeGuest()],
        wishes: [
          makeWish({ id: 'w-hidden', message: 'RAHASIA TERSEMBUNYI', hiddenAt: '2026-12-31T00:00:00.000Z' }),
          makeWish({ id: 'w-visible', message: 'Ucapan tampil publik', hiddenAt: null }),
        ],
        onOpen: () => {},
      }),
    );
    assert.match(hubHtml, /1 ucapan/);
    assert.match(hubHtml, /Ucapan tampil publik/);
    assert.doesNotMatch(hubHtml, /RAHASIA TERSEMBUNYI/);

    const listEditable = renderToStaticMarkup(
      createElement(GuestListSection, {
        event: portalEvent({ readOnly: false }),
        guests: [],
        guestMessageTemplate: 'Halo {nama}',
        onOpenImport: () => {},
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.match(listEditable, /Ubah pesan WA/);

    const listReadOnly = renderToStaticMarkup(
      createElement(GuestListSection, {
        event: portalEvent({ readOnly: true }),
        guests: [],
        onOpenImport: () => {},
        onChanged: async () => {},
        onSignedOut: () => {},
      }),
    );
    assert.doesNotMatch(listReadOnly, /Ubah pesan WA/);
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

    const members = [
      {
        id: 'm-1',
        guestId: 'grp-1',
        memberName: 'Rina Putri',
        response: 'YES' as const,
        pax: 2,
        mealChoice: 'Paket Ayam',
        notes: null,
        createdAt: '2026-12-31T03:00:00.000Z',
        updatedAt: '2026-12-31T03:00:00.000Z',
      },
      {
        id: 'm-2',
        guestId: 'grp-1',
        memberName: 'Dodi Pratama',
        response: 'NO' as const,
        pax: null,
        mealChoice: null,
        notes: null,
        createdAt: '2026-12-31T03:00:00.000Z',
        updatedAt: '2026-12-31T03:00:00.000Z',
      },
    ];
    assert.deepEqual(summarizeGroupMembers(members), {
      totalResponses: 2,
      yesCount: 1,
      yesPax: 2,
      noCount: 1,
    });
    const split = splitGroupGuests([
      makeGuest({ id: 'p-1', kind: 'PERSONAL' }),
      makeGuest({ id: 'grp-1', name: 'Alumni SMA 3', kind: 'GROUP', groupMembers: members }),
    ]);
    assert.equal(split.personalGuests.length, 1);
    assert.equal(split.groupGuests.length, 1);

    const groupHtml = renderToStaticMarkup(
      createElement(GroupLinkSection, {
        event: portalEvent({ isLive: true, readOnly: false }),
        guests: split.groupGuests,
      }),
    );
    assert.match(groupHtml, /Link grup dengan RSVP per orang/);
    assert.match(groupHtml, /Alumni SMA 3/);
    assert.match(groupHtml, /1 hadir \(2 orang\) · 1 tidak hadir/);
    assert.match(groupHtml, /Rina Putri/);
    assert.match(groupHtml, /Hadir · 2 orang/);
    assert.match(groupHtml, /Menu: Paket Ayam/);
    assert.match(groupHtml, /Dodi Pratama/);
    assert.match(groupHtml, /Tidak hadir/);

    const groupReadOnly = renderToStaticMarkup(
      createElement(GroupLinkSection, {
        event: portalEvent({ isLive: false, readOnly: true }),
        guests: split.groupGuests,
      }),
    );
    assert.doesNotMatch(groupReadOnly, /\+ Buat link grup|>Hapus</);
  });

  it('audit fixes: family scanner badge, group meal summary, group filter, and clean group WA URL', () => {
    const familyHubHtml = renderToStaticMarkup(
      createElement(GuestsHub, {
        event: portalEvent({ isActivated: true, familyScannerEnabled: true, readOnly: false }),
        guests: [
          makeGuest({
            id: 'grp-1',
            name: 'Grup Kantor',
            kind: 'GROUP',
            groupMembers: [
              {
                id: 'm-1',
                guestId: 'grp-1',
                memberName: 'Rina',
                response: 'YES',
                pax: 2,
                mealChoice: 'Paket Ayam',
                notes: null,
                createdAt: '2026-12-30T10:00:00.000Z',
                updatedAt: '2026-12-30T10:00:00.000Z',
              },
              {
                id: 'm-2',
                guestId: 'grp-1',
                memberName: 'Bima',
                response: 'YES',
                pax: 1,
                mealChoice: null,
                notes: null,
                createdAt: '2026-12-30T10:05:00.000Z',
                updatedAt: '2026-12-30T10:05:00.000Z',
              },
            ],
          }),
        ],
        wishes: [],
        onOpen: () => {},
      }),
    );
    assert.match(familyHubHtml, /Scanner keluarga aktif/);
    assert.doesNotMatch(familyHubHtml, /Belum aktif/);
    assert.match(familyHubHtml, /2 akan hadir/);

    const groupGuest = makeGuest({
      id: 'grp-2',
      name: 'Alumni SMA',
      kind: 'GROUP',
      groupMembers: [
        {
          id: 'm-1',
          guestId: 'grp-2',
          memberName: 'Siti',
          response: 'YES',
          pax: 2,
          mealChoice: 'Daging',
          notes: null,
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:00.000Z',
        },
        {
          id: 'm-2',
          guestId: 'grp-2',
          memberName: 'Tono',
          response: 'YES',
          pax: 1,
          mealChoice: null,
          notes: null,
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:00.000Z',
        },
      ],
    });
    const meals = summarizeMealChoices([groupGuest], ['Ayam', 'Daging']);
    assert.equal(meals.totalSelectedPax, 2);
    assert.equal(meals.totalSelectedGuests, 1);
    assert.equal(meals.unselectedAttendingPax, 1);
    assert.equal(meals.groups.find((g) => g.option === 'Daging')?.guests[0].name, 'Siti (Alumni SMA)');

    assert.equal(filterGuests([groupGuest], '', 'hadir').length, 1);
    assert.equal(filterGuests([groupGuest], '', 'menunggu').length, 0);
    assert.equal(filterGuests([groupGuest], 'siti', 'semua').length, 1);

    const waMsg = generateGroupInvitationShareMessage(
      'Alumni SMA',
      'Rina & Bagas',
      'https://irvite.id/i/abc123',
      'formal',
    );
    assert.ok(waMsg.includes('https://irvite.id/i/abc123'));
    assert.ok(!waMsg.includes('?to='));
  });
});
