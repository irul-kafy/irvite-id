import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from 'database';
import { AttendanceService } from './attendance.service';
import { EventsService } from '../events/events.service';
import { ClientEventPortalService } from '../client-events/client-event-portal.service';
import { mapToReportRow } from '../reports/report-read-model';
import type { PrismaService } from '../database/prisma.service';
import type { ReportsService } from '../reports/reports.service';
import type { MediaStorageService } from '../media/media-storage.service';

describe('Tahap 5.1: Family Scanner (Buku tamu dijaga keluarga)', () => {
  describe('EventsService.setFamilyScanner', () => {
    const baseEvent = {
      id: 'ev-1',
      userId: 'admin-owner',
      title: 'Raka & Sinta',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() + 86_400_000 * 14),
      activeUntil: new Date(Date.now() + 86_400_000 * 44),
      familyScannerEnabled: false,
      familyScannerOpenedAt: null,
      familyScannerClosedAt: null,
      familyScannerUpdatedById: null,
    };

    const makeService = () => {
      const activityCreate = jest.fn().mockResolvedValue({});
      const prisma = {
        event: {
          findFirst: jest.fn().mockResolvedValue(baseEvent),
          update: jest
            .fn()
            .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
              Promise.resolve({
                ...baseEvent,
                ...data,
                familyScannerUpdatedBy: {
                  id: data.familyScannerUpdatedById,
                  email: 'admin@irvite.id',
                },
              }),
            ),
        },
        activityLog: { create: activityCreate },
      };
      const service = new EventsService(
        prisma as unknown as PrismaService,
        {} as MediaStorageService,
      );
      return { service, prisma, activityCreate };
    };

    it('lets SUPER_ADMIN open and close family scanner and logs activity', async () => {
      const { service, prisma, activityCreate } = makeService();
      const actor = {
        id: 'super-1',
        email: 'super@irvite.id',
        role: Role.SUPER_ADMIN,
      };

      const opened = await service.setFamilyScanner('ev-1', true, actor);
      expect(opened.familyScannerEnabled).toBe(true);
      expect(opened.familyScannerOpenedAt).toBeInstanceOf(Date);
      expect(opened.familyScannerUpdatedById).toBe('super-1');
      expect(activityCreate).toHaveBeenCalledWith(
        expect.objectContaining<{ data: unknown }>({
          data: expect.objectContaining<{ action: string; eventId: string }>({
            action: 'EVENT_FAMILY_SCANNER_OPENED',
            eventId: 'ev-1',
          }) as unknown,
        }),
      );

      prisma.event.findFirst.mockResolvedValue({
        ...baseEvent,
        familyScannerEnabled: true,
        familyScannerOpenedAt: new Date(),
      });
      const closed = await service.setFamilyScanner('ev-1', false, actor);
      expect(closed.familyScannerEnabled).toBe(false);
      expect(closed.familyScannerClosedAt).toBeInstanceOf(Date);
      expect(activityCreate).toHaveBeenCalledWith(
        expect.objectContaining<{ data: unknown }>({
          data: expect.objectContaining<{ action: string; eventId: string }>({
            action: 'EVENT_FAMILY_SCANNER_CLOSED',
            eventId: 'ev-1',
          }) as unknown,
        }),
      );
    });

    it('rejects non-owner ADMIN with 404', async () => {
      const { service, prisma } = makeService();
      prisma.event.findFirst.mockResolvedValue(null);
      await expect(
        service.setFamilyScanner('ev-1', true, {
          id: 'other-admin',
          email: 'other@irvite.id',
          role: Role.ADMIN,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects opening scanner for an ARCHIVED event', async () => {
      const { service, prisma } = makeService();
      prisma.event.findFirst.mockResolvedValue({
        ...baseEvent,
        status: 'ARCHIVED',
      });
      await expect(
        service.setFamilyScanner('ev-1', true, {
          id: 'super-1',
          email: 'super@irvite.id',
          role: Role.SUPER_ADMIN,
        }),
      ).rejects.toThrow();
    });

    it('rejects opening scanner for a DRAFT event', async () => {
      const { service, prisma } = makeService();
      prisma.event.findFirst.mockResolvedValue({
        ...baseEvent,
        status: 'DRAFT',
      });
      await expect(
        service.setFamilyScanner('ev-1', true, {
          id: 'super-1',
          email: 'super@irvite.id',
          role: Role.SUPER_ADMIN,
        }),
      ).rejects.toThrow();
    });
  });

  describe('AttendanceService family scanner methods', () => {
    const enabledEvent = {
      id: 'ev-1',
      title: 'Raka & Sinta',
      slug: 'raka-sinta',
      eventDate: new Date('2027-02-14T00:00:00Z'),
      activeUntil: new Date('2027-03-14T00:00:00Z'),
      locationDetails: 'Jakarta',
      status: 'PUBLISHED',
      templateId: null,
      clientAccountId: 'client-1',
      familyScannerEnabled: true,
      content: {},
    };

    const makeAttendanceService = (
      eventOverride?: Record<string, unknown> | null,
    ) => {
      const createdAttendances: Array<Record<string, unknown>> = [];
      const createdCheckIns: Array<Record<string, unknown>> = [];
      const db = {
        event: {
          findFirst: jest
            .fn()
            .mockResolvedValue(
              eventOverride === undefined
                ? enabledEvent
                : eventOverride === null
                  ? null
                  : { ...enabledEvent, ...eventOverride },
            ),
          findUnique: jest.fn().mockResolvedValue(enabledEvent),
        },
        invitation: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'inv-1',
            eventId: 'ev-1',
            uniqueCode: 'ABCDEFGHIJKLMNOPQRSTUV',
            status: 'RSVP_YES',
            rsvpPax: 2,
            guest: {
              id: 'g-1',
              eventId: 'ev-1',
              name: 'Budi',
              category: 'FAMILY',
              maxPax: 3,
              customGreeting: null,
              tableNumber: 'A1',
              isWalkIn: false,
            },
            attendances: [
              {
                id: 'att-1',
                scannedPax: 1,
                scannedAt: new Date('2027-02-14T03:00:00Z'),
                status: 'VALID',
                checkIns: [
                  {
                    id: 'ci-1',
                    scannedPax: 1,
                    scannedAt: new Date('2027-02-14T03:00:00Z'),
                    scannedById: 'staff-1',
                    scannerSource: 'STAFF',
                  },
                ],
              },
            ],
          }),
          findFirst: jest.fn(),
        },
        guest: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'g-1',
              name: 'Budi',
              category: 'FAMILY',
              maxPax: 3,
              customGreeting: null,
              tableNumber: 'A1',
              invitation: {
                id: 'inv-1',
                uniqueCode: 'ABCDEFGHIJKLMNOPQRSTUV',
                status: 'RSVP_YES',
                rsvpPax: 2,
                attendances: [
                  {
                    scannedPax: 2,
                    scannedAt: new Date('2027-02-14T03:00:00Z'),
                    status: 'VALID',
                    scannerSource: 'FAMILY',
                    staff: null,
                  },
                ],
              },
            },
          ]),
        },
        attendance: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest
            .fn()
            .mockImplementation(
              ({ data }: { data: Record<string, unknown> }) => {
                createdAttendances.push(data);
                return Promise.resolve({ id: 'att-new', ...data });
              },
            ),
          update: jest.fn().mockResolvedValue({ id: 'att-1' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          delete: jest.fn().mockResolvedValue({ id: 'att-1' }),
        },
        attendanceCheckIn: {
          create: jest
            .fn()
            .mockImplementation(
              ({ data }: { data: Record<string, unknown> }) => {
                createdCheckIns.push(data);
                return Promise.resolve({ id: 'ci-new', ...data });
              },
            ),
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'ci-fam',
              scannedPax: 2,
              scannedAt: new Date('2027-02-14T03:00:00Z'),
              scannerSource: 'FAMILY',
              staff: null,
              attendance: {
                invitation: {
                  guest: {
                    id: 'g-1',
                    name: 'Budi',
                    category: 'FAMILY',
                    maxPax: 3,
                    customGreeting: null,
                  },
                },
              },
            },
          ]),
          delete: jest.fn().mockResolvedValue({}),
        },
        offlineSyncOp: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({}),
        },
        user: {
          findUnique: jest.fn(),
        },
        $transaction: jest.fn(),
      };
      db.$transaction.mockImplementation(
        (fn: (tx: typeof db) => Promise<unknown>) => fn(db),
      );
      const service = new AttendanceService(
        db as unknown as PrismaService,
        {} as ReportsService,
      );
      return { service, db, createdAttendances, createdCheckIns };
    };

    it('rejects non-owner client with 404 across family scanner methods', async () => {
      const { service } = makeAttendanceService(null);
      await expect(
        service.resolveForClient('ev-1', 'other-client', 'CODE'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.checkInForClient('ev-1', 'other-client', 'CODE', 1),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.getOfflineSnapshotForClient('ev-1', 'other-client'),
      ).rejects.toThrow(NotFoundException);
    });

    it('immediately rejects with 403 when familyScannerEnabled is false', async () => {
      const { service } = makeAttendanceService({
        familyScannerEnabled: false,
      });
      await expect(
        service.resolveForClient('ev-1', 'client-1', 'ABCDEFGHIJKLMNOPQRSTUV'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.checkInForClient(
          'ev-1',
          'client-1',
          'ABCDEFGHIJKLMNOPQRSTUV',
          1,
        ),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.walkInCheckInForClient('ev-1', 'client-1', {
          name: 'Tamu Dadakan',
          pax: 1,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.getOfflineSnapshotForClient('ev-1', 'client-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects family scanner on a DRAFT event with 403', async () => {
      const { service } = makeAttendanceService({ status: 'DRAFT' });
      await expect(
        service.resolveForClient('ev-1', 'client-1', 'ABCDEFGHIJKLMNOPQRSTUV'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects with 403 when event is ARCHIVED even if flag was left true', async () => {
      const { service } = makeAttendanceService({
        status: 'ARCHIVED',
        familyScannerEnabled: true,
      });
      await expect(
        service.checkInForClient(
          'ev-1',
          'client-1',
          'ABCDEFGHIJKLMNOPQRSTUV',
          1,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('records scannedById: null and scannerSource: FAMILY on checkInForClient', async () => {
      const { service, createdAttendances, createdCheckIns } =
        makeAttendanceService();
      const res = await service.checkInForClient(
        'ev-1',
        'client-1',
        'ABCDEFGHIJKLMNOPQRSTUV',
        2,
      );
      expect(res.result).toBe('CHECKED_IN');
      expect(createdAttendances[0]).toMatchObject({
        scannedById: null,
        scannerSource: 'FAMILY',
        scannedPax: 2,
      });
      expect(createdCheckIns[0]).toMatchObject({
        scannedById: null,
        scannerSource: 'FAMILY',
        scannedPax: 2,
      });
    });

    it('resolveForClient hides staff scannedById and exposes scannerSource', async () => {
      const { service } = makeAttendanceService();
      const res = await service.resolveForClient(
        'ev-1',
        'client-1',
        'ABCDEFGHIJKLMNOPQRSTUV',
      );
      expect(JSON.stringify(res)).not.toContain('staff-1');
      expect(res.checkIns[0]).toMatchObject({
        scannedPax: 1,
        scannerSource: 'STAFF',
      });
    });

    it('getClientLiveAttendance handles null staff on FAMILY scans without leaking emails', async () => {
      const { service } = makeAttendanceService();
      const res = await service.getClientLiveAttendance('ev-1', 'client-1');
      expect(JSON.stringify(res)).not.toContain('scannedBy');
      expect(res.recentCheckIns[0]).toMatchObject({
        scannerSource: 'FAMILY',
      });
    });

    it('getLiveAttendance (admin) shows Keluarga for FAMILY scans with null staff', async () => {
      const { service, db } = makeAttendanceService();
      db.user.findUnique.mockResolvedValue({
        id: 'admin-1',
        role: Role.SUPER_ADMIN,
        isActive: true,
      });
      db.event.findUnique.mockResolvedValue({
        ...enabledEvent,
        staffEvents: [],
      });
      const res = await service.getLiveAttendance(
        'ev-1',
        'admin-1',
        Role.SUPER_ADMIN,
      );
      expect(res.guests[0].scannedBy).toBe('Keluarga');
      expect(res.recentCheckIns[0].scannedBy).toBe('Keluarga');
    });
  });

  describe('ClientEventPortalService exposes familyScannerEnabled only (no admin email)', () => {
    it('returns familyScannerEnabled boolean without updatedBy info', async () => {
      const prisma = {
        event: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'ev-1',
            title: 'Raka & Sinta',
            slug: 'raka-sinta',
            status: 'PUBLISHED',
            description: null,
            clientAccountId: 'client-1',
            eventDate: new Date('2027-02-14T00:00:00Z'),
            activeUntil: new Date('2027-03-14T00:00:00Z'),
            locationDetails: 'Jakarta',
            templateId: null,
            content: {},
            familyScannerEnabled: true,
            template: null,
            order: null,
          }),
        },
        clientAccount: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ name: 'Raka', phone: '628123' }),
        },
        media: { findMany: jest.fn().mockResolvedValue([]) },
        invitation: { count: jest.fn().mockResolvedValue(0) },
        guest: { count: jest.fn().mockResolvedValue(0) },
        wish: { count: jest.fn().mockResolvedValue(0) },
        eventDesignVersion: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const service = new ClientEventPortalService(
        prisma as unknown as PrismaService,
      );
      const data = await service.get('client-1', 'ev-1');
      expect(data.familyScannerEnabled).toBe(true);
      expect(JSON.stringify(data)).not.toContain('familyScannerUpdatedBy');
    });
  });

  describe('mapToReportRow handles FAMILY scans without staff', () => {
    it('shows Keluarga when staff is null and scannerSource is FAMILY', () => {
      const row = mapToReportRow(
        {
          name: 'Budi',
          category: 'FAMILY',
          maxPax: 2,
          invitation: {
            status: 'RSVP_YES',
            rsvpPax: 2,
            attendances: [
              {
                status: 'VALID',
                scannedPax: 2,
                scannedAt: new Date('2027-02-14T03:00:00Z'),
                scannerSource: 'FAMILY',
                staff: null,
              },
            ],
          },
        },
        0,
      );
      expect(row.scannerEmail).toBe('Keluarga');
    });

    it('summarizes GROUP guest RSVPs in report row', () => {
      const row = mapToReportRow(
        {
          name: 'Grup Kantor',
          kind: 'GROUP',
          category: 'REGULAR',
          maxPax: 1,
          groupMembers: [
            { response: 'YES', pax: 2, mealChoice: 'Ayam' },
            { response: 'NO', pax: null, mealChoice: null },
          ],
          invitation: {
            status: 'PENDING',
            rsvpPax: null,
            attendances: [],
          },
        },
        0,
      );
      expect(row.rsvpStatus).toBe('Grup (1 hadir, 1 tidak)');
      expect(row.rsvpPax).toBe(2);
    });
  });
});
