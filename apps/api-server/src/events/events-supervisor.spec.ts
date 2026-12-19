import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from 'database';
import { EventsService } from './events.service';
import { StaffService } from '../staff/staff.service';
import { InvitationsService } from '../invitations/invitations.service';
import { PublicInvitationAccessService } from '../invitations/public-invitation-access.service';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';

describe('Supervisor (ADMIN) Event Assignment & Isolation', () => {
  let eventsService: EventsService;
  let staffService: StaffService;
  let invitationsService: InvitationsService;
  let prisma: {
    event: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    user: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
    };
    invitation: {
      findMany: jest.Mock;
      count: jest.Mock;
    };
    activityLog: {
      create: jest.Mock;
    };
    template?: {
      findUnique: jest.Mock;
    };
    templateVersion?: {
      findFirst: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      event: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      invitation: {
        findMany: jest.fn(),
        count: jest.fn(),
      },
      activityLog: {
        create: jest.fn(),
      },
      templateVersion: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        StaffService,
        InvitationsService,
        {
          provide: MediaStorageService,
          useValue: { deleteFile: jest.fn() },
        },
        {
          provide: PublicInvitationAccessService,
          useValue: {},
        },
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    eventsService = module.get<EventsService>(EventsService);
    staffService = module.get<StaffService>(StaffService);
    invitationsService = module.get<InvitationsService>(InvitationsService);
  });

  describe('EventsService.assignSupervisor', () => {
    it('allows SUPER_ADMIN to assign an event to an active ADMIN (Supervisor) and records audit log', async () => {
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        title: 'Raka & Dinda Wedding',
        userId: 'super-admin-1',
      });
      prisma.user.findUnique.mockResolvedValue({
        id: 'sup-admin-a',
        email: 'supervisor.a@irvite.id',
        role: Role.ADMIN,
        isActive: true,
      });
      prisma.event.update.mockResolvedValue({
        id: 'evt-1',
        userId: 'sup-admin-a',
        title: 'Raka & Dinda Wedding',
        slug: 'raka-dinda',
        status: 'DRAFT',
        content: { couple: {} },
        user: {
          id: 'sup-admin-a',
          email: 'supervisor.a@irvite.id',
          role: Role.ADMIN,
        },
      });
      prisma.activityLog.create.mockResolvedValue({ id: 'log-1' });

      const result = await eventsService.assignSupervisor(
        'evt-1',
        'sup-admin-a',
        {
          id: 'super-admin-1',
          email: 'owner@irvite.id',
          role: Role.SUPER_ADMIN,
        },
      );

      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'evt-1' },
          data: { userId: 'sup-admin-a' },
        }),
      );
      const calls = prisma.activityLog.create.mock.calls as Array<
        Array<{
          data: {
            actorUserId: string;
            actorRole: Role;
            action: string;
            entityType: string;
            entityId: string;
            eventId: string;
            metadata: Record<string, unknown>;
          };
        }>
      >;
      const auditCall = calls[0]?.[0];
      expect(auditCall?.data.actorUserId).toBe('super-admin-1');
      expect(auditCall?.data.actorRole).toBe(Role.SUPER_ADMIN);
      expect(auditCall?.data.action).toBe('EVENT_SUPERVISOR_ASSIGNED');
      expect(auditCall?.data.entityType).toBe('Event');
      expect(auditCall?.data.entityId).toBe('evt-1');
      expect(auditCall?.data.eventId).toBe('evt-1');
      expect(auditCall?.data.metadata).toMatchObject({
        previousUserId: 'super-admin-1',
        assignedUserId: 'sup-admin-a',
        assignedEmail: 'supervisor.a@irvite.id',
        assignedRole: Role.ADMIN,
      });
      expect(result.userId).toBe('sup-admin-a');
      expect(result.user?.email).toBe('supervisor.a@irvite.id');
    });

    it('rejects non-SUPER_ADMIN actors with ForbiddenException', async () => {
      await expect(
        eventsService.assignSupervisor('evt-1', 'sup-admin-b', {
          id: 'sup-admin-a',
          role: Role.ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.event.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when event does not exist', async () => {
      prisma.event.findUnique.mockResolvedValue(null);

      await expect(
        eventsService.assignSupervisor('missing-evt', 'sup-admin-a', {
          id: 'super-admin-1',
          role: Role.SUPER_ADMIN,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects inactive or STAFF target accounts with BadRequestException', async () => {
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        title: 'Test Event',
        userId: 'super-admin-1',
      });
      prisma.user.findUnique.mockResolvedValue({
        id: 'staff-1',
        email: 'scanner@irvite.id',
        role: Role.STAFF,
        isActive: true,
      });

      await expect(
        eventsService.assignSupervisor('evt-1', 'staff-1', {
          id: 'super-admin-1',
          role: Role.SUPER_ADMIN,
        }),
      ).rejects.toThrow(BadRequestException);

      prisma.user.findUnique.mockResolvedValue({
        id: 'sup-inactive',
        email: 'inactive@irvite.id',
        role: Role.ADMIN,
        isActive: false,
      });

      await expect(
        eventsService.assignSupervisor('evt-1', 'sup-inactive', {
          id: 'super-admin-1',
          role: Role.SUPER_ADMIN,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('EventsService.create with assignedUserId', () => {
    it('honors assignedUserId when actor is SUPER_ADMIN', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'sup-admin-a',
        role: Role.ADMIN,
        isActive: true,
      });
      prisma.event.create.mockImplementation(
        ({ data }: { data: { userId: string } }) =>
          Promise.resolve({ id: 'evt-new', userId: data.userId }),
      );

      const created = await eventsService.create(
        'super-admin-1',
        {
          title: 'Budi & Ani',
          slug: 'budi-ani',
          eventDate: '2027-02-14T09:00:00.000Z',
          assignedUserId: 'sup-admin-a',
        },
        Role.SUPER_ADMIN,
      );

      expect(created.userId).toBe('sup-admin-a');
    });

    it('ignores assignedUserId when actor is ADMIN (stays owned by creating ADMIN)', async () => {
      prisma.event.create.mockImplementation(
        ({ data }: { data: { userId: string } }) =>
          Promise.resolve({ id: 'evt-own', userId: data.userId }),
      );

      const created = await eventsService.create(
        'sup-admin-a',
        {
          title: 'Budi & Ani',
          slug: 'budi-ani-2',
          eventDate: '2027-02-14T09:00:00.000Z',
          assignedUserId: 'other-admin-id',
        },
        Role.ADMIN,
      );

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(created.userId).toBe('sup-admin-a');
    });
  });

  describe('StaffService supervisor listing & ADMIN event counts', () => {
    it('returns active SUPER_ADMIN and ADMIN accounts from getSupervisors()', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: 'sa-1', email: 'owner@irvite.id', role: Role.SUPER_ADMIN },
        { id: 'adm-1', email: 'pic1@irvite.id', role: Role.ADMIN },
      ]);

      const res = await staffService.getSupervisors();
      expect(res.data).toHaveLength(2);
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            isActive: true,
            role: { in: [Role.SUPER_ADMIN, Role.ADMIN] },
          },
        }),
      );
    });

    it('reports assignedEventCount from events relation for ADMIN and staffEvents for STAFF', async () => {
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'adm-1',
          email: 'pic@irvite.id',
          role: Role.ADMIN,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          _count: { events: 3, staffEvents: 0 },
        },
        {
          id: 'stf-1',
          email: 'usher@irvite.id',
          role: Role.STAFF,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          _count: { events: 0, staffEvents: 2 },
        },
      ]);
      prisma.user.count.mockResolvedValue(2);

      const list = await staffService.findAll({
        page: 1,
        limit: 20,
        role: 'all',
      });
      expect(list.data[0]?.assignedEventCount).toBe(3);
      expect(list.data[1]?.assignedEventCount).toBe(2);
    });
  });

  describe('InvitationsService cross-supervisor isolation', () => {
    it('blocks ADMIN Supervisor A from reading invitations of Supervisor B event', async () => {
      prisma.event.findFirst.mockResolvedValue(null);

      await expect(
        invitationsService.findAll(
          'evt-owned-by-b',
          'sup-admin-a',
          Role.ADMIN,
          { page: 1, limit: 10 },
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.event.findFirst).toHaveBeenCalledWith({
        where: { id: 'evt-owned-by-b', userId: 'sup-admin-a' },
        select: { id: true, status: true },
      });
    });
  });
});
