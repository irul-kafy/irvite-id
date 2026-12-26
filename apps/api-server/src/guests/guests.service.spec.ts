/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unused-vars */
import { Test, TestingModule } from '@nestjs/testing';
import { GuestsService } from './guests.service';
import { PrismaService } from '../database/prisma.service';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Role, Prisma } from 'database';
import { ReportsService } from '../reports/reports.service';
import { CLIENT_ACTOR } from '../events/event-access';
import { generateGuestDataCsv } from '../reports/guest-data-exporter';

describe('GuestsService', () => {
  let service: GuestsService;
  let prisma: PrismaService;

  const mockPrisma = {
    event: {
      findFirst: jest.fn(),
    },
    order: {
      findUnique: jest.fn(),
    },
    guest: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  // Transaction client: shares the guest mocks and records the locking queries.
  const mockTx = {
    $queryRaw: jest.fn(),
    guest: mockPrisma.guest,
  };

  /** Rows the locked guest read returns; every other raw query is the order lock. */
  const setLockedGuestCount = (count: number) =>
    mockTx.$queryRaw.mockImplementation((sql: TemplateStringsArray) =>
      Promise.resolve(
        sql.join('?').includes('FROM guests')
          ? Array.from({ length: count }, (_, i) => ({ id: `g-${i}` }))
          : [{ id: 'order-1' }],
      ),
    );

  const mockReportsService = {
    exportGuestData: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GuestsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ReportsService, useValue: mockReportsService },
      ],
    }).compile();

    service = module.get<GuestsService>(GuestsService);
    prisma = module.get<PrismaService>(PrismaService);

    jest.clearAllMocks();
    setLockedGuestCount(0);
    mockPrisma.$transaction.mockImplementation(async (cb: any) => cb(mockTx));
  });

  describe('Authorization', () => {
    it('scopes Event lookup to userId for ADMIN and throws NotFoundException if Event is not owned', async () => {
      mockPrisma.event.findFirst.mockResolvedValue(null);

      await expect(
        service.create('event-id', 'user-id', Role.ADMIN, { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'event-id', userId: 'user-id' },
        }),
      );
    });

    it('allows SUPER_ADMIN to access any Event', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.create.mockResolvedValue({ id: 'guest-id' });

      await service.create('event-id', 'user-id', Role.SUPER_ADMIN, {
        name: 'Test',
      });

      expect(mockPrisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'event-id' } }),
      );
    });
  });

  describe('create', () => {
    it('forces eventId from route and creates Guest', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.create.mockResolvedValue({
        id: 'guest-id',
        eventId: 'event-id',
        name: 'Test',
      });

      await service.create('event-id', 'user-id', Role.ADMIN, { name: 'Test' });

      expect(mockPrisma.guest.create).toHaveBeenCalledWith({
        data: {
          eventId: 'event-id',
          name: 'Test',
        },
        select: expect.any(Object),
      });
    });

    it('does not create an Invitation', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.create.mockResolvedValue({
        id: 'guest-id',
        eventId: 'event-id',
        name: 'Test',
      });

      await service.create('event-id', 'user-id', Role.ADMIN, { name: 'Test' });

      // Should only call guest.create, not invitation.create
      expect(mockPrisma.guest.create).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('scopes list to eventId and paginates', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.count.mockResolvedValue(1);
      mockPrisma.guest.findMany.mockResolvedValue([{ id: 'guest-id' }]);

      const result = await service.findAll('event-id', 'user-id', Role.ADMIN, {
        page: 2,
        limit: 5,
      });

      expect(mockPrisma.guest.findMany).toHaveBeenCalledWith({
        where: { eventId: 'event-id' },
        skip: 5,
        take: 5,
        select: expect.any(Object),
      });

      expect(result.meta.page).toBe(2);
    });
  });

  describe('findOne', () => {
    it('scopes findOne to id and eventId', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue({ id: 'guest-id' });

      await service.findOne('event-id', 'guest-id', 'user-id', Role.ADMIN);

      expect(mockPrisma.guest.findFirst).toHaveBeenCalledWith({
        where: { id: 'guest-id', eventId: 'event-id' },
        select: expect.any(Object),
      });
    });

    it('throws NotFoundException if wrong parent', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('event-id', 'guest-id', 'user-id', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('scopes update to id and eventId and clears nullable fields', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.update.mockResolvedValue({ id: 'guest-id' });

      await service.update('event-id', 'guest-id', 'user-id', Role.ADMIN, {
        customGreeting: null,
      });

      expect(mockPrisma.guest.update).toHaveBeenCalledWith({
        where: { id: 'guest-id', eventId: 'event-id' },
        data: { customGreeting: null },
        select: expect.any(Object),
      });
    });

    it('maps P2025 to NotFoundException', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });

      const error = new Prisma.PrismaClientKnownRequestError('Error', {
        code: 'P2025',
        clientVersion: '5.22.0',
      });
      mockPrisma.guest.update.mockRejectedValue(error);

      await expect(
        service.update('event-id', 'guest-id', 'user-id', Role.ADMIN, {
          name: 'Update',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects unknown guest category and maps aliases like KELUARGA -> FAMILY, KELUARGA PRIA -> FAMILY_GROOM, KELUARGA WANITA -> FAMILY_BRIDE', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.create.mockResolvedValue({
        id: 'g-1',
        category: 'FAMILY',
      });

      await service.create('event-id', 'user-id', Role.ADMIN, {
        name: 'Tamu Keluarga',
        category: 'KELUARGA',
      });
      expect(mockPrisma.guest.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ category: 'FAMILY' }),
        }),
      );

      await service.create('event-id', 'user-id', Role.ADMIN, {
        name: 'Tamu Keluarga Pria',
        category: 'KELUARGA PRIA',
      });
      expect(mockPrisma.guest.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ category: 'FAMILY_GROOM' }),
        }),
      );

      await service.create('event-id', 'user-id', Role.ADMIN, {
        name: 'Tamu Keluarga Wanita',
        category: 'KELUARGA WANITA',
      });
      expect(mockPrisma.guest.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ category: 'FAMILY_BRIDE' }),
        }),
      );

      await service.create('event-id', 'user-id', Role.ADMIN, {
        name: 'Band Akustik & Sound',
        category: 'VENDOR',
      });
      expect(mockPrisma.guest.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ category: 'CREW_VENDOR' }),
        }),
      );

      await expect(
        service.create('event-id', 'user-id', Role.ADMIN, {
          name: 'Tamu Invalid',
          category: 'RANDOM_INVALID_CATEGORY',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('prevents duplicate phone numbers per event on create and update (after normalizing 08... to 628...)', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValueOnce({ id: 'existing-g' });

      await expect(
        service.create('event-id', 'user-id', Role.ADMIN, {
          name: 'Duplicate Phone Guest',
          phoneNumber: '081234567890',
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.guest.findFirst).toHaveBeenCalledWith({
        where: {
          eventId: 'event-id',
          phoneNumber: '6281234567890',
        },
        select: { id: true },
      });
    });

    it('migration 20261124073000 records guests_migration_audit before UPDATE and strips spaces/hyphens in phone numbers', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as typeof import('fs');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const path = require('path') as typeof import('path');
      const migrationPath = path.resolve(
        __dirname,
        '../../../../packages/database/prisma/migrations/20261124073000_guest_category_and_unique_event_phone/migration.sql',
      );
      const sql = fs.readFileSync(migrationPath, 'utf8');

      const auditTableIdx = sql.indexOf(
        'CREATE TABLE IF NOT EXISTS `guests_migration_audit`',
      );
      const firstUpdateIdx = sql.indexOf('UPDATE `guests`');
      expect(auditTableIdx).toBeGreaterThanOrEqual(0);
      expect(firstUpdateIdx).toBeGreaterThan(auditTableIdx);
      expect(sql).toContain('`old_category`');
      expect(sql).toContain('`old_phone_number`');
      expect(sql).toContain("REPLACE(TRIM(`phone_number`), ' ', ''), '-', ''");
      expect(sql).toContain('PHONE_DEDUP_CLEARED');
    });

    it('enforces maxGuests entitlement from event order in GuestsService.create while exempting CREW_VENDOR pass', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: {
          entitlements: { maxGuests: 50 },
        },
      });
      setLockedGuestCount(50);

      await expect(
        service.create('event-id', 'user-id', Role.ADMIN, {
          name: 'Tamu ke-51',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.guest.create).not.toHaveBeenCalled();

      // CREW_VENDOR does not consume bride/groom guest quota
      mockPrisma.guest.create.mockResolvedValue({
        id: 'vendor-1',
        eventId: 'event-id',
        name: 'Tim Band & WO',
        category: 'CREW_VENDOR',
      });
      const vendorCreated = await service.create(
        'event-id',
        'user-id',
        Role.ADMIN,
        {
          name: 'Tim Band & WO',
          category: 'CREW_VENDOR',
        },
      );
      expect(vendorCreated.id).toBe('vendor-1');
    });

    it('counts and inserts in one transaction under a row lock on the event order (P20)', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      setLockedGuestCount(49);
      mockPrisma.guest.create.mockResolvedValue({ id: 'guest-50' });

      const created = await service.create('event-id', 'user-id', Role.ADMIN, {
        name: 'Tamu ke-50',
      });

      expect(created.id).toBe('guest-50');
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.$transaction.mock.calls[0][1]).toEqual({
        timeout: 30000,
        maxWait: 5000,
      });
      const statements = mockTx.$queryRaw.mock.calls.map(
        ([sql]: [TemplateStringsArray]) => sql.join('?'),
      );
      expect(statements).toEqual([
        expect.stringMatching(/FROM events .*FOR UPDATE$/s),
        expect.stringMatching(/FROM guests .*FOR UPDATE$/s),
      ]);
      // A plain count would read the snapshot from before the lock on TiDB.
      expect(mockPrisma.guest.count).not.toHaveBeenCalled();
      expect(mockTx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
        mockPrisma.guest.create.mock.invocationCallOrder[0],
      );
    });

    it('rejects an over-limit add when the recount under the lock shows the quota is full, without inserting', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      setLockedGuestCount(50);

      await expect(
        service.create('event-id', 'user-id', Role.ADMIN, { name: 'Tamu 51' }),
      ).rejects.toThrow(
        'Batas kapasitas tamu undangan untuk paket acara ini (50 tamu) telah tercapai. Silakan upgrade kapasitas paket terlebih dahulu.',
      );
      expect(mockTx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(mockPrisma.guest.create).not.toHaveBeenCalled();
    });

    it('does not open a transaction or lock for CREW_VENDOR or uncapped packages', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      mockPrisma.guest.create.mockResolvedValue({ id: 'vendor-1' });
      await service.create('event-id', 'user-id', Role.ADMIN, {
        name: 'Vendor',
        category: 'CREW_VENDOR',
      });

      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'GOLD',
        options: null,
      });
      await service.create('event-id', 'user-id', Role.ADMIN, { name: 'Gold' });

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockTx.$queryRaw).not.toHaveBeenCalled();
    });

    it('still maps a phone unique violation raised inside the locked transaction to ConflictException', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      });
      setLockedGuestCount(1);
      mockPrisma.guest.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'x',
        }),
      );
      await expect(
        service.create('event-id', 'user-id', Role.ADMIN, { name: 'Dup' }),
      ).rejects.toThrow(ConflictException);
    });

    it('does not restrict guest count for legacy GOLD order with 400 existing guests or orders without options', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-legacy-gold' });
      mockPrisma.order.findUnique.mockResolvedValue({
        packageCode: 'GOLD',
        options: null,
      });
      mockPrisma.guest.count.mockResolvedValue(400);
      mockPrisma.guest.create.mockResolvedValue({
        id: 'guest-401',
        eventId: 'event-legacy-gold',
        name: 'Tamu ke-401 Legacy Gold',
      });

      const created = await service.create(
        'event-legacy-gold',
        'user-id',
        Role.ADMIN,
        {
          name: 'Tamu ke-401 Legacy Gold',
        },
      );
      expect(created.id).toBe('guest-401');
      expect(mockPrisma.guest.create).toHaveBeenCalledTimes(1);
    });

    describe('quota when a guest leaves CREW_VENDOR', () => {
      const cappedOrder = {
        packageCode: 'SACRED',
        options: { entitlements: { maxGuests: 50 } },
      };

      beforeEach(() => {
        mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
        mockPrisma.order.findUnique.mockResolvedValue(cappedOrder);
        mockPrisma.guest.findFirst.mockResolvedValue({
          category: 'CREW_VENDOR',
          isWalkIn: false,
        });
        mockPrisma.guest.update.mockResolvedValue({ id: 'crew-1' });
      });

      it('rejects the category change when the quota is full, without updating', async () => {
        setLockedGuestCount(50);

        await expect(
          service.update('event-id', 'crew-1', 'user-id', Role.ADMIN, {
            category: 'REGULAR',
          }),
        ).rejects.toThrow(
          'Batas kapasitas tamu undangan untuk paket acara ini (50 tamu) telah tercapai. Silakan upgrade kapasitas paket terlebih dahulu.',
        );
        expect(mockPrisma.guest.update).not.toHaveBeenCalled();
      });

      it('takes the last slot by locking the order, counting, then updating in one transaction', async () => {
        setLockedGuestCount(49);

        const updated = await service.update(
          'event-id',
          'crew-1',
          'user-id',
          Role.ADMIN,
          { category: 'VIP' },
        );

        expect(updated.id).toBe('crew-1');
        expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
        expect(mockPrisma.$transaction).toHaveBeenCalledWith(
          expect.any(Function),
          { timeout: 30000, maxWait: 5000 },
        );
        const statements = mockTx.$queryRaw.mock.calls.map(
          ([sql]: [TemplateStringsArray]) => sql.join('?'),
        );
        expect(statements).toEqual([
          expect.stringMatching(/FROM events .*FOR UPDATE$/s),
          expect.stringMatching(/FROM guests .*FOR UPDATE$/s),
        ]);
        // A plain count would read the snapshot from before the lock on TiDB.
        expect(mockPrisma.guest.count).not.toHaveBeenCalled();
        expect(mockTx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
          mockPrisma.guest.update.mock.invocationCallOrder[0],
        );
        expect(mockPrisma.guest.update).toHaveBeenCalledWith({
          where: { id: 'crew-1', eventId: 'event-id' },
          data: { category: 'VIP' },
          select: expect.any(Object),
        });
      });

      it.each([
        [
          'other fields of a crew guest',
          { category: 'CREW_VENDOR', isWalkIn: false },
          { name: 'Kru Baru', tableNumber: 'A1' },
        ],
        [
          'a crew guest saved with the same category',
          { category: 'CREW_VENDOR', isWalkIn: false },
          { name: 'Kru Baru', category: 'CREW_VENDOR' },
        ],
        [
          'a guest that already uses the quota',
          { category: 'REGULAR', isWalkIn: false },
          { category: 'VIP' },
        ],
        [
          'a walk-in crew guest',
          { category: 'CREW_VENDOR', isWalkIn: true },
          { category: 'REGULAR' },
        ],
      ])(
        'still updates %s when the quota is full',
        async (_label, current, dto) => {
          mockPrisma.guest.findFirst.mockResolvedValue(current);
          setLockedGuestCount(50);

          await service.update(
            'event-id',
            'crew-1',
            'user-id',
            Role.ADMIN,
            dto,
          );

          expect(mockPrisma.guest.update).toHaveBeenCalledTimes(1);
        },
      );

      it('does not limit the change for an uncapped package', async () => {
        mockPrisma.order.findUnique.mockResolvedValue({
          packageCode: 'GOLD',
          options: null,
        });
        setLockedGuestCount(400);

        await service.update('event-id', 'crew-1', 'user-id', Role.ADMIN, {
          category: 'REGULAR',
        });

        expect(mockPrisma.guest.update).toHaveBeenCalledTimes(1);
      });

      it('maps a guest deleted before the locked update to NotFoundException', async () => {
        setLockedGuestCount(1);
        mockPrisma.guest.update.mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('gone', {
            code: 'P2025',
            clientVersion: 'x',
          }),
        );

        await expect(
          service.update('event-id', 'crew-1', 'user-id', Role.ADMIN, {
            category: 'REGULAR',
          }),
        ).rejects.toThrow(NotFoundException);
      });
    });
  });

  describe('exportGuests with CLIENT_ACTOR', () => {
    it('scopes exportGuests by clientAccountId and returns 404 for another client', async () => {
      mockPrisma.event.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.exportGuests('ev-other', 'client-1', CLIENT_ACTOR, {
          format: 'xlsx',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ev-other', clientAccountId: 'client-1' },
        }),
      );
    });

    it('exports guest data for the owning client and sanitizes formula prefixes', async () => {
      const eventInfo = {
        title: 'Ratna & Raka',
        slug: 'ratna-raka',
        eventDate: new Date('2027-01-01T00:00:00.000Z'),
        locationDetails: 'Jakarta',
      };
      mockPrisma.event.findFirst.mockResolvedValueOnce(eventInfo);
      mockReportsService.exportGuestData.mockResolvedValueOnce({
        buffer: Buffer.from('xlsx-bytes'),
        filename: 'tamu.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

      const exported = await service.exportGuests(
        'ev-1',
        'client-1',
        CLIENT_ACTOR,
        { format: 'xlsx' },
      );

      expect(exported.filename).toBe('tamu.xlsx');
      expect(mockReportsService.exportGuestData).toHaveBeenCalledWith(
        'ev-1',
        eventInfo,
        { format: 'xlsx' },
      );

      const csv = generateGuestDataCsv([
        {
          name: '=SUM(1,2)',
          category: '+cmd',
          phoneNumber: '-1234',
          email: '@evil',
          maxPax: 2,
          invitationStatus: 'PENDING',
          rsvpStatus: 'PENDING',
          rsvpPax: null,
          attendanceStatus: 'NOT_CHECKED_IN',
          scannedPax: 0,
          scannedAt: null,
        },
      ]).toString('utf8');
      expect(csv).toContain("'=SUM(1,2)");
      expect(csv).toContain("'+cmd");
      expect(csv).toContain("'-1234");
      expect(csv).toContain("'@evil");
    });
  });
});
