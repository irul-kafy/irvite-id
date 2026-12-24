import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from 'database';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from './activity-logs.service';
import { PRICING_MASTER_LOG_ACTION } from '../orders/packages';
import {
  CLIENT_REVIEW_DELETED_ACTION,
  CLIENT_REVIEW_UPSERT_ACTION,
  TESTIMONIAL_FALLBACK_ACTION,
} from '../showcase/showcase-stories.service';
import {
  SHOWCASE_ASSET_FALLBACK_ACTION,
  SHOWCASE_FALLBACK_LOG_ACTION,
} from '../showcase/showcase.service';

describe('ActivityLogsService', () => {
  let service: ActivityLogsService;
  let prisma: {
    activityLog: {
      create: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
      deleteMany: jest.Mock;
    };
  };

  const superAdminUser: AuthenticatedUser = {
    id: 'user-super-admin',
    email: 'super@irvite.id',
    role: Role.SUPER_ADMIN,
  };

  const adminUser: AuthenticatedUser = {
    id: 'user-admin',
    email: 'admin@irvite.id',
    role: Role.ADMIN,
  };

  const staffUser: AuthenticatedUser = {
    id: 'user-staff',
    email: 'staff@irvite.id',
    role: Role.STAFF,
  };

  beforeEach(async () => {
    prisma = {
      activityLog: {
        create: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        deleteMany: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityLogsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<ActivityLogsService>(ActivityLogsService);
  });

  describe('record', () => {
    it('creates an activity log successfully', async () => {
      const mockResult = {
        id: 'log-1',
        action: 'ORDER_CREATE',
        entityType: 'Order',
        entityId: 'ord-123',
        createdAt: new Date(),
      };
      prisma.activityLog.create.mockResolvedValue(mockResult);

      const res = await service.record({
        action: 'ORDER_CREATE',
        entityType: 'Order',
        entityId: 'ord-123',
        actorUserId: 'user-1',
        actorRole: Role.ADMIN,
        eventId: 'evt-1',
        metadata: { price: 199000 },
        ip: '127.0.0.1',
      });

      expect(prisma.activityLog.create).toHaveBeenCalledWith({
        data: {
          actorUserId: 'user-1',
          actorRole: Role.ADMIN,
          action: 'ORDER_CREATE',
          entityType: 'Order',
          entityId: 'ord-123',
          eventId: 'evt-1',
          metadata: { price: 199000 },
          ip: '127.0.0.1',
        },
      });
      expect(res).toEqual(mockResult);
    });

    it('fails safely and returns null without throwing if DB error occurs', async () => {
      prisma.activityLog.create.mockRejectedValue(new Error('DB connection lost'));

      const res = await service.record({
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: 'test@irvite.id',
      });

      expect(res).toBeNull();
    });
  });

  describe('listLogs', () => {
    it('throws ForbiddenException when accessed by STAFF role', async () => {
      await expect(service.listLogs({}, staffUser)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('allows SUPER_ADMIN to query all logs without ownership restriction', async () => {
      prisma.activityLog.count.mockResolvedValue(1);
      prisma.activityLog.findMany.mockResolvedValue([
        { id: 'log-1', action: 'EVENT_UPDATE' },
      ]);

      const res = await service.listLogs({ page: 1, limit: 10 }, superAdminUser);

      expect(prisma.activityLog.count).toHaveBeenCalledWith({ where: {} });
      expect(res.data).toHaveLength(1);
      expect(res.meta.total).toBe(1);
    });

    it('scopes ADMIN queries to their own actions or events', async () => {
      prisma.activityLog.count.mockResolvedValue(1);
      prisma.activityLog.findMany.mockResolvedValue([
        { id: 'log-2', action: 'CHECK_IN' },
      ]);

      await service.listLogs({ action: 'CHECK_IN' }, adminUser);

      expect(prisma.activityLog.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          action: 'CHECK_IN',
          OR: [
            { actorUserId: adminUser.id },
            { event: { userId: adminUser.id } },
          ],
        }),
      });
    });
  });

  describe('cleanupOldLogs', () => {
    const ids = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `log-${i}` }));

    it('deletes only logs older than the retention period, by id', async () => {
      prisma.activityLog.findMany.mockResolvedValue(ids(2));
      prisma.activityLog.deleteMany.mockResolvedValue({ count: 2 });

      const before = Date.now();
      const res = await service.cleanupOldLogs(180);

      expect(res).toMatchObject({ deletedCount: 2, done: true });
      const [[args]] = prisma.activityLog.findMany.mock.calls as [
        [{ where: { createdAt: { lt: Date } } }],
      ];
      const cutoff = args.where.createdAt.lt.getTime();
      expect(Math.abs(before - 180 * 86_400_000 - cutoff)).toBeLessThan(5000);
      expect(prisma.activityLog.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['log-0', 'log-1'] } },
      });
    });

    it('never picks rows that hold app data instead of history', async () => {
      prisma.activityLog.findMany.mockResolvedValue([]);
      await service.cleanupOldLogs();

      const [[args]] = prisma.activityLog.findMany.mock.calls as [
        [{ where: { action: { notIn: string[] } } }],
      ];
      const kept = [
        CLIENT_REVIEW_DELETED_ACTION,
        CLIENT_REVIEW_UPSERT_ACTION,
        SHOWCASE_FALLBACK_LOG_ACTION,
        PRICING_MASTER_LOG_ACTION,
        SHOWCASE_ASSET_FALLBACK_ACTION,
        TESTIMONIAL_FALLBACK_ACTION,
      ];
      expect([...args.where.action.notIn].sort()).toEqual(kept.sort());
    });

    it('repeats until a batch is not full', async () => {
      prisma.activityLog.findMany
        .mockResolvedValueOnce(ids(1000))
        .mockResolvedValueOnce(ids(3));
      prisma.activityLog.deleteMany
        .mockResolvedValueOnce({ count: 1000 })
        .mockResolvedValueOnce({ count: 3 });

      const res = await service.cleanupOldLogs();

      expect(res).toMatchObject({ deletedCount: 1003, done: true });
    });

    it('deletes nothing when no log is old enough', async () => {
      prisma.activityLog.findMany.mockResolvedValue([]);
      const res = await service.cleanupOldLogs();
      expect(res).toMatchObject({ deletedCount: 0, done: true });
      expect(prisma.activityLog.deleteMany).not.toHaveBeenCalled();
    });

    it('stops at the time budget and says it is not done', async () => {
      prisma.activityLog.findMany.mockResolvedValue(ids(1000));
      prisma.activityLog.deleteMany.mockResolvedValue({ count: 1000 });
      const start = Date.now();
      const clock = jest.spyOn(Date, 'now');
      [start, start, start, start + 41_000].forEach((t) =>
        clock.mockReturnValueOnce(t),
      );
      clock.mockReturnValue(start + 41_000);
      try {
        const res = await service.cleanupOldLogs();
        expect(res.done).toBe(false);
        expect(res.deletedCount).toBe(1000);
      } finally {
        clock.mockRestore();
      }
    });
  });
});
