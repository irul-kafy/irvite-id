/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-member-access */
import { Test, TestingModule } from '@nestjs/testing';
import { InvitationsService } from './invitations.service';
import { PrismaService } from '../database/prisma.service';
import { PublicInvitationAccessService } from './public-invitation-access.service';
import { Role } from 'database';
import {
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { EVENT_STATUS } from '../events/event-status';

describe('InvitationsService - Bulk Generation', () => {
  let service: InvitationsService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationsService,
        {
          provide: PrismaService,
          useValue: {
            event: {
              findFirst: jest.fn(),
            },
            guest: {
              findMany: jest.fn(),
              findFirst: jest.fn(),
            },
            invitation: {
              findMany: jest.fn(),
              create: jest.fn(),
              createMany: jest.fn(),
              count: jest.fn(),
            },
          },
        },
        {
          provide: PublicInvitationAccessService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<InvitationsService>(InvitationsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('0 guests -> returns 0 counts', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);
    expect(result).toEqual({
      totalGuests: 0,
      created: 0,
      alreadyExisting: 0,
      failed: 0,
    });
    expect(prisma.invitation.createMany).not.toHaveBeenCalled();
  });

  it('all guests already have invitations -> 0 created, all alreadyExisting', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue([
      { id: 'g1', invitation: { id: 'i1' } },
      { id: 'g2', invitation: { id: 'i2' } },
    ]);

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);
    expect(result).toEqual({
      totalGuests: 2,
      created: 0,
      alreadyExisting: 2,
      failed: 0,
    });
    expect(prisma.invitation.createMany).not.toHaveBeenCalled();
  });

  it('mixed existing/missing -> creates only for guests without invitation', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue([
      { id: 'g1', invitation: { id: 'i1' } },
      { id: 'g2', invitation: null },
      { id: 'g3', invitation: null },
    ]);
    (prisma.invitation.createMany as jest.Mock).mockImplementation(
      ({ data }) => Promise.resolve({ count: data.length }),
    );

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);
    expect(result).toEqual({
      totalGuests: 3,
      created: 2,
      alreadyExisting: 1,
      failed: 0,
    });
    expect(prisma.invitation.createMany).toHaveBeenCalledTimes(1);
    const arg = (prisma.invitation.createMany as jest.Mock).mock.calls[0][0];
    expect(arg.skipDuplicates).toBe(true);
    expect(arg.data.map((d: any) => d.guestId)).toEqual(['g2', 'g3']);
    expect(arg.data[0]).toMatchObject({ eventId: 'e1', uniqueCode: expect.any(String) });
    expect(arg.data[0].uniqueCode).not.toEqual(arg.data[1].uniqueCode);
    expect(prisma.invitation.create).not.toHaveBeenCalled();
  });

  it('all missing -> creates invitations for all guests', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue([
      { id: 'g1', invitation: null },
      { id: 'g2', invitation: null },
      { id: 'g3', invitation: null },
    ]);
    (prisma.invitation.createMany as jest.Mock).mockImplementation(
      ({ data }) => Promise.resolve({ count: data.length }),
    );

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);
    expect(result).toEqual({
      totalGuests: 3,
      created: 3,
      alreadyExisting: 0,
      failed: 0,
    });
    expect(prisma.invitation.createMany).toHaveBeenCalledTimes(1);
  });

  it('450 guests without invitation -> 3 createMany chunks (200, 200, 50)', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue(
      Array.from({ length: 450 }, (_, i) => ({ id: `g${i}`, invitation: null })),
    );
    (prisma.invitation.createMany as jest.Mock).mockImplementation(
      ({ data }) => Promise.resolve({ count: data.length }),
    );

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);

    const sizes = (prisma.invitation.createMany as jest.Mock).mock.calls.map(
      (c) => c[0].data.length,
    );
    expect(sizes).toEqual([200, 200, 50]);
    expect(result).toEqual({
      totalGuests: 450,
      created: 450,
      alreadyExisting: 0,
      failed: 0,
    });
  });

  it('rows skipped by skipDuplicates (created concurrently) are counted as alreadyExisting, not created', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue([
      { id: 'g1', invitation: null },
      { id: 'g2', invitation: null },
      { id: 'g3', invitation: null },
    ]);
    // another request created one of them between the read and the insert
    (prisma.invitation.createMany as jest.Mock).mockResolvedValue({ count: 2 });

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);
    expect(result).toEqual({
      totalGuests: 3,
      created: 2,
      alreadyExisting: 1,
      failed: 0,
    });
  });

  it('a failing chunk is counted as failed and logged, the remaining chunks still run', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue(
      Array.from({ length: 250 }, (_, i) => ({ id: `g${i}`, invitation: null })),
    );
    (prisma.invitation.createMany as jest.Mock)
      .mockRejectedValueOnce(new Error('connection reset'))
      .mockImplementationOnce(({ data }) =>
        Promise.resolve({ count: data.length }),
      );

    const result = await service.bulkCreate('e1', 'u1', Role.ADMIN);

    expect(result).toEqual({
      totalGuests: 250,
      created: 50,
      alreadyExisting: 0,
      failed: 200,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('connection reset');
    warn.mockRestore();
  });

  it('cross-tenant or wrong event -> 404 NotFoundException', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(
      service.bulkCreate('foreign-event', 'u1', Role.ADMIN),
    ).rejects.toThrow(NotFoundException);
  });

  it('archived event -> 409 ConflictException', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: EVENT_STATUS.ARCHIVED,
    });

    await expect(service.bulkCreate('e1', 'u1', Role.ADMIN)).rejects.toThrow(
      ConflictException,
    );
  });

  it('SUPER_ADMIN access allowed for any event', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({
      id: 'e1',
      status: 'PUBLISHED',
    });
    (prisma.guest.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.bulkCreate('e1', 'admin_id', Role.SUPER_ADMIN);
    expect(result.totalGuests).toBe(0);
    expect(prisma.event.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'e1' } }),
    );
  });
});
