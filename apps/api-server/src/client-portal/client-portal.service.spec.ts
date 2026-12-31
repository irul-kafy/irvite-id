import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { InvitationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import {
  ClientPortalService,
  generateClientPortalKey,
  isClientKeyValid,
  MAX_PORTAL_GUESTS_PER_EVENT,
  MAX_PORTAL_PAX_PER_GUEST,
} from './client-portal.service';

describe('ClientPortalService', () => {
  let service: ClientPortalService;
  let prisma: {
    event: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    order: {
      findUnique: jest.Mock;
    };
    guest: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    invitation: {
      create: jest.Mock;
      createMany: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
    wish: {
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    giftNote: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    guestGroupMember: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let mockTx: { $queryRaw: jest.Mock; guest: unknown };

  /** Rows the locked guest read returns; every other raw query is the event lock. */
  const setLockedGuestCount = (count: number) =>
    mockTx.$queryRaw.mockImplementation((sql: TemplateStringsArray) =>
      Promise.resolve(
        sql.join('?').includes('FROM guests')
          ? Array.from({ length: count }, (_, i) => ({ id: `g-${i}` }))
          : [{ id: 'order-1' }],
      ),
    );

  const mockCreatedAt = new Date('2026-06-01T10:00:00.000Z');
  const storedClientKey = 'a1b2c3d4e5f60718293a4b5c';
  const mockEvent = {
    id: 'evt-test-123',
    title: 'Pernikahan Romeo & Juliet',
    slug: 'romeo-juliet',
    eventDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    activeUntil: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    locationDetails: 'Grand Ballroom Hotel Mulia',
    status: 'PUBLISHED',
    content: { clientKey: storedClientKey },
    createdAt: mockCreatedAt,
  };

  beforeEach(async () => {
    prisma = {
      event: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      order: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      guest: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      invitation: {
        create: jest.fn(),
        createMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      wish: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      giftNote: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      guestGroupMember: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    // Transaction client shares the guest mocks and records the locking queries.
    mockTx = { $queryRaw: jest.fn(), guest: prisma.guest };
    setLockedGuestCount(0);
    prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) =>
      Promise.resolve(cb(mockTx)),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientPortalService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ClientPortalService>(ClientPortalService);
  });

  describe('Key Generation & Timing-Safe Validation', () => {
    it('generates random 24-hex-character portal key without relying on JWT_SECRET or eventId', () => {
      const key1 = generateClientPortalKey();
      const key2 = generateClientPortalKey();
      expect(key1).toMatch(/^[a-f0-9]{24}$/);
      expect(key2).toMatch(/^[a-f0-9]{24}$/);
      expect(key1).not.toBe(key2);
    });

    it('validates stored clientKey using timingSafeEqual and rejects events without stored key', () => {
      expect(isClientKeyValid(mockEvent, storedClientKey)).toBe(true);
      expect(isClientKeyValid(mockEvent, 'wrong-key-value')).toBe(false);
      expect(isClientKeyValid(mockEvent, 'a1b2c3d4e5f60718293a4b5d')).toBe(
        false,
      );
      expect(isClientKeyValid(mockEvent, '')).toBe(false);
      expect(
        isClientKeyValid({ ...mockEvent, content: {} }, storedClientKey),
      ).toBe(false);
    });

    it('immediately invalidates old key after regeneration', () => {
      const oldKey = generateClientPortalKey();
      const newKey = generateClientPortalKey();
      const regeneratedEvent = {
        ...mockEvent,
        content: { clientKey: newKey },
      };

      expect(isClientKeyValid(regeneratedEvent, newKey)).toBe(true);
      expect(isClientKeyValid(regeneratedEvent, oldKey)).toBe(false);
      expect(isClientKeyValid(regeneratedEvent, storedClientKey)).toBe(false);
    });

    it('migration 20261124072000_rotate_uuid_client_portal_keys rotates only keys lacking explicit clientKeyVersion = 2 using LOWER(HEX(RANDOM_BYTES(12))) and sets clientKeyVersion = 2', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as typeof import('fs');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const path = require('path') as typeof import('path');
      const migrationPath = path.resolve(
        __dirname,
        '../../../../packages/database/prisma/migrations/20261124072000_rotate_uuid_client_portal_keys/migration.sql',
      );
      const sql = fs.readFileSync(migrationPath, 'utf8');
      expect(sql).toContain('LOWER(HEX(RANDOM_BYTES(12)))');
      expect(sql).toContain('$.clientKeyVersion');
      expect(sql).toContain('< 2');
      expect(sql).not.toContain('REGEXP');
    });

    it('migration 20261127105500_reconcile_audit_table_client_key_v2_and_walkin rotates unflagged UUID v1 keys, stamps unflagged non-UUID-v1 keys without rotating, and backfills ON_THE_SPOT walk-ins', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as typeof import('fs');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const path = require('path') as typeof import('path');
      const migrationPath = path.resolve(
        __dirname,
        '../../../../packages/database/prisma/migrations/20261127105500_reconcile_audit_table_client_key_v2_and_walkin/migration.sql',
      );
      const sql = fs.readFileSync(migrationPath, 'utf8');
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS `guests_migration_audit`',
      );
      expect(sql).toContain('^[0-9a-f]{12}1[0-9a-f]{3}[89ab][0-9a-f]{7}$');
      expect(sql).toContain("JSON_SET(`content`, '$.clientKeyVersion', 2)");
      expect(sql).toContain('SET g.`is_walk_in` = true');
    });
  });

  describe('Access Control', () => {
    it('throws NotFoundException if event does not exist', async () => {
      prisma.event.findUnique.mockResolvedValue(null);
      await expect(
        service.getPortalData('non-existent', 'any-key'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws UnauthorizedException if key is invalid or not stored', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      await expect(
        service.getPortalData(mockEvent.id, 'invalid-key'),
      ).rejects.toThrow(UnauthorizedException);

      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        content: {},
      });
      await expect(
        service.getPortalData(mockEvent.id, storedClientKey),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws ForbiddenException if client portal is disabled by admin', async () => {
      const disabledEvent = {
        ...mockEvent,
        content: { clientKey: storedClientKey, clientPortalEnabled: false },
      };
      prisma.event.findUnique.mockResolvedValue(disabledEvent);
      await expect(
        service.getPortalData(mockEvent.id, storedClientKey),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Portal Data & Stats', () => {
    it('retrieves event info and accurate guest statistics without mutating invitations on GET', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);

      prisma.guest.findMany.mockResolvedValueOnce([
        {
          id: 'g-1',
          name: 'Budi Santoso',
          category: 'VIP',
          phoneNumber: '081234567890',
          email: 'budi@example.com',
          tableNumber: 'A1',
          maxPax: 2,
          customGreeting: null,
          createdAt: new Date('2026-06-01T11:00:00Z'),
          invitation: {
            id: 'inv-1',
            uniqueCode: 'code-budi',
            status: InvitationStatus.SENT,
            rsvpPax: 2,
            updatedAt: new Date(),
            attendances: [{ scannedPax: 2, scannedAt: new Date() }],
          },
        },
        {
          id: 'g-2',
          name: 'Siti Aminah',
          category: 'REGULAR',
          phoneNumber: '081987654321',
          email: null,
          tableNumber: 'B2',
          maxPax: 1,
          customGreeting: null,
          createdAt: new Date('2026-06-01T12:00:00Z'),
          invitation: {
            id: 'inv-2',
            uniqueCode: 'code-siti',
            status: InvitationStatus.PENDING,
            rsvpPax: null,
            updatedAt: new Date(),
            attendances: [],
          },
        },
      ]);

      const data = await service.getPortalData(mockEvent.id, storedClientKey);

      expect(data.event.id).toBe(mockEvent.id);
      expect(data.event.title).toBe(mockEvent.title);
      expect(data.stats.totalGuests).toBe(2);
      expect(data.stats.totalPax).toBe(3);
      expect(data.stats.waSentCount).toBe(1);
      expect(data.stats.waPendingCount).toBe(1);
      expect(data.stats.attendedCount).toBe(1);
      expect(data.guests.length).toBe(2);
      expect(data.guests[0].isWaSent).toBe(true);
      expect(data.guests[0].hasAttended).toBe(true);
      expect(data.guests[1].isWaSent).toBe(false);
      expect(data.guests[1].hasAttended).toBe(false);
      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('excludes guests with isWalkIn=true from RSVP stats while including non-walkIn guests even with category ON_THE_SPOT', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);

      prisma.guest.findMany.mockResolvedValueOnce([
        {
          id: 'g-walkin',
          name: 'Walk-in Guest',
          category: 'ON_THE_SPOT',
          isWalkIn: true,
          phoneNumber: null,
          email: null,
          tableNumber: null,
          maxPax: 2,
          customGreeting: null,
          createdAt: new Date('2026-06-01T11:00:00Z'),
          invitation: {
            id: 'inv-walkin',
            uniqueCode: 'code-walkin',
            status: InvitationStatus.PENDING,
            rsvpPax: null,
            updatedAt: new Date(),
            attendances: [{ scannedPax: 2, scannedAt: new Date() }],
          },
        },
        {
          id: 'g-regular-ots',
          name: 'Invited Guest with ON_THE_SPOT Category',
          category: 'ON_THE_SPOT',
          isWalkIn: false,
          phoneNumber: null,
          email: null,
          tableNumber: null,
          maxPax: 1,
          customGreeting: null,
          createdAt: new Date('2026-06-01T12:00:00Z'),
          invitation: {
            id: 'inv-regular-ots',
            uniqueCode: 'code-reg-ots',
            status: InvitationStatus.PENDING,
            rsvpPax: null,
            updatedAt: new Date(),
            attendances: [],
          },
        },
      ]);

      const data = await service.getPortalData(mockEvent.id, storedClientKey);

      expect(data.stats.totalGuests).toBe(2);
      expect(data.stats.rsvpPendingCount).toBe(1);
    });

    it('syncMissingInvitations generates missing invitations in a dedicated write operation', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findMany.mockResolvedValueOnce([
        { id: 'g-missing-1' },
        { id: 'g-missing-2' },
      ]);
      prisma.invitation.createMany.mockResolvedValue({ count: 2 });

      const res = await service.syncMissingInvitations(
        mockEvent.id,
        storedClientKey,
      );
      expect(res.createdCount).toBe(2);
      expect(prisma.invitation.createMany).toHaveBeenCalledTimes(1);
      const arg = prisma.invitation.createMany.mock.calls[0][0];
      expect(arg.skipDuplicates).toBe(true);
      expect(arg.data).toEqual([
        {
          eventId: mockEvent.id,
          guestId: 'g-missing-1',
          uniqueCode: expect.any(String),
          status: InvitationStatus.PENDING,
        },
        {
          eventId: mockEvent.id,
          guestId: 'g-missing-2',
          uniqueCode: expect.any(String),
          status: InvitationStatus.PENDING,
        },
      ]);
      expect(arg.data[0].uniqueCode).not.toEqual(arg.data[1].uniqueCode);
      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('syncMissingInvitations writes 450 guests as 3 createMany chunks and counts only rows really created', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findMany.mockResolvedValueOnce(
        Array.from({ length: 450 }, (_, i) => ({ id: `g-${i}` })),
      );
      // skipDuplicates dropped 5 rows of the first chunk (created concurrently)
      prisma.invitation.createMany
        .mockResolvedValueOnce({ count: 195 })
        .mockResolvedValueOnce({ count: 200 })
        .mockResolvedValueOnce({ count: 50 });

      const res = await service.syncMissingInvitations(
        mockEvent.id,
        storedClientKey,
      );
      expect(
        prisma.invitation.createMany.mock.calls.map(
          (c: any[]) => c[0].data.length,
        ),
      ).toEqual([200, 200, 50]);
      expect(res).toEqual({ createdCount: 445 });
    });

    it('syncMissingInvitations logs a real error instead of swallowing it and keeps going', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findMany.mockResolvedValueOnce(
        Array.from({ length: 250 }, (_, i) => ({ id: `g-${i}` })),
      );
      prisma.invitation.createMany
        .mockRejectedValueOnce(new Error('ECONNREFUSED db'))
        .mockResolvedValueOnce({ count: 50 });

      const res = await service.syncMissingInvitations(
        mockEvent.id,
        storedClientKey,
      );
      expect(res).toEqual({ createdCount: 50 });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain('ECONNREFUSED db');
      warn.mockRestore();
    });
  });

  describe('Guest CRUD Operations', () => {
    it('adds a new guest with automatic invitation generation', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.create.mockResolvedValue({
        id: 'new-guest-id',
        name: 'Ahmad Dahlan',
        category: 'FAMILY',
        phoneNumber: '0812333444',
        email: null,
        tableNumber: 'VIP-1',
        maxPax: 2,
        customGreeting: 'Selamat berbahagia',
        createdAt: new Date(),
      });
      prisma.invitation.create.mockResolvedValue({
        id: 'new-inv-id',
        uniqueCode: 'mock-unique-code',
        status: InvitationStatus.PENDING,
        rsvpPax: null,
        updatedAt: new Date(),
      });

      const res = await service.addGuest(mockEvent.id, storedClientKey, {
        name: 'Ahmad Dahlan',
        category: 'FAMILY',
        phoneNumber: '0812333444',
        maxPax: 2,
        tableNumber: 'VIP-1',
        customGreeting: 'Selamat berbahagia',
      });

      expect(res.name).toBe('Ahmad Dahlan');
      expect(res.invitation?.uniqueCode).toBe('mock-unique-code');
      expect(res.isWaSent).toBe(false);
    });

    it('validates guest name cannot be empty', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      await expect(
        service.addGuest(mockEvent.id, storedClientKey, { name: '   ' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updates guest successfully', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findFirst.mockResolvedValue({
        id: 'g-1',
        eventId: mockEvent.id,
      });
      prisma.guest.update.mockResolvedValue({
        id: 'g-1',
        name: 'Budi Santoso Update',
        category: 'VIP',
        phoneNumber: '081234567899',
        email: 'budi_new@example.com',
        tableNumber: 'V-2',
        maxPax: 3,
        customGreeting: null,
        createdAt: new Date(),
        invitation: {
          id: 'inv-1',
          uniqueCode: 'code-1',
          status: InvitationStatus.SENT,
          rsvpPax: 3,
          updatedAt: new Date(),
        },
      });

      const res = await service.updateGuest(
        mockEvent.id,
        'g-1',
        storedClientKey,
        {
          name: 'Budi Santoso Update',
          maxPax: 3,
        },
      );

      expect(res.name).toBe('Budi Santoso Update');
      expect(res.maxPax).toBe(3);
      expect(res.isWaSent).toBe(true);
    });

    it('deletes guest successfully', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findFirst.mockResolvedValue({
        id: 'g-1',
        eventId: mockEvent.id,
      });
      prisma.guest.delete.mockResolvedValue({ id: 'g-1' });

      const res = await service.deleteGuest(
        mockEvent.id,
        'g-1',
        storedClientKey,
      );
      expect(res.success).toBe(true);
    });

    it('sets WhatsApp status to SENT and toggles properly', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findFirst.mockResolvedValue({ id: 'g-1' });
      prisma.invitation.findFirst.mockResolvedValue({
        id: 'inv-1',
        status: InvitationStatus.PENDING,
      });
      prisma.invitation.update.mockResolvedValue({
        id: 'inv-1',
        status: InvitationStatus.SENT,
      });

      const res = await service.setGuestWaStatus(
        mockEvent.id,
        'g-1',
        storedClientKey,
        true,
      );
      expect(res.isWaSent).toBe(true);
      expect(res.status).toBe(InvitationStatus.SENT);
    });

    it('rejects setGuestWaStatus when guestId does not belong to eventId (prevents cross-tenant IDOR)', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findFirst.mockResolvedValue(null);

      await expect(
        service.setGuestWaStatus(
          mockEvent.id,
          'guest-from-other-event',
          storedClientKey,
          true,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('deletes wish successfully via portal key', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.wish.findFirst.mockResolvedValue({
        id: 'wish-1',
        eventId: mockEvent.id,
      });
      prisma.wish.delete.mockResolvedValue({ id: 'wish-1' });

      const res = await service.deleteWish(
        mockEvent.id,
        'wish-1',
        storedClientKey,
      );
      expect(res.success).toBe(true);
      expect(prisma.wish.delete).toHaveBeenCalledWith({
        where: { id: 'wish-1' },
      });
    });

    it('throws NotFoundException if wish to delete does not exist', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.wish.findFirst.mockResolvedValue(null);

      await expect(
        service.deleteWish(mockEvent.id, 'wish-x', storedClientKey),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects deleteGuest when guest already has attendance history', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);
      prisma.guest.findFirst.mockResolvedValue({
        id: 'g-attended',
        eventId: mockEvent.id,
        invitation: {
          id: 'inv-attended',
          attendances: [{ id: 'att-1', scannedPax: 2 }],
        },
      });

      await expect(
        service.deleteGuest(mockEvent.id, 'g-attended', storedClientKey),
      ).rejects.toThrow(ConflictException);
      expect(prisma.guest.delete).not.toHaveBeenCalled();
    });

    it('enforces maxPax and max guests per event limits', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);

      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu Kuota Berlebih',
          maxPax: MAX_PORTAL_PAX_PER_GUEST + 1,
        }),
      ).rejects.toThrow(BadRequestException);

      prisma.guest.count.mockResolvedValue(MAX_PORTAL_GUESTS_PER_EVENT);

      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu Melebihi Kapasitas Event',
          maxPax: 1,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces order package maxGuests entitlement in ClientPortalService.addGuest while keeping 2000 for events without an order', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: {
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        },
      });
      prisma.guest.count.mockResolvedValue(50);

      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu ke-51',
          maxPax: 1,
        }),
      ).rejects.toThrow(
        /hingga 50 undangan \(1 undangan bisa untuk keluarga\)/,
      );

      // Event without an order allows > 50 guests up to MAX_PORTAL_GUESTS_PER_EVENT (2000)
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: null,
      });
      prisma.guest.count.mockResolvedValue(50);
      prisma.guest.create.mockResolvedValue({
        id: 'g-51',
        name: 'Tamu Tanpa Order ke-51',
        category: 'REGULAR',
        phoneNumber: null,
        email: null,
        tableNumber: null,
        maxPax: 1,
        customGreeting: null,
        createdAt: new Date(),
      });
      prisma.invitation.create.mockResolvedValue({
        id: 'inv-51',
        uniqueCode: 'code-51',
        status: InvitationStatus.PENDING,
        rsvpPax: null,
        updatedAt: new Date(),
      });

      const created = await service.addGuest(mockEvent.id, storedClientKey, {
        name: 'Tamu Tanpa Order ke-51',
        maxPax: 1,
      });
      expect(created.id).toBe('g-51');
    });

    it('counts and inserts under the event row lock in one transaction when the event has a package quota (P20)', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: {
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        },
      });
      prisma.guest.count.mockResolvedValue(49);
      setLockedGuestCount(49);
      prisma.guest.create.mockResolvedValue({
        id: 'g-50',
        name: 'Tamu ke-50',
        category: 'REGULAR',
        phoneNumber: null,
        email: null,
        tableNumber: null,
        maxPax: 1,
        customGreeting: null,
        createdAt: new Date(),
      });
      prisma.invitation.create.mockResolvedValue({
        id: 'inv-50',
        uniqueCode: 'code-50',
        status: InvitationStatus.PENDING,
        rsvpPax: null,
        updatedAt: new Date(),
      });

      const created = await service.addGuest(mockEvent.id, storedClientKey, {
        name: 'Tamu ke-50',
      });

      expect(created.id).toBe('g-50');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction.mock.calls[0][1]).toEqual({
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
      // Only the early check may use a plain count: inside the transaction it
      // would read the snapshot from before the lock on TiDB.
      expect(prisma.guest.count).toHaveBeenCalledTimes(1);
      expect(mockTx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
        prisma.guest.create.mock.invocationCallOrder[0],
      );
    });

    it('rejects when the recount under the lock shows the quota was filled by a concurrent writer, without inserting', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: {
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        },
      });
      // Early check sees a free slot; the locked recount sees the slot taken.
      prisma.guest.count.mockResolvedValue(49);
      setLockedGuestCount(50);

      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu Balapan',
        }),
      ).rejects.toThrow(
        /hingga 50 undangan \(1 undangan bisa untuk keluarga\)/,
      );
      expect(mockTx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(prisma.guest.create).not.toHaveBeenCalled();
      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('maps a phone unique violation raised inside the locked transaction to ConflictException', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: {
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        },
      });
      prisma.guest.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu Dobel',
          phoneNumber: '081234567891',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('does not open a transaction or lock for CREW_VENDOR or events without an order', async () => {
      prisma.guest.create.mockResolvedValue({
        id: 'g-x',
        name: 'X',
        category: 'REGULAR',
        phoneNumber: null,
        email: null,
        tableNumber: null,
        maxPax: 1,
        customGreeting: null,
        createdAt: new Date(),
      });
      prisma.invitation.create.mockResolvedValue({
        id: 'inv-x',
        uniqueCode: 'code-x',
        status: InvitationStatus.PENDING,
        rsvpPax: null,
        updatedAt: new Date(),
      });

      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: {
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        },
      });
      await service.addGuest(mockEvent.id, storedClientKey, {
        name: 'Vendor',
        category: 'CREW_VENDOR',
      });

      prisma.event.findUnique.mockResolvedValue({ ...mockEvent, order: null });
      await service.addGuest(mockEvent.id, storedClientKey, {
        name: 'No order',
      });

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(mockTx.$queryRaw).not.toHaveBeenCalled();
    });

    it('rejects write operations when event is ARCHIVED or expired', async () => {
      prisma.event.findUnique.mockResolvedValueOnce({
        ...mockEvent,
        status: 'ARCHIVED',
      });
      await expect(
        service.addGuest(mockEvent.id, storedClientKey, { name: 'Tamu Baru' }),
      ).rejects.toThrow(ConflictException);

      const pastDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
      prisma.event.findUnique.mockResolvedValueOnce({
        ...mockEvent,
        eventDate: pastDate,
        activeUntil: pastDate,
      });
      await expect(
        service.deleteGuest(mockEvent.id, 'g-1', storedClientKey),
      ).rejects.toThrow(ConflictException);
    });

    it('keeps a draft writable after its estimated date', async () => {
      const longAgo = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        status: 'DRAFT',
        eventDate: longAgo,
        activeUntil: null,
      });
      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu',
          category: 'SALAH',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('stops a trial invitation at 50 guests, whatever package was chosen', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        status: 'DRAFT',
        description: '[PENGAJUAN KLIEN #IRV-000001]',
        clientAccountId: 'client-1',
        order: {
          status: 'AWAITING_PAYMENT',
          packageCode: 'SIGNATURE',
          options: { entitlements: { maxGuests: 300 } },
        },
      });
      prisma.guest.count.mockResolvedValue(50);
      await expect(
        service.addGuest(mockEvent.id, storedClientKey, { name: 'Ke-51' }),
      ).rejects.toThrow('Aktifkan undangan untuk menambah tamu.');
    });

    it('validates Guest.category enum and blocks duplicate phone number per event in client portal', async () => {
      prisma.event.findUnique.mockResolvedValue(mockEvent);

      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu Kategori Salah',
          category: 'INVALID_CAT',
        }),
      ).rejects.toThrow(BadRequestException);

      prisma.guest.findFirst.mockResolvedValueOnce({ id: 'existing-guest-1' });
      await expect(
        service.addGuest(mockEvent.id, storedClientKey, {
          name: 'Tamu Nomor Dobel',
          category: 'VIP',
          phoneNumber: '081234567890',
        }),
      ).rejects.toThrow(ConflictException);
    });

    describe('quota when a guest leaves CREW_VENDOR', () => {
      const cappedEvent = {
        ...mockEvent,
        order: {
          packageCode: 'SACRED',
          options: { entitlements: { maxGuests: 50 } },
        },
      };
      const crewGuest = {
        id: 'crew-1',
        eventId: mockEvent.id,
        category: 'CREW_VENDOR',
        isWalkIn: false,
      };

      beforeEach(() => {
        prisma.event.findUnique.mockResolvedValue(cappedEvent);
        prisma.guest.findFirst.mockResolvedValue(crewGuest);
        prisma.guest.update.mockResolvedValue({
          id: 'crew-1',
          name: 'Kru',
          category: 'REGULAR',
          phoneNumber: null,
          email: null,
          tableNumber: null,
          maxPax: 1,
          customGreeting: null,
          createdAt: new Date(),
          invitation: null,
        });
      });

      it('rejects the category change when the quota is full, without updating', async () => {
        setLockedGuestCount(50);

        await expect(
          service.updateGuest(mockEvent.id, 'crew-1', storedClientKey, {
            category: 'REGULAR',
          }),
        ).rejects.toThrow(
          'Batas maksimum kuota hingga 50 undangan (1 undangan bisa untuk keluarga) telah tercapai.',
        );
        expect(prisma.guest.update).not.toHaveBeenCalled();
      });

      it('takes the last slot by locking the event, counting, then updating in one transaction', async () => {
        setLockedGuestCount(49);

        const updated = await service.updateGuest(
          mockEvent.id,
          'crew-1',
          storedClientKey,
          { category: 'REGULAR' },
        );

        expect(updated.id).toBe('crew-1');
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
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
        expect(prisma.guest.count).not.toHaveBeenCalled();
        expect(mockTx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
          prisma.guest.update.mock.invocationCallOrder[0],
        );
      });

      it.each([
        [
          'other fields of a crew guest',
          crewGuest,
          { name: 'Kru Baru', tableNumber: 'A1' },
        ],
        [
          'a crew guest saved with the same category',
          crewGuest,
          { name: 'Kru Baru', category: 'CREW_VENDOR' },
        ],
        [
          'a guest that already uses the quota',
          { ...crewGuest, category: 'REGULAR' },
          { category: 'VIP' },
        ],
        [
          'a walk-in crew guest',
          { ...crewGuest, isWalkIn: true },
          { category: 'REGULAR' },
        ],
      ])(
        'still updates %s when the quota is full',
        async (_label, current, dto) => {
          prisma.guest.findFirst.mockResolvedValue(current);
          setLockedGuestCount(50);

          await service.updateGuest(
            mockEvent.id,
            'crew-1',
            storedClientKey,
            dto,
          );

          expect(prisma.guest.update).toHaveBeenCalledTimes(1);
        },
      );

      it('applies the default portal cap of 2000 when the event has no order', async () => {
        prisma.event.findUnique.mockResolvedValue({
          ...mockEvent,
          order: null,
        });
        setLockedGuestCount(2000);

        await expect(
          service.updateGuest(mockEvent.id, 'crew-1', storedClientKey, {
            category: 'REGULAR',
          }),
        ).rejects.toThrow(/hingga 2000 undangan/);
        expect(prisma.guest.update).not.toHaveBeenCalled();
      });
    });
  });

  describe('PortalAccess discriminated access (key vs client)', () => {
    const ownedEvent = {
      ...mockEvent,
      clientAccountId: 'client-1',
    };

    it('rejects empty or missing key via { kind: "key" }', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);

      await expect(
        service.validateAccess(ownedEvent.id, { kind: 'key', key: '' }),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        service.validateAccess(ownedEvent.id, { kind: 'key', key: undefined }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects key access when clientPortalEnabled is false', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        content: { clientKey: storedClientKey, clientPortalEnabled: false },
      });

      await expect(
        service.validateAccess(ownedEvent.id, {
          kind: 'key',
          key: storedClientKey,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows signed-in owner via { kind: "client" } even when clientPortalEnabled is false', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        content: { clientKey: storedClientKey, clientPortalEnabled: false },
      });

      const result = await service.validateAccess(ownedEvent.id, {
        kind: 'client',
        clientId: 'client-1',
      });

      expect(result.event.id).toBe(ownedEvent.id);
      expect(result.validKey).toBe('');
    });

    it('returns 404 NotFoundException when client does not own the event', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);

      await expect(
        service.validateAccess(ownedEvent.id, {
          kind: 'client',
          clientId: 'client-other',
        }),
      ).rejects.toThrow(NotFoundException);

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        clientAccountId: null,
      });

      await expect(
        service.validateAccess(ownedEvent.id, {
          kind: 'client',
          clientId: 'client-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('omits clientKey from getPortalData response when accessed by signed-in client', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.guest.findMany.mockResolvedValue([]);
      prisma.wish.count.mockResolvedValue(0);
      prisma.wish.findMany.mockResolvedValue([]);

      const data = await service.getPortalData(ownedEvent.id, {
        kind: 'client',
        clientId: 'client-1',
      });

      expect(data.event).not.toHaveProperty('clientKey');
      expect(JSON.stringify(data)).not.toContain(storedClientKey);
    });

    it('enforces 50-guest trial quota and rejects archived/expired events for signed-in client addGuest', async () => {
      const trialEvent = {
        ...ownedEvent,
        status: 'DRAFT',
        description: '[PENGAJUAN KLIEN]',
      };
      prisma.event.findUnique.mockResolvedValue(trialEvent);
      prisma.guest.count.mockResolvedValue(50);

      await expect(
        service.addGuest(
          trialEvent.id,
          { kind: 'client', clientId: 'client-1' },
          { name: 'Tamu ke-51' },
        ),
      ).rejects.toThrow(/50 tamu/);

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        status: 'ARCHIVED',
      });
      prisma.guest.count.mockResolvedValue(0);

      await expect(
        service.addGuest(
          ownedEvent.id,
          { kind: 'client', clientId: 'client-1' },
          { name: 'Tamu Baru' },
        ),
      ).rejects.toThrow(ConflictException);

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        status: 'PUBLISHED',
        eventDate: new Date('2020-01-01T00:00:00.000Z'),
        activeUntil: new Date('2020-02-01T00:00:00.000Z'),
      });

      await expect(
        service.addGuest(
          ownedEvent.id,
          { kind: 'client', clientId: 'client-1' },
          { name: 'Tamu Expired' },
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('meal options & meal choice (Tahap 5.2)', () => {
    const owner = { kind: 'client' as const, clientId: 'client-1' };
    const ownedEvent = {
      ...mockEvent,
      clientAccountId: 'client-1',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() + 86_400_000 * 7),
      activeUntil: new Date(Date.now() + 86_400_000 * 30),
      mealOptions: ['Paket Ayam', 'Vegetarian'],
    };

    it('returns event mealOptions and guest invitation mealChoice in getPortalData', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.guest.findMany.mockResolvedValue([
        {
          id: 'g-1',
          name: 'Budi',
          category: 'REGULAR',
          phoneNumber: null,
          email: null,
          tableNumber: 'A-1',
          maxPax: 2,
          isWalkIn: false,
          customGreeting: null,
          createdAt: new Date('2026-12-01T00:00:00.000Z'),
          invitation: {
            id: 'inv-1',
            uniqueCode: 'code-1',
            status: 'RSVP_YES',
            rsvpPax: 2,
            mealChoice: 'Paket Ayam',
            updatedAt: new Date('2026-12-02T00:00:00.000Z'),
            attendances: [],
          },
        },
      ]);

      const data = await service.getPortalData(ownedEvent.id, owner);
      expect(data.event.mealOptions).toEqual(['Paket Ayam', 'Vegetarian']);
      expect(data.guests[0].invitation?.mealChoice).toBe('Paket Ayam');
    });

    it('normalizes and saves mealOptions, clears to JsonNull when empty, and rejects wrong owner or archived event', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      const saved = await service.updateMealOptions(ownedEvent.id, owner, [
        '  Paket   Ayam ',
        'paket ayam',
        'Ikan Bakar',
      ]);
      expect(saved).toEqual({ mealOptions: ['Paket Ayam', 'Ikan Bakar'] });
      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: ownedEvent.id },
        data: { mealOptions: ['Paket Ayam', 'Ikan Bakar'] },
      });

      const cleared = await service.updateMealOptions(ownedEvent.id, owner, []);
      expect(cleared).toEqual({ mealOptions: [] });
      expect(prisma.event.update).toHaveBeenLastCalledWith({
        where: { id: ownedEvent.id },
        data: { mealOptions: Prisma.JsonNull },
      });

      await expect(
        service.updateMealOptions(
          ownedEvent.id,
          { kind: 'client', clientId: 'other' },
          ['Ayam'],
        ),
      ).rejects.toThrow(NotFoundException);

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        status: 'ARCHIVED',
      });
      await expect(
        service.updateMealOptions(ownedEvent.id, owner, ['Ayam']),
      ).rejects.toThrow(ConflictException);
    });

    it('updates or clears guest mealChoice and rejects unlisted options', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.guest.findFirst.mockResolvedValue({
        id: 'g-1',
        eventId: ownedEvent.id,
        category: 'REGULAR',
        isWalkIn: false,
        invitation: { id: 'inv-1' },
      });
      prisma.guest.update.mockResolvedValue({
        id: 'g-1',
        name: 'Budi',
        category: 'REGULAR',
        phoneNumber: null,
        email: null,
        tableNumber: null,
        maxPax: 2,
        customGreeting: null,
        createdAt: new Date(),
        invitation: {
          id: 'inv-1',
          uniqueCode: 'code-1',
          status: 'RSVP_YES',
          rsvpPax: 2,
          mealChoice: 'Vegetarian',
          updatedAt: new Date(),
        },
      });

      const updated = await service.updateGuest(ownedEvent.id, 'g-1', owner, {
        mealChoice: 'vegetarian',
      });
      expect(prisma.guest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { invitation: { update: { mealChoice: 'Vegetarian' } } },
        }),
      );
      expect(updated.invitation?.mealChoice).toBe('Vegetarian');

      await expect(
        service.updateGuest(ownedEvent.id, 'g-1', owner, {
          mealChoice: 'Menu Tidak Ada',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('gift notes CRUD (Tahap 5.3)', () => {
    const owner = { kind: 'client' as const, clientId: 'client-1' };
    const ownedEvent = {
      ...mockEvent,
      clientAccountId: 'client-1',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() + 86_400_000 * 7),
      activeUntil: new Date(Date.now() + 86_400_000 * 30),
    };
    const now = new Date('2026-12-31T01:00:00.000Z');

    it('lists gift notes with summary totals and blocks other clients', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.giftNote.findMany.mockResolvedValue([
        {
          id: 'gn-1',
          senderName: 'Budi',
          kind: 'TRANSFER',
          amount: 500_000,
          itemName: null,
          notes: 'Selamat',
          thankedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'gn-2',
          senderName: 'Citra',
          kind: 'ITEM',
          amount: null,
          itemName: 'Set gelas',
          notes: null,
          thankedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      const result = await service.listGiftNotes(ownedEvent.id, owner);
      expect(result.items).toHaveLength(2);
      expect(result.summary).toEqual({
        totalNotes: 2,
        transferAmount: 500_000,
        cashAmount: 0,
        totalAmount: 500_000,
        itemCount: 1,
        thankedCount: 1,
      });

      await expect(
        service.listGiftNotes(ownedEvent.id, {
          kind: 'client',
          clientId: 'other',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('creates, updates, and deletes gift notes, enforcing ITEM name, limit, and read-only checks', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.giftNote.count.mockResolvedValue(0);
      prisma.giftNote.create.mockResolvedValue({
        id: 'gn-1',
        senderName: 'Budi',
        kind: 'TRANSFER',
        amount: 250_000,
        itemName: null,
        notes: null,
        thankedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      const created = await service.createGiftNote(ownedEvent.id, owner, {
        senderName: '  Budi  ',
        kind: 'TRANSFER',
        amount: 250_000,
      });
      expect(created.id).toBe('gn-1');
      expect(created.amount).toBe(250_000);

      await expect(
        service.createGiftNote(ownedEvent.id, owner, {
          senderName: 'Citra',
          kind: 'ITEM',
        }),
      ).rejects.toThrow(BadRequestException);

      prisma.giftNote.count.mockResolvedValueOnce(2000);
      await expect(
        service.createGiftNote(ownedEvent.id, owner, {
          senderName: 'Limit',
          kind: 'CASH',
          amount: 1000,
        }),
      ).rejects.toThrow(BadRequestException);

      prisma.giftNote.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.updateGiftNote(ownedEvent.id, 'missing', owner, {
          thanked: true,
        }),
      ).rejects.toThrow(NotFoundException);

      prisma.giftNote.findFirst.mockResolvedValueOnce({
        id: 'gn-1',
        senderName: 'Budi',
        kind: 'TRANSFER',
        amount: 250_000,
        itemName: null,
        notes: null,
        thankedAt: null,
      });
      prisma.giftNote.update.mockResolvedValueOnce({
        id: 'gn-1',
        senderName: 'Budi',
        kind: 'TRANSFER',
        amount: 250_000,
        itemName: null,
        notes: null,
        thankedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const updated = await service.updateGiftNote(
        ownedEvent.id,
        'gn-1',
        owner,
        { thanked: true },
      );
      expect(updated.thankedAt).toBe(now.toISOString());

      prisma.giftNote.findFirst.mockResolvedValueOnce({ id: 'gn-1' });
      const deleted = await service.deleteGiftNote(
        ownedEvent.id,
        'gn-1',
        owner,
      );
      expect(deleted).toEqual({ success: true, id: 'gn-1' });

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        status: 'ARCHIVED',
      });
      await expect(
        service.createGiftNote(ownedEvent.id, owner, {
          senderName: 'Arsip',
          kind: 'CASH',
          amount: 1000,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('wish visibility & guest WA template (Tahap 5.4)', () => {
    const owner = { kind: 'client' as const, clientId: 'client-1' };
    const ownedEvent = {
      ...mockEvent,
      clientAccountId: 'client-1',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() + 86_400_000 * 7),
      activeUntil: new Date(Date.now() + 86_400_000 * 30),
    };
    const hiddenTime = new Date('2026-12-31T02:00:00.000Z');

    it('hides and unhides a wish, rejects missing wish or archived event', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.wish.findFirst.mockResolvedValueOnce({ id: 'w-1' });
      prisma.wish.update.mockResolvedValueOnce({
        id: 'w-1',
        hiddenAt: hiddenTime,
      });

      const hidden = await service.setWishVisibility(
        ownedEvent.id,
        'w-1',
        owner,
        true,
      );
      expect(hidden).toEqual({
        id: 'w-1',
        hidden: true,
        hiddenAt: hiddenTime.toISOString(),
      });

      prisma.wish.findFirst.mockResolvedValueOnce({ id: 'w-1' });
      prisma.wish.update.mockResolvedValueOnce({ id: 'w-1', hiddenAt: null });
      const shown = await service.setWishVisibility(
        ownedEvent.id,
        'w-1',
        owner,
        false,
      );
      expect(shown).toEqual({ id: 'w-1', hidden: false, hiddenAt: null });

      prisma.wish.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.setWishVisibility(ownedEvent.id, 'missing', owner, true),
      ).rejects.toThrow(NotFoundException);

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        status: 'ARCHIVED',
      });
      await expect(
        service.setWishVisibility(ownedEvent.id, 'w-1', owner, true),
      ).rejects.toThrow(ConflictException);
    });

    it('saves, clears, validates, and guards guest WA message template', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      const saved = await service.updateGuestMessageTemplate(
        ownedEvent.id,
        owner,
        '  Halo {nama},\nBuka: {link}  ',
      );
      expect(saved).toEqual({
        guestMessageTemplate: 'Halo {nama},\nBuka: {link}',
      });
      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: ownedEvent.id },
        data: { guestMessageTemplate: 'Halo {nama},\nBuka: {link}' },
      });

      const cleared = await service.updateGuestMessageTemplate(
        ownedEvent.id,
        owner,
        '   ',
      );
      expect(cleared).toEqual({ guestMessageTemplate: null });

      await expect(
        service.updateGuestMessageTemplate(
          ownedEvent.id,
          owner,
          'x'.repeat(1001),
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.updateGuestMessageTemplate(
          ownedEvent.id,
          { kind: 'client', clientId: 'other' },
          'Halo',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('group guests & member RSVP (Tahap 5.5)', () => {
    const owner = { kind: 'client' as const, clientId: 'client-1' };
    const ownedEvent = {
      ...mockEvent,
      clientAccountId: 'client-1',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() + 86_400_000 * 7),
      activeUntil: new Date(Date.now() + 86_400_000 * 30),
    };
    const now = new Date('2026-12-31T03:00:00.000Z');

    it('creates a GROUP guest and aggregates group member yesPax in getPortalData', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.guest.create.mockResolvedValue({
        id: 'grp-1',
        name: 'Grup Kantor',
        kind: 'GROUP',
        category: 'REGULAR',
        phoneNumber: null,
        email: null,
        tableNumber: null,
        maxPax: 2,
        customGreeting: null,
        createdAt: now,
      });
      prisma.invitation.create.mockResolvedValue({
        id: 'inv-grp-1',
        uniqueCode: 'groupcode1234567890123',
        status: InvitationStatus.PENDING,
        rsvpPax: null,
        updatedAt: now,
      });

      const created = await service.addGuest(ownedEvent.id, owner, {
        name: 'Grup Kantor',
        kind: 'GROUP',
        maxPax: 2,
      });
      expect(created.kind).toBe('GROUP');
      expect(created.groupMembers).toEqual([]);

      prisma.guest.findMany.mockResolvedValue([
        {
          id: 'grp-1',
          name: 'Grup Kantor',
          kind: 'GROUP',
          category: 'REGULAR',
          phoneNumber: null,
          email: null,
          tableNumber: null,
          maxPax: 2,
          isWalkIn: false,
          customGreeting: null,
          createdAt: now,
          invitation: {
            id: 'inv-grp-1',
            uniqueCode: 'groupcode1234567890123',
            status: InvitationStatus.PENDING,
            rsvpPax: null,
            mealChoice: null,
            updatedAt: now,
            attendances: [],
          },
        },
      ]);
      prisma.guestGroupMember.findMany.mockResolvedValue([
        {
          id: 'm-1',
          guestId: 'grp-1',
          memberName: 'Rina',
          response: 'YES',
          pax: 2,
          mealChoice: 'Paket Ayam',
          notes: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'm-2',
          guestId: 'grp-1',
          memberName: 'Dodi',
          response: 'NO',
          pax: null,
          mealChoice: null,
          notes: null,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      const data = await service.getPortalData(ownedEvent.id, owner);
      expect(data.guests[0].kind).toBe('GROUP');
      expect(data.guests[0].groupMembers).toHaveLength(2);
      expect(data.stats.rsvpYesCount).toBe(1);
      expect(data.stats.rsvpNoCount).toBe(1);
      expect(data.stats.rsvpYesPax).toBe(2);
    });

    it('deletes a group member entry and rejects missing or archived', async () => {
      prisma.event.findUnique.mockResolvedValue(ownedEvent);
      prisma.guestGroupMember.findFirst.mockResolvedValueOnce({ id: 'm-1' });
      const res = await service.deleteGroupMember(
        ownedEvent.id,
        'grp-1',
        'm-1',
        owner,
      );
      expect(res).toEqual({ success: true, id: 'm-1' });

      prisma.guestGroupMember.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.deleteGroupMember(ownedEvent.id, 'grp-1', 'missing', owner),
      ).rejects.toThrow(NotFoundException);

      prisma.event.findUnique.mockResolvedValue({
        ...ownedEvent,
        status: 'ARCHIVED',
      });
      await expect(
        service.deleteGroupMember(ownedEvent.id, 'grp-1', 'm-1', owner),
      ).rejects.toThrow(ConflictException);
    });
  });
});
