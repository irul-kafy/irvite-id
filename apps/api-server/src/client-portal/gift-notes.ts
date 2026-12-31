import { BadRequestException } from '@nestjs/common';

export const GIFT_NOTE_KINDS = ['TRANSFER', 'CASH', 'ITEM'] as const;
export type GiftNoteKind = (typeof GIFT_NOTE_KINDS)[number];

export const MAX_GIFT_NOTES_PER_EVENT = 2000;
export const MAX_GIFT_AMOUNT = 2_000_000_000;

export function sanitizeGiftText(raw: string, maxLen: number): string {
  return raw
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function parseKind(raw: unknown): GiftNoteKind {
  if (
    typeof raw === 'string' &&
    (GIFT_NOTE_KINDS as readonly string[]).includes(raw)
  ) {
    return raw as GiftNoteKind;
  }
  throw new BadRequestException('Jenis hadiah tidak valid.');
}

function parseAmount(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  if (
    typeof raw !== 'number' ||
    !Number.isInteger(raw) ||
    raw < 0 ||
    raw > MAX_GIFT_AMOUNT
  ) {
    throw new BadRequestException(
      `Nominal hadiah harus berupa bilangan bulat antara 0 hingga ${MAX_GIFT_AMOUNT}.`,
    );
  }
  return raw;
}

export interface GiftNoteCreateInput {
  senderName?: unknown;
  kind?: unknown;
  amount?: unknown;
  itemName?: unknown;
  notes?: unknown;
  thanked?: boolean;
}

export interface NormalizedGiftNoteData {
  senderName: string;
  kind: GiftNoteKind;
  amount: number | null;
  itemName: string | null;
  notes: string | null;
  thankedAt: Date | null;
}

export function normalizeGiftNoteCreate(
  input: GiftNoteCreateInput,
): NormalizedGiftNoteData {
  const senderName =
    typeof input.senderName === 'string'
      ? sanitizeGiftText(input.senderName, 120)
      : '';
  if (!senderName) {
    throw new BadRequestException('Nama pengirim wajib diisi.');
  }

  const kind = parseKind(input.kind);
  const amount = parseAmount(input.amount);
  const itemName =
    typeof input.itemName === 'string'
      ? sanitizeGiftText(input.itemName, 160) || null
      : null;

  if (kind === 'ITEM' && !itemName) {
    throw new BadRequestException('Nama barang hadiah wajib diisi.');
  }

  const notes =
    typeof input.notes === 'string'
      ? sanitizeGiftText(input.notes, 500) || null
      : null;

  return {
    senderName,
    kind,
    amount,
    itemName,
    notes,
    thankedAt: input.thanked ? new Date() : null,
  };
}

export interface ExistingGiftNote {
  senderName: string;
  kind: string;
  amount: number | null;
  itemName: string | null;
  notes: string | null;
  thankedAt: Date | null;
}

export function normalizeGiftNoteUpdate(
  input: GiftNoteCreateInput,
  existing: ExistingGiftNote,
): NormalizedGiftNoteData {
  const senderName =
    input.senderName !== undefined
      ? typeof input.senderName === 'string'
        ? sanitizeGiftText(input.senderName, 120)
        : ''
      : existing.senderName;
  if (!senderName) {
    throw new BadRequestException('Nama pengirim wajib diisi.');
  }

  const kind =
    input.kind !== undefined ? parseKind(input.kind) : parseKind(existing.kind);

  const amount =
    input.amount !== undefined ? parseAmount(input.amount) : existing.amount;

  const itemName =
    input.itemName !== undefined
      ? typeof input.itemName === 'string'
        ? sanitizeGiftText(input.itemName, 160) || null
        : null
      : existing.itemName;

  if (kind === 'ITEM' && !itemName) {
    throw new BadRequestException('Nama barang hadiah wajib diisi.');
  }

  const notes =
    input.notes !== undefined
      ? typeof input.notes === 'string'
        ? sanitizeGiftText(input.notes, 500) || null
        : null
      : existing.notes;

  const thankedAt =
    input.thanked === undefined
      ? existing.thankedAt
      : input.thanked
        ? (existing.thankedAt ?? new Date())
        : null;

  return {
    senderName,
    kind,
    amount,
    itemName,
    notes,
    thankedAt,
  };
}

export interface GiftNoteSummaryRow {
  kind: string;
  amount: number | null;
  thankedAt: Date | string | null;
}

export interface GiftNotesSummary {
  totalNotes: number;
  transferAmount: number;
  cashAmount: number;
  totalAmount: number;
  itemCount: number;
  thankedCount: number;
}

export function summarizeGiftNoteRows(
  items: GiftNoteSummaryRow[],
): GiftNotesSummary {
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
