import { WEDDING_PACKAGE_CATALOG } from 'pricing';
import type { PortalEvent } from '../portal-api';

export interface PortalGuestInvitation {
  id: string;
  uniqueCode: string;
  status: string;
  rsvpPax: number | null;
  mealChoice?: string | null;
  updatedAt: string;
}

export type GuestKind = 'PERSONAL' | 'GROUP';

export interface PortalGroupMemberItem {
  id: string;
  guestId: string;
  memberName: string;
  response: 'YES' | 'NO';
  pax: number | null;
  mealChoice: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PortalGroupSummary {
  totalResponses: number;
  yesCount: number;
  yesPax: number;
  noCount: number;
}

export function summarizeGroupMembers(
  members: PortalGroupMemberItem[] = [],
): PortalGroupSummary {
  let yesCount = 0;
  let yesPax = 0;
  let noCount = 0;

  for (const m of members) {
    if (m.response === 'YES') {
      yesCount += 1;
      yesPax += typeof m.pax === 'number' && m.pax > 0 ? m.pax : 1;
    } else if (m.response === 'NO') {
      noCount += 1;
    }
  }

  return {
    totalResponses: members.length,
    yesCount,
    yesPax,
    noCount,
  };
}

export function splitGroupGuests(guests: PortalGuestItem[]): {
  personalGuests: PortalGuestItem[];
  groupGuests: PortalGuestItem[];
} {
  const personalGuests: PortalGuestItem[] = [];
  const groupGuests: PortalGuestItem[] = [];
  for (const g of guests) {
    if (g.kind === 'GROUP') groupGuests.push(g);
    else personalGuests.push(g);
  }
  return { personalGuests, groupGuests };
}

export interface PortalGuestItem {
  id: string;
  name: string;
  kind?: GuestKind;
  groupMembers?: PortalGroupMemberItem[];
  category: string;
  phoneNumber: string | null;
  email: string | null;
  tableNumber: string | null;
  maxPax: number;
  customGreeting: string | null;
  createdAt: string;
  invitation: PortalGuestInvitation | null;
  isWaSent: boolean;
  hasAttended: boolean;
}

export interface PortalWishItem {
  id: string;
  name: string;
  message: string;
  hiddenAt?: string | null;
  createdAt: string;
}

export interface PortalGuestsStats {
  totalGuests: number;
  totalPax: number;
  waSentCount: number;
  waPendingCount: number;
  rsvpYesCount: number;
  rsvpYesPax: number;
  rsvpNoCount: number;
  rsvpPendingCount: number;
  attendedCount: number;
  wishesCount: number;
  giftNotesCount?: number;
}

export interface PortalGuestsResponse {
  event: {
    id: string;
    title: string;
    slug: string;
    eventDate: string;
    status: string;
    locationDetails: string | null;
    mealOptions?: string[];
    guestMessageTemplate?: string | null;
  };
  stats: PortalGuestsStats;
  guests: PortalGuestItem[];
  wishes: PortalWishItem[];
}

export interface ClientAttendanceGuest {
  id: string;
  name: string;
  category: string;
  customGreeting: string | null;
  maxPax: number;
  tableNumber: string | null;
  code: string | null;
  isCheckedIn: boolean;
  scannedPax: number;
  remainingPax: number;
  scannedAt: string | null;
  scannerSource?: 'STAFF' | 'FAMILY' | null;
  rsvpStatus: string;
  rsvpPax: number | null;
}

export interface ClientAttendanceResponse {
  event: {
    id: string;
    title: string;
    slug: string;
    eventDate: string;
    status: string;
  };
  summary: {
    totalGuests: number;
    totalInvitedPax: number;
    checkedInGuests: number;
    checkedInPax: number;
    remainingPax: number;
    checkInRate: number;
    recentCheckInsCount: number;
    lastRefreshedAt: string;
  };
  categories: Array<{
    category: string;
    totalGuests: number;
    checkedInGuests: number;
    totalPax: number;
    checkedInPax: number;
    rate: number;
  }>;
  recentCheckIns: Array<{
    id: string;
    guestId: string;
    guestName: string;
    category: string;
    customGreeting: string | null;
    scannedPax: number;
    maxPax: number;
    scannedAt: string;
    scannerSource?: 'STAFF' | 'FAMILY' | null;
  }>;
  guests: ClientAttendanceGuest[];
}

export type AttendancePhase = 'before' | 'today' | 'after';
export type GuestbookMode = 'staff' | 'family' | 'inactive';
export type GuestFilter = 'semua' | 'belum' | 'hadir' | 'tidak' | 'menunggu';
export type GuestSection =
  | 'hub'
  | 'daftar'
  | 'hadir'
  | 'buku'
  | 'meja'
  | 'ucapan'
  | 'hadiah'
  | 'link'
  | 'impor';

export type GiftNoteKind = 'TRANSFER' | 'CASH' | 'ITEM';
export type GiftNoteFilter = 'semua' | GiftNoteKind | 'belum-terima-kasih';

export interface PortalGiftNoteItem {
  id: string;
  senderName: string;
  kind: GiftNoteKind;
  amount: number | null;
  itemName: string | null;
  notes: string | null;
  thankedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PortalGiftNotesSummary {
  totalNotes: number;
  transferAmount: number;
  cashAmount: number;
  totalAmount: number;
  itemCount: number;
  thankedCount: number;
}

export interface PortalGiftNotesResponse {
  items: PortalGiftNoteItem[];
  summary: PortalGiftNotesSummary;
}

export const GIFT_NOTE_KINDS: { value: GiftNoteKind; label: string }[] = [
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'CASH', label: 'Tunai' },
  { value: 'ITEM', label: 'Barang' },
];

export function giftKindLabel(kind: string): string {
  return GIFT_NOTE_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function summarizeGiftNotes(
  items: PortalGiftNoteItem[],
): PortalGiftNotesSummary {
  let transferAmount = 0;
  let cashAmount = 0;
  let itemCount = 0;
  let thankedCount = 0;

  for (const item of items) {
    if (item.kind === 'TRANSFER' && typeof item.amount === 'number') {
      transferAmount += item.amount;
    } else if (item.kind === 'CASH' && typeof item.amount === 'number') {
      cashAmount += item.amount;
    } else if (item.kind === 'ITEM') {
      itemCount += 1;
    }
    if (item.thankedAt) {
      thankedCount += 1;
    }
  }

  return {
    totalNotes: items.length,
    transferAmount,
    cashAmount,
    totalAmount: transferAmount + cashAmount,
    itemCount,
    thankedCount,
  };
}

export function filterGiftNotes(
  items: PortalGiftNoteItem[],
  query: string,
  filter: GiftNoteFilter,
): PortalGiftNoteItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'belum-terima-kasih' && item.thankedAt) return false;
    if (
      (filter === 'TRANSFER' || filter === 'CASH' || filter === 'ITEM') &&
      item.kind !== filter
    ) {
      return false;
    }
    if (!q) return true;
    const hay = `${item.senderName} ${item.itemName ?? ''} ${item.notes ?? ''} ${giftKindLabel(item.kind)}`.toLowerCase();
    return hay.includes(q);
  });
}

