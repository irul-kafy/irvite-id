/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/require-await, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { Test, TestingModule } from '@nestjs/testing';
import { GuestsImportService } from './guests-import.service';
import { PrismaService } from '../database/prisma.service';
import { InvitationsService } from '../invitations/invitations.service';
import { Role, Prisma } from 'database';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CLIENT_ACTOR } from '../events/event-access';
import * as ExcelJS from 'exceljs';

describe('GuestsImportService', () => {
  let service: GuestsImportService;
  let prisma: any;
  let invitationsService: any;

  const mockPrisma = {
    event: {
      findFirst: jest.fn(),
    },
    order: {
      findUnique: jest.fn(),
    },
    guest: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    invitation: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  // Transaction client used by the chunked insert path (P3) and the quota lock (P20).
  const makeTx = (
    overrides: {
      existingCount?: number;
      guestCreateMany?: jest.Mock;
      invitationCreateMany?: jest.Mock;
    } = {},
  ) => ({
    // The locked guest read returns one row per guest; the other raw query is
    // the order lock.
    $queryRaw: jest.fn().mockImplementation((sql: TemplateStringsArray) =>
      Promise.resolve(
        sql.join('?').includes('FROM guests')
          ? Array.from({ length: overrides.existingCount ?? 0 }, (_, i) => ({
              id: `g-${i}`,
            }))
          : [{ id: 'order-1' }],
      ),
    ),
    guest: {
      count: jest.fn(),
      createMany:
        overrides.guestCreateMany ??
        jest
          .fn()
          .mockImplementation(async ({ data }: any) => ({
            count: data.length,
          })),
      create: jest.fn().mockResolvedValue({ id: 'g-single' }),
    },
    invitation: {
      createMany:
        overrides.invitationCreateMany ??
        jest
          .fn()
          .mockImplementation(async ({ data }: any) => ({
            count: data.length,
          })),
    },
  });

  const mockInvitationsService = {
    generateSecureCode: jest.fn().mockReturnValue('testUniqueCode22Chars!'),
    createInvitationWithRetry: jest
      .fn()
      .mockImplementation(async (_prisma, data) => ({
        id: 'inv-new-1',
        uniqueCode: 'testUniqueCode22Chars!',
        guestId: data.guestId,
        eventId: data.eventId,
      })),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.order.findUnique.mockReset();
    mockPrisma.$transaction.mockReset();
    mockPrisma.$transaction.mockImplementation(async (cb: any) => cb(makeTx()));
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GuestsImportService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: InvitationsService, useValue: mockInvitationsService },
      ],
    }).compile();

    service = module.get<GuestsImportService>(GuestsImportService);
    prisma = module.get<PrismaService>(PrismaService);
    invitationsService = module.get<InvitationsService>(InvitationsService);
  });

  describe('assertEventAccessible', () => {
    it('throws ForbiddenException for STAFF', async () => {
      await expect(
        service.assertEventAccessible('ev-1', 'user-1', Role.STAFF),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows SUPER_ADMIN if event exists', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      await expect(
        service.assertEventAccessible('ev-1', 'admin-1', Role.SUPER_ADMIN),
      ).resolves.toEqual({ id: 'ev-1' });
      expect(mockPrisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'ev-1' } }),
      );
    });

    it('allows ADMIN if event is owned by ADMIN (tenant isolation)', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      await expect(
        service.assertEventAccessible('ev-1', 'owner-1', Role.ADMIN),
      ).resolves.toEqual({ id: 'ev-1' });
      expect(mockPrisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'ev-1', userId: 'owner-1' } }),
      );
    });

    it('throws NotFoundException if event does not exist or not owned', async () => {
      mockPrisma.event.findFirst.mockResolvedValue(null);
      await expect(
        service.assertEventAccessible('ev-1', 'wrong-user', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('previewFile', () => {
    async function createCsvBuffer(csvText: string): Promise<Buffer> {
      return Buffer.from(csvText, 'utf8');
    }

    it('previews CSV and flags duplicate matching database', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([
        {
          id: 'g-old',
          name: 'Budi Santoso',
          phoneNumber: '6281234567890',
          email: 'budi@test.com',
        },
      ]);

      const csv =
        'Nama Tamu,Kategori,No. WhatsApp\nBudi Santoso,VIP,081234567890\nSiti,REGULAR,08199999999';
      const buffer = await createCsvBuffer(csv);

      const res = await service.previewFile(
        'ev-1',
        'u-1',
        Role.ADMIN,
        buffer,
        'guests.csv',
      );

      expect(res.summary.total).toBe(2);
      expect(res.summary.validCount).toBe(1);
      expect(res.summary.duplicateCount).toBe(1);

      expect(res.rows[0].status).toBe('POSSIBLE_DUPLICATE');
      expect(res.rows[0].isDuplicate).toBe(true);

      expect(res.rows[1].status).toBe('VALID');
      expect(res.rows[1].isDuplicate).toBe(false);
    });
  });

  describe('confirmImport', () => {
    it('performs partial import with atomic transactions and skips duplicate when importAnyway is false', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([
        {
          id: 'g-dup',
          name: 'Budi Santoso',
          phoneNumber: '6281234567890',
          email: null,
        },
      ]);

      const dto = {
        rows: [
          {
            sourceRow: 2,
            name: 'Budi Santoso', // duplicate
            category: 'VIP',
            phoneNumber: '081234567890',
            importAnyway: false,
          },
          {
            sourceRow: 3,
            name: 'Andi Wijaya', // valid
            category: 'REGULAR',
            phoneNumber: '081987654321',
            maxPax: 2,
          },
          {
            sourceRow: 4,
            name: '', // invalid
            category: 'REGULAR',
          },
        ],
      };

      const result = await service.confirmImport(
        'ev-1',
        'u-1',
        Role.ADMIN,
        dto,
      );

      expect(result.totalProcessed).toBe(3);
      expect(result.importedCount).toBe(1); // Andi Wijaya
      expect(result.skippedDuplicateCount).toBe(1); // Budi Santoso
      expect(result.invalidCount).toBe(1); // Empty name

      expect(result.results[0].status).toBe('SKIPPED_DUPLICATE');
      expect(result.results[1].status).toBe('IMPORTED');
      expect(result.results[1].uniqueCode).toBe('testUniqueCode22Chars!');
      expect(result.results[2].status).toBe('INVALID');
    });

    it('imports name-only duplicate row when importAnyway is true, but still blocks phone number duplicate even when importAnyway is true', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([
        {
          id: 'g-dup',
          name: 'Budi Santoso',
          phoneNumber: '6281234567890',
          email: null,
        },
      ]);

      const dto = {
        rows: [
          {
            sourceRow: 2,
            name: 'Budi Santoso',
            category: 'VIP',
            phoneNumber: '081999888777', // Different phone, same name -> allowed with importAnyway: true
            importAnyway: true,
          },
          {
            sourceRow: 3,
            name: 'Tamu Lain',
            category: 'REGULAR',
            phoneNumber: '081234567890', // Same phone as existing -> blocked even with importAnyway: true
            importAnyway: true,
          },
        ],
      };

      const result = await service.confirmImport(
        'ev-1',
        'u-1',
        Role.ADMIN,
        dto,
      );
      expect(result.importedCount).toBe(1);
      expect(result.skippedDuplicateCount).toBe(1);
      expect(result.results[0].status).toBe('IMPORTED');
      expect(result.results[1].status).toBe('SKIPPED_DUPLICATE');
    });

    it('records FAILED status when transaction fails without breaking other rows', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([]);

      // The chunk transaction fails, so the service falls back to per-row
      // inserts: first row fails, second succeeds.
      let callCount = 0;
      mockPrisma.$transaction.mockImplementation(async (cb: any) => {
        callCount++;
        if (callCount <= 2) {
          throw new Error('Database error on guest creation');
        }
        return cb(makeTx());
      });

      const dto = {
        rows: [
          { sourceRow: 2, name: 'Fail Guest' },
          { sourceRow: 3, name: 'Success Guest' },
        ],
      };

      const result = await service.confirmImport(
        'ev-1',
        'u-1',
        Role.ADMIN,
        dto,
      );
      expect(result.failedCount).toBe(1);
      expect(result.importedCount).toBe(1);
      expect(result.results[0].status).toBe('FAILED');
      expect(result.results[0].reason).toContain('Database error');
      expect(result.results[1].status).toBe('IMPORTED');
    });

    it('validates category against fixed allowed list at confirm (KELUARGA -> FAMILY valid, unknown category invalid)', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([]);

      const dto = {
        rows: [
          { sourceRow: 2, name: 'Valid Cat', category: 'KELUARGA' },
          { sourceRow: 3, name: 'Invalid Cat', category: 'NOT_A_VALID_CAT' },
        ],
      };

      const result = await service.confirmImport(
        'ev-1',
        'u-1',
        Role.ADMIN,
        dto,
      );
      expect(result.importedCount).toBe(1);
      expect(result.invalidCount).toBe(1);
      expect(result.results[0].status).toBe('IMPORTED');
      expect(result.results[0].category).toBe('FAMILY');
      expect(result.results[1].status).toBe('INVALID');
      expect(result.results[1].reason).toContain('INVALID_CATEGORY');
    });

    it('covers all source rows and accurately counts 143 imported, 5 invalid, 2 skipped duplicates', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([
        {
          id: 'ex-1',
          name: 'Existing Dup 1',
          phoneNumber: '628999999001',
          email: null,
        },
        {
          id: 'ex-2',
          name: 'Existing Dup 2',
          phoneNumber: '628999999002',
          email: null,
        },
      ]);

      const rows: any[] = [];
      for (let i = 1; i <= 143; i++) {
        rows.push({
          sourceRow: i,
          name: 'Guest Valid ' + i,
          category: 'REGULAR',
          phoneNumber: '08110000' + String(i).padStart(4, '0'),
          maxPax: 1,
        });
      }
      rows.push({ sourceRow: 144, name: '', category: 'VIP' });
      rows.push({ sourceRow: 145, name: 'Bad Phone', phoneNumber: '123' });
      rows.push({ sourceRow: 146, name: 'Bad Email', email: 'not-an-email' });
      rows.push({ sourceRow: 147, name: 'Bad Pax', maxPax: 99 });
      rows.push({ sourceRow: 148, name: 'Bad Cat', category: 'C'.repeat(51) });
      rows.push({
        sourceRow: 149,
        name: 'Existing Dup 1',
        phoneNumber: '08999999001',
        importAnyway: false,
      });
      rows.push({
        sourceRow: 150,
        name: 'Existing Dup 2',
        phoneNumber: '08999999002',
        importAnyway: false,
      });

      const result = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows,
      });
      expect(result.totalProcessed).toBe(150);
      expect(result.importedCount).toBe(143);
      expect(result.invalidCount).toBe(5);
      expect(result.skippedDuplicateCount).toBe(2);
      expect(result.failedCount).toBe(0);
      expect(result.results.length).toBe(150);
    });

    it('rejects confirmImport when importing guests would exceed order maxGuests entitlement', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      mockPrisma.guest.findMany.mockResolvedValue(
        Array.from({ length: 49 }, (_, i) => ({
          id: `g-${i}`,
          name: `Tamu ${i}`,
          phoneNumber: null,
          email: null,
        })),
      );
      await expect(
        service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
          rows: [
            { sourceRow: 2, name: 'Tamu ke-50', category: 'REGULAR' },
            { sourceRow: 3, name: 'Tamu ke-51 Overflow', category: 'REGULAR' },
          ],
        }),
      ).rejects.toThrow(/kapasitas tamu/i);
    });
  });

  describe('confirmImport chunked insert (P3) and quota lock (P20)', () => {
    const buildRows = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        sourceRow: i + 2,
        name: `Tamu ${i + 1}`,
        category: 'REGULAR',
        phoneNumber: `0812${String(10000000 + i)}`,
        maxPax: 2,
      }));

    beforeEach(() => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'ev-1' });
      mockPrisma.guest.findMany.mockResolvedValue([]);
      mockPrisma.order.findUnique.mockResolvedValue(null);
      mockInvitationsService.generateSecureCode.mockReturnValue(
        'testUniqueCode22Chars!',
      );
    });

    it('inserts 450 valid rows as 3 chunks of createMany (200, 200, 50), one transaction per chunk', async () => {
      const txs: any[] = [];
      mockPrisma.$transaction.mockImplementation(async (cb: any) => {
        const tx = makeTx();
        txs.push(tx);
        return cb(tx);
      });
      let seq = 0;
      mockInvitationsService.generateSecureCode.mockImplementation(
        () => `code-${seq++}`,
      );

      const result = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows: buildRows(450),
      });

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(3);
      expect(
        txs.map((t) => t.guest.createMany.mock.calls[0][0].data.length),
      ).toEqual([200, 200, 50]);
      expect(
        txs.map((t) => t.invitation.createMany.mock.calls[0][0].data.length),
      ).toEqual([200, 200, 50]);
      // each transaction gets a timeout
      for (const call of mockPrisma.$transaction.mock.calls) {
        expect(call[1]).toEqual({ timeout: 30000, maxWait: 5000 });
      }
      expect(mockPrisma.guest.create).not.toHaveBeenCalled();

      // guest ids are pre-generated and linked to the invitation rows
      const guestData = txs[0].guest.createMany.mock.calls[0][0].data;
      const invData = txs[0].invitation.createMany.mock.calls[0][0].data;
      expect(guestData[0].id).toEqual(expect.any(String));
      expect(invData[0]).toMatchObject({
        eventId: 'ev-1',
        guestId: guestData[0].id,
        uniqueCode: 'code-0',
        status: 'PENDING',
      });
      expect(new Set(guestData.map((g: any) => g.id)).size).toBe(200);

      expect(result).toMatchObject({
        totalProcessed: 450,
        importedCount: 450,
        skippedDuplicateCount: 0,
        invalidCount: 0,
        failedCount: 0,
      });
      expect(result.results).toHaveLength(450);
      expect(result.results[0]).toMatchObject({
        sourceRow: 2,
        status: 'IMPORTED',
        guestId: guestData[0].id,
        uniqueCode: 'code-0',
      });
    });

    it('keeps results in source order with invalid and duplicate rows interleaved', async () => {
      const result = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows: [
          { sourceRow: 2, name: 'A', phoneNumber: '081100000001' },
          { sourceRow: 3, name: '' },
          { sourceRow: 4, name: 'B', phoneNumber: '081100000001' },
          { sourceRow: 5, name: 'C', phoneNumber: '081100000003' },
        ],
      });
      expect(result.results.map((r) => [r.sourceRow, r.status])).toEqual([
        [2, 'IMPORTED'],
        [3, 'INVALID'],
        [4, 'SKIPPED_DUPLICATE'],
        [5, 'IMPORTED'],
      ]);
      expect(result.importedCount).toBe(2);
      expect(result.invalidCount).toBe(1);
      expect(result.skippedDuplicateCount).toBe(1);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('falls back to per-row inserts when a chunk fails, so only the bad row is FAILED', async () => {
      const guestCreate = jest
        .fn()
        .mockImplementation(async ({ data }: any) => {
          if (data.name === 'Tamu 3') {
            throw new Error('Unique constraint failed on phone');
          }
          return { id: `g-${data.name}` };
        });
      let call = 0;
      mockPrisma.$transaction.mockImplementation(async (cb: any) => {
        call++;
        const tx = makeTx();
        if (call === 1) {
          // chunk transaction fails at createMany
          tx.guest.createMany = jest
            .fn()
            .mockRejectedValue(new Error('chunk boom'));
        }
        tx.guest.create = guestCreate;
        return cb(tx);
      });

      const result = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows: buildRows(5),
      });

      // 1 chunk attempt + 5 per-row transactions
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(6);
      expect(result.importedCount).toBe(4);
      expect(result.failedCount).toBe(1);
      const failed = result.results.find((r) => r.status === 'FAILED');
      expect(failed).toMatchObject({
        sourceRow: 4,
        name: 'Tamu 3',
        reason: 'Unique constraint failed on phone',
      });
      expect(failed?.guestId).toBeUndefined();
      expect(failed?.uniqueCode).toBeUndefined();
      expect(
        result.results.filter((r) => r.status === 'IMPORTED'),
      ).toHaveLength(4);
      expect(
        mockInvitationsService.createInvitationWithRetry,
      ).toHaveBeenCalledTimes(4);
    });

    it('does not leave imported ids on rows of a chunk that failed and fell back', async () => {
      let call = 0;
      mockPrisma.$transaction.mockImplementation(async (cb: any) => {
        call++;
        const tx = makeTx();
        if (call === 1) {
          tx.invitation.createMany = jest
            .fn()
            .mockRejectedValue(new Error('inv chunk boom'));
        }
        tx.guest.create = jest.fn().mockResolvedValue({ id: 'g-fallback' });
        return cb(tx);
      });
      const result = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows: buildRows(2),
      });
      expect(result.importedCount).toBe(2);
      expect(result.results[0].guestId).toBe('g-fallback');
    });

    it('rejects a chunk under the order row lock when a concurrent writer used up the quota', async () => {
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      // Snapshot read before the lock says 10 guests; under the lock another
      // writer has already committed 45.
      mockPrisma.guest.findMany.mockResolvedValue(
        Array.from({ length: 10 }, (_, i) => ({
          id: `g-${i}`,
          name: `Lama ${i}`,
          phoneNumber: null,
          email: null,
        })),
      );
      const txs: any[] = [];
      mockPrisma.$transaction.mockImplementation(async (cb: any) => {
        const tx = makeTx({ existingCount: 45 });
        txs.push(tx);
        return cb(tx);
      });

      await expect(
        service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
          rows: buildRows(10),
        }),
      ).rejects.toThrow(/Impor melebihi batas kapasitas tamu/);

      expect(txs).toHaveLength(1); // no per-row fallback for a quota failure
      // the lock is taken before the recount, and the recount is a locking read
      const statements = txs[0].$queryRaw.mock.calls.map(
        ([sql]: [TemplateStringsArray]) => sql.join('?'),
      );
      expect(statements).toEqual([
        expect.stringMatching(/FROM events .*FOR UPDATE$/s),
        expect.stringMatching(/FROM guests .*FOR UPDATE$/s),
      ]);
      // A plain count would read the snapshot from before the lock on TiDB.
      expect(txs[0].guest.count).not.toHaveBeenCalled();
      expect(txs[0].guest.createMany).not.toHaveBeenCalled();
    });

    it('allows a chunk that fits exactly under the lock and skips the lock when the package has no cap', async () => {
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      const txs: any[] = [];
      mockPrisma.$transaction.mockImplementation(async (cb: any) => {
        const tx = makeTx({ existingCount: 40 });
        txs.push(tx);
        return cb(tx);
      });
      const ok = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows: buildRows(10),
      });
      expect(ok.importedCount).toBe(10);
      expect(txs[0].$queryRaw).toHaveBeenCalledTimes(2);

      mockPrisma.order.findUnique.mockResolvedValue(null);
      txs.length = 0;
      await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
        rows: buildRows(3),
      });
      expect(txs[0].$queryRaw).not.toHaveBeenCalled();
      expect(txs[0].guest.count).not.toHaveBeenCalled();
    });

    describe('crew and walk-ins do not use the quota', () => {
      const existing = (n: number, over: Record<string, unknown> = {}) =>
        Array.from({ length: n }, (_, i) => ({
          id: `${JSON.stringify(over)}-${i}`,
          name: `Lama ${JSON.stringify(over)} ${i}`,
          phoneNumber: null,
          email: null,
          category: 'REGULAR',
          isWalkIn: false,
          ...over,
        }));
      const crewRows = (n: number) =>
        Array.from({ length: n }, (_, i) => ({
          sourceRow: 500 + i,
          name: `Kru ${i + 1}`,
          category: 'VENDOR',
        }));
      let txs: any[];

      const setUp = (guests: unknown[], lockedQuotaCount: number) => {
        mockPrisma.guest.findMany.mockResolvedValue(guests);
        mockPrisma.$transaction.mockImplementation(async (cb: any) => {
          const tx = makeTx({ existingCount: lockedQuotaCount });
          txs.push(tx);
          return cb(tx);
        });
      };

      beforeEach(() => {
        txs = [];
        mockPrisma.order.findUnique.mockResolvedValue({
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        });
      });

      it('fills the slots left by regular guests, whatever the number of crew and walk-ins', async () => {
        setUp(
          [
            ...existing(45),
            ...existing(5, { category: 'CREW_VENDOR' }),
            ...existing(3, { isWalkIn: true }),
          ],
          45,
        );

        const res = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
          rows: buildRows(5),
        });

        expect(res.importedCount).toBe(5);
        const statements = txs[0].$queryRaw.mock.calls.map(
          ([sql]: [TemplateStringsArray]) => sql.join('?'),
        );
        expect(statements).toEqual([
          expect.stringMatching(/FROM events .*FOR UPDATE$/s),
          expect.stringMatching(
            /FROM guests .*is_walk_in = false AND category <> 'CREW_VENDOR' FOR UPDATE$/s,
          ),
        ]);
      });

      it('imports crew rows when the quota is full', async () => {
        setUp(existing(50), 50);

        const res = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
          rows: crewRows(3),
        });

        expect(res.importedCount).toBe(3);
        // Still queues behind other guest writers, but has nothing to count.
        const statements = txs[0].$queryRaw.mock.calls.map(
          ([sql]: [TemplateStringsArray]) => sql.join('?'),
        );
        expect(statements).toEqual([
          expect.stringMatching(/FROM events .*FOR UPDATE$/s),
        ]);
      });

      it('counts only the regular rows of a mixed file', async () => {
        setUp(existing(48), 48);

        const res = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
          rows: [...crewRows(4), ...buildRows(2)],
        });

        expect(res.importedCount).toBe(6);
      });

      it('rejects a mixed file with one regular row too many, without inserting', async () => {
        setUp(existing(48), 48);

        await expect(
          service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
            rows: [...crewRows(4), ...buildRows(3)],
          }),
        ).rejects.toThrow(/Impor melebihi batas kapasitas tamu/);
        expect(txs).toHaveLength(0);
      });

      it('rejects a regular row with the quota-reached message when the quota is already full', async () => {
        setUp(existing(50), 50);

        await expect(
          service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
            rows: buildRows(1),
          }),
        ).rejects.toThrow(
          'Batas kapasitas tamu undangan untuk paket acara ini (50 tamu) telah tercapai. Silakan upgrade kapasitas paket terlebih dahulu.',
        );
        expect(txs).toHaveLength(0);
      });

      it('still imports crew one by one when their chunk fails at a full quota', async () => {
        mockPrisma.guest.findMany.mockResolvedValue(existing(50));
        mockPrisma.$transaction
          .mockRejectedValueOnce(new Error('chunk failed'))
          .mockImplementation(async (cb: any) =>
            cb(makeTx({ existingCount: 50 })),
          );

        const res = await service.confirmImport('ev-1', 'u-1', Role.ADMIN, {
          rows: crewRows(2),
        });

        expect(res.importedCount).toBe(2);
        expect(res.failedCount).toBe(0);
      });
    });
  });

  describe('getTemplateBuffer', () => {
    it('generates a valid XLSX buffer with Data Tamu worksheet', async () => {
      const buffer = await service.getTemplateBuffer();
      expect(buffer).toBeDefined();
      expect(buffer.length).toBeGreaterThan(0);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as any);
      expect(wb.worksheets[0].name).toBe('Data Tamu');
      expect(wb.worksheets[0].getRow(1).getCell(1).value).toBe('Nama Tamu');
    });
  });

  describe('getReportBuffer', () => {
    it('generates a valid report XLSX buffer and sanitizes formula values', async () => {
      const dto = {
        rows: [
          {
            sourceRow: 2,
            name: '=SUM(1,2)', // Hostile formula in name
            status: 'IMPORTED',
            canonicalUrl: 'http://localhost:3002/i/code123',
          },
        ],
      };

      const buffer = await service.getReportBuffer(dto);
      expect(buffer).toBeDefined();

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as any);
      const ws = wb.worksheets[0];
      expect(ws.name).toBe('Laporan Import');
      // Verify single quote was prepended
      const cellVal = ws.getRow(2).getCell(2).value;
      expect(cellVal).toBe("'=SUM(1,2)");
    });
  });

  describe('CLIENT_ACTOR import access', () => {
    it('scopes previewFile and confirmImport by clientAccountId and returns 404 for another client', async () => {
      mockPrisma.event.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.previewFile(
          'ev-other',
          'client-1',
          CLIENT_ACTOR,
          Buffer.from('Nama Tamu\nBudi'),
          'tamu.csv',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ev-other', clientAccountId: 'client-1' },
        }),
      );

      mockPrisma.event.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.confirmImport('ev-other', 'client-1', CLIENT_ACTOR, {
          rows: [{ sourceRow: 2, name: 'Budi' }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('allows previewFile for the owning client on a writable event', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({
        id: 'ev-1',
        status: 'DRAFT',
        description: '[PENGAJUAN KLIEN]',
        clientAccountId: 'client-1',
        eventDate: new Date(Date.now() + 86400_000 * 30),
        activeUntil: null,
      });
      mockPrisma.guest.findMany.mockResolvedValue([]);

      const preview = await service.previewFile(
        'ev-1',
        'client-1',
        CLIENT_ACTOR,
        Buffer.from('Nama Tamu\nBudi'),
        'tamu.csv',
      );
      expect(preview.totalRows).toBe(1);
      expect(preview.validRows).toBe(1);
    });

    it('rejects previewFile and confirmImport when event is ARCHIVED or expired (Koreksi #4)', async () => {
      const archived = {
        id: 'ev-1',
        status: 'ARCHIVED',
        description: '[PENGAJUAN KLIEN]',
        clientAccountId: 'client-1',
        eventDate: new Date(Date.now() + 86400_000 * 30),
        activeUntil: null,
      };
      mockPrisma.event.findFirst.mockResolvedValue(archived);

      await expect(
        service.previewFile(
          'ev-1',
          'client-1',
          CLIENT_ACTOR,
          Buffer.from('Nama Tamu\nBudi'),
          'tamu.csv',
        ),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.confirmImport('ev-1', 'client-1', CLIENT_ACTOR, {
          rows: [{ sourceRow: 2, name: 'Budi' }],
        }),
      ).rejects.toThrow(ConflictException);

      const expired = {
        id: 'ev-1',
        status: 'PUBLISHED',
        description: '[PENGAJUAN KLIEN]',
        clientAccountId: 'client-1',
        eventDate: new Date('2020-01-01T00:00:00.000Z'),
        activeUntil: new Date('2020-02-01T00:00:00.000Z'),
      };
      mockPrisma.event.findFirst.mockResolvedValue(expired);

      await expect(
        service.previewFile(
          'ev-1',
          'client-1',
          CLIENT_ACTOR,
          Buffer.from('Nama Tamu\nBudi'),
          'tamu.csv',
        ),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.confirmImport('ev-1', 'client-1', CLIENT_ACTOR, {
          rows: [{ sourceRow: 2, name: 'Budi' }],
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects whole import when client trial 50-guest quota would be exceeded', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({
        id: 'ev-1',
        status: 'DRAFT',
        description: '[PENGAJUAN KLIEN]',
        clientAccountId: 'client-1',
        eventDate: new Date(Date.now() + 86400_000 * 30),
        activeUntil: null,
      });
      mockPrisma.order.findUnique.mockResolvedValue(null);
      mockPrisma.guest.findMany.mockResolvedValue(
        Array.from({ length: 49 }, (_, i) => ({
          id: `g-${i}`,
          name: `Tamu ${i}`,
          phoneNumber: null,
          email: null,
          category: 'REGULAR',
          isWalkIn: false,
        })),
      );

      await expect(
        service.confirmImport('ev-1', 'client-1', CLIENT_ACTOR, {
          rows: [
            { sourceRow: 2, name: 'Tamu 50' },
            { sourceRow: 3, name: 'Tamu 51' },
          ],
        }),
      ).rejects.toThrow(/50 tamu/);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
