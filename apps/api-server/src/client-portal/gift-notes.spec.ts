import { BadRequestException } from '@nestjs/common';
import {
  MAX_GIFT_AMOUNT,
  normalizeGiftNoteCreate,
  normalizeGiftNoteUpdate,
  summarizeGiftNoteRows,
} from './gift-notes';

describe('gift-notes helpers (Tahap 5.3)', () => {
  describe('normalizeGiftNoteCreate', () => {
    it('sanitizes text fields and sets thankedAt when thanked is true', () => {
      const created = normalizeGiftNoteCreate({
        senderName: '  <b>Budi   Santoso</b>  ',
        kind: 'TRANSFER',
        amount: 500_000,
        notes: '  <i>Semoga bahagia</i>  ',
        thanked: true,
      });

      expect(created.senderName).toBe('Budi Santoso');
      expect(created.kind).toBe('TRANSFER');
      expect(created.amount).toBe(500_000);
      expect(created.itemName).toBeNull();
      expect(created.notes).toBe('Semoga bahagia');
      expect(created.thankedAt).toBeInstanceOf(Date);
    });

    it('rejects empty senderName, invalid kind, invalid amount, or ITEM without itemName', () => {
      expect(() =>
        normalizeGiftNoteCreate({ senderName: '<b></b>', kind: 'CASH' }),
      ).toThrow(BadRequestException);

      expect(() =>
        normalizeGiftNoteCreate({ senderName: 'A', kind: 'CRYPTO' }),
      ).toThrow(BadRequestException);

      expect(() =>
        normalizeGiftNoteCreate({
          senderName: 'A',
          kind: 'TRANSFER',
          amount: -100,
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        normalizeGiftNoteCreate({
          senderName: 'A',
          kind: 'TRANSFER',
          amount: MAX_GIFT_AMOUNT + 1,
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        normalizeGiftNoteCreate({
          senderName: 'A',
          kind: 'ITEM',
          itemName: '   ',
        }),
      ).toThrow(BadRequestException);
    });

    it('accepts valid ITEM note without amount', () => {
      const created = normalizeGiftNoteCreate({
        senderName: 'Citra',
        kind: 'ITEM',
        itemName: 'Set peralatan makan',
      });
      expect(created.kind).toBe('ITEM');
      expect(created.amount).toBeNull();
      expect(created.itemName).toBe('Set peralatan makan');
      expect(created.thankedAt).toBeNull();
    });
  });

  describe('normalizeGiftNoteUpdate', () => {
    const existingDate = new Date('2026-12-30T00:00:00.000Z');
    const existing = {
      senderName: 'Budi',
      kind: 'TRANSFER',
      amount: 300_000,
      itemName: null,
      notes: 'Dari keluarga',
      thankedAt: existingDate,
    };

    it('keeps existing thankedAt on thanked: true and clears it on thanked: false', () => {
      expect(
        normalizeGiftNoteUpdate({ thanked: true }, existing).thankedAt,
      ).toBe(existingDate);
      expect(
        normalizeGiftNoteUpdate({ thanked: false }, existing).thankedAt,
      ).toBeNull();
    });

    it('requires itemName when switching kind to ITEM', () => {
      expect(() => normalizeGiftNoteUpdate({ kind: 'ITEM' }, existing)).toThrow(
        BadRequestException,
      );

      const switched = normalizeGiftNoteUpdate(
        { kind: 'ITEM', itemName: 'Blender', amount: null },
        existing,
      );
      expect(switched.kind).toBe('ITEM');
      expect(switched.itemName).toBe('Blender');
      expect(switched.amount).toBeNull();
    });
  });

  describe('summarizeGiftNoteRows', () => {
    it('separates transfer, cash, item counts, and thanked count accurately', () => {
      const summary = summarizeGiftNoteRows([
        { kind: 'TRANSFER', amount: 500_000, thankedAt: new Date() },
        { kind: 'TRANSFER', amount: 250_000, thankedAt: null },
        { kind: 'CASH', amount: 200_000, thankedAt: new Date() },
        { kind: 'ITEM', amount: null, thankedAt: null },
        { kind: 'ITEM', amount: 150_000, thankedAt: new Date() },
      ]);

      expect(summary).toEqual({
        totalNotes: 5,
        transferAmount: 750_000,
        cashAmount: 200_000,
        totalAmount: 950_000,
        itemCount: 2,
        thankedCount: 3,
      });
    });
  });
});