export function formatGiftRecapText(
  eventTitle: string,
  items: PortalGiftNoteItem[],
  summary: PortalGiftNotesSummary,
): string {
  const lines = [
    `Catatan Hadiah - ${eventTitle}`,
    `Total uang masuk: ${formatRupiah(summary.totalAmount)} (Transfer ${formatRupiah(summary.transferAmount)}, Tunai ${formatRupiah(summary.cashAmount)})`,
    `Kado barang: ${summary.itemCount} barang`,
    `Ucapan terima kasih: ${summary.thankedCount} dari ${summary.totalNotes}`,
  ];
  if (items.length > 0) {
    lines.push('');
    for (const item of items) {
      const value =
        item.kind === 'ITEM'
          ? item.itemName || 'Barang'
          : item.amount !== null
            ? formatRupiah(item.amount)
            : '-';
      const thanked = item.thankedAt ? ' [Sudah terima kasih]' : '';
      lines.push(`- ${item.senderName} (${giftKindLabel(item.kind)}): ${value}${thanked}`);
    }
  }
  return lines.join('\n');
}

const HOME_ZONE = 'Asia/Jakarta';

function jakartaDay(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: HOME_ZONE });
}

/** Compares event calendar date against now in WIB (Asia/Jakarta). */
export function resolveAttendancePhase(
  eventDateIso: string,
  now: Date = new Date(),
): AttendancePhase {
  const target = new Date(eventDateIso);
  if (Number.isNaN(target.getTime())) return 'before';
  const targetDay = jakartaDay(target);
  const today = jakartaDay(now);
  if (today < targetDay) return 'before';
  if (today === targetDay) return 'today';
  return 'after';
}

/** Polls live attendance every 10s ONLY on event day while tab is visible. */
export function shouldPollAttendance(
  phase: AttendancePhase,
  visibilityState: string,
): boolean {
  return phase === 'today' && visibilityState === 'visible';
}

/**
 * Family scanner opened by admin takes priority (unless event is read-only/expired);
 * otherwise staff packages show "Ditangani petugas IRVITE", and others show "Belum aktif".
 */
export function resolveGuestbookMode(
  event: Pick<PortalEvent, 'isActivated' | 'order' | 'familyScannerEnabled' | 'readOnly'>,
): GuestbookMode {
  if (event.familyScannerEnabled && !event.readOnly) return 'family';
  if (!event.isActivated || !event.order) return 'inactive';
  const code = (event.order.packageCode || '').toUpperCase();
  if (code === 'GOLD' || code === 'PLATINUM') return 'staff';
  const catalog = WEDDING_PACKAGE_CATALOG as Record<string, { includedPetugas?: number } | undefined>;
  const included = catalog[code]?.includedPetugas ?? 0;
  return included > 0 ? 'staff' : 'inactive';
}

/** Fast client-side filter safe for 1,000+ guests. */
export function filterGuests(
  guests: PortalGuestItem[],
  query: string,
  filter: GuestFilter,
): PortalGuestItem[] {
  const q = query.trim().toLowerCase();
  return guests.filter((g) => {
    const isGroup = g.kind === 'GROUP';
    const groupSummary = isGroup ? summarizeGroupMembers(g.groupMembers ?? []) : null;
    if (filter === 'belum' && g.isWaSent) return false;
    if (filter === 'hadir') {
      if (isGroup) {
        if ((groupSummary?.yesCount ?? 0) === 0) return false;
      } else if (g.invitation?.status !== 'RSVP_YES') {
        return false;
      }
    }
    if (filter === 'tidak') {
      if (isGroup) {
        if ((groupSummary?.noCount ?? 0) === 0 || (groupSummary?.yesCount ?? 0) > 0) {
          return false;
        }
      } else if (g.invitation?.status !== 'RSVP_NO') {
        return false;
      }
    }
    if (filter === 'menunggu') {
      if (isGroup) {
        if ((g.groupMembers ?? []).length > 0) return false;
      } else if (
        g.invitation?.status === 'RSVP_YES' ||
        g.invitation?.status === 'RSVP_NO'
      ) {
        return false;
      }
    }
    if (!q) return true;
    const memberText = isGroup
      ? (g.groupMembers ?? []).map((m) => `${m.memberName} ${m.mealChoice ?? ''}`).join(' ')
      : '';
    const hay = `${g.name} ${g.phoneNumber ?? ''} ${g.tableNumber ?? ''} ${g.category} ${g.invitation?.mealChoice ?? ''} ${memberText}`.toLowerCase();
    return hay.includes(q);
  });
}

export interface TableGroup {
  table: string;
  guests: PortalGuestItem[];
  expectedPax: number;
}

export interface MealChoiceGroup {
  option: string;
  guestCount: number;
  paxCount: number;
  guests: PortalGuestItem[];
  isRemoved?: boolean;
}

export interface MealSummary {
  groups: MealChoiceGroup[];
  totalSelectedGuests: number;
  totalSelectedPax: number;
  unselectedAttendingGuests: number;
  unselectedAttendingPax: number;
}

/** Summarizes guest meal choices by option (excludes RSVP_NO). */
export function summarizeMealChoices(
  guests: PortalGuestItem[],
  mealOptions: string[],
): MealSummary {
  const groups: MealChoiceGroup[] = mealOptions.map((option) => ({
    option,
    guestCount: 0,
    paxCount: 0,
    guests: [],
  }));
  const byKey = new Map<string, MealChoiceGroup>();
  for (const group of groups) {
    byKey.set(group.option.toLowerCase(), group);
  }

  let totalSelectedGuests = 0;
  let totalSelectedPax = 0;
  let unselectedAttendingGuests = 0;
  let unselectedAttendingPax = 0;

  const recordSelection = (
    rawChoice: string,
    pax: number,
    entry: PortalGuestItem,
    isAttendingWithoutChoice: boolean,
  ) => {
    if (rawChoice) {
      const key = rawChoice.toLowerCase();
      let bucket = byKey.get(key);
      if (!bucket) {
        bucket = {
          option: rawChoice,
          guestCount: 0,
          paxCount: 0,
          guests: [],
          isRemoved: true,
        };
        byKey.set(key, bucket);
        groups.push(bucket);
      }
      bucket.guestCount += 1;
      bucket.paxCount += pax;
      bucket.guests.push(entry);
      totalSelectedGuests += 1;
      totalSelectedPax += pax;
    } else if (isAttendingWithoutChoice) {
      unselectedAttendingGuests += 1;
      unselectedAttendingPax += pax;
    }
  };

  for (const guest of guests) {
    if (guest.kind === 'GROUP') {
      for (const member of guest.groupMembers ?? []) {
        if (member.response !== 'YES') continue;
        const memberPax = member.pax && member.pax > 0 ? member.pax : 1;
        const rawChoice = (member.mealChoice ?? '').trim();
        recordSelection(
          rawChoice,
          memberPax,
          {
            ...guest,
            id: `${guest.id}:${member.id}`,
            name: `${member.memberName} (${guest.name})`,
          },
          true,
        );
      }
      continue;
    }

    if (guest.invitation?.status === 'RSVP_NO') continue;
    const pax = guest.invitation?.rsvpPax || guest.maxPax || 1;
    const rawChoice = (guest.invitation?.mealChoice ?? '').trim();
    recordSelection(
      rawChoice,
      pax,
      guest,
      guest.invitation?.status === 'RSVP_YES',
    );
  }

  return {
    groups,
    totalSelectedGuests,
    totalSelectedPax,
    unselectedAttendingGuests,
    unselectedAttendingPax,
  };
}

/** Formats a clean Indonesian meal recap text suitable for sharing with caterers. */
export function formatMealRecapText(
  eventTitle: string,
  summary: MealSummary,
): string {
  const lines = [`Rekap Menu - ${eventTitle}`];
  for (const group of summary.groups) {
    const tag = group.isRemoved ? ' (menu lama)' : '';
    lines.push(
      `- ${group.option}${tag}: ${group.paxCount} porsi (${group.guestCount} undangan)`,
    );
  }
  lines.push(
    `Total sudah memilih: ${summary.totalSelectedPax} porsi (${summary.totalSelectedGuests} undangan)`,
  );
  if (summary.unselectedAttendingGuests > 0) {
    lines.push(
      `Belum memilih (sudah RSVP hadir): ${summary.unselectedAttendingPax} orang (${summary.unselectedAttendingGuests} undangan)`,
    );
  }
  return lines.join('\n');
}

/** Groups guests with a non-empty tableNumber, sorted naturally. */
export function groupGuestsByTable(guests: PortalGuestItem[]): TableGroup[] {
  const map = new Map<string, PortalGuestItem[]>();
  for (const guest of guests) {
    const table = (guest.tableNumber ?? '').trim();
    if (!table) continue;
    const bucket = map.get(table);
    if (bucket) bucket.push(guest);
    else map.set(table, [guest]);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b, 'id', { numeric: true }))
    .map(([table, list]) => ({
      table,
      guests: list,
      expectedPax: list
        .filter((g) => g.invitation?.status !== 'RSVP_NO')
        .reduce((sum, g) => sum + (g.invitation?.rsvpPax || g.maxPax || 1), 0),
    }));
}

/** True when the new client guest API route has not been deployed yet. */
export function isNewGuestsApiMissing(status: number): boolean {
  return status === 404;
}

export const GUEST_CATEGORIES: { value: string; label: string }[] = [
  { value: 'REGULAR', label: 'Regular' },
  { value: 'VIP', label: 'VIP' },
  { value: 'VVIP', label: 'VVIP' },
  { value: 'FAMILY', label: 'Keluarga' },
  { value: 'COLLEAGUE', label: 'Rekan kerja' },
  { value: 'FRIEND', label: 'Teman' },
  { value: 'CREW_VENDOR', label: 'Kru / Vendor' },
];

export function guestCategoryLabel(category: string): string {
  return GUEST_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

export function rsvpLabel(status?: string | null): { tone: 'ok' | 'no' | 'mt'; label: string } {
  if (status === 'RSVP_YES') return { tone: 'ok', label: 'Hadir' };
  if (status === 'RSVP_NO') return { tone: 'no', label: 'Tidak hadir' };
  return { tone: 'mt', label: 'Belum menjawab' };
}
