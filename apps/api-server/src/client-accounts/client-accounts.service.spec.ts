import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ClientAccountsService } from './client-accounts.service';

type Data = Record<string, unknown>;
const arg = (mock: jest.Mock) => (mock.mock.calls.at(-1) as [Data])[0];

describe('client accounts for the super admin', () => {
  const clientAccount = {
    findMany: jest.fn(),
    count: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  };
  const event = {
    findUnique: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
  };
  const order = { updateMany: jest.fn() };
  const prisma = {
    clientAccount,
    event,
    order,
    $transaction: jest.fn((run: (tx: unknown) => unknown): unknown =>
      run(prisma),
    ),
  };
  const logs = { record: jest.fn() };
  const service = new ClientAccountsService(prisma as never, logs as never);
  const actor = { id: 'admin-1', role: 'SUPER_ADMIN' } as never;
  const createdAt = new Date('2026-12-01T00:00:00Z');
  const row = (over: Data = {}) => ({
    id: 'client-1',
    name: 'Ratna',
    phone: '6281234567890',
    email: null,
    isActive: true,
    passwordHash: '$argon2id$rahasia',
    createdAt,
    _count: { events: 2 },
    ...over,
  });
  const shown = {
    id: 'client-1',
    name: 'Ratna',
    phone: '6281234567890',
    email: null,
    isActive: true,
    hasPassword: true,
    eventCount: 2,
    createdAt,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    clientAccount.findMany.mockResolvedValue([row()]);
    clientAccount.count.mockResolvedValue(1);
    clientAccount.findUnique.mockResolvedValue(row({ events: [] }));
    clientAccount.update.mockResolvedValue(row({ isActive: false }));
    event.findUnique.mockResolvedValue({
      id: 'ev-1',
      title: 'Dimas & Laras',
      clientAccountId: null,
    });
  });

  it('lists accounts without the password hash', async () => {
    await expect(service.findAll({ page: 1, limit: 20 })).resolves.toEqual({
      data: [shown],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });

  it.each([
    ['081234', '6281234'],
    ['+62 812-34', '6281234'],
    ['567890', '567890'],
  ])('finds the phone number %s', async (search, stored) => {
    await service.findAll({ search });
    expect((arg(clientAccount.findMany).where as Data).OR).toContainEqual({
      phone: { contains: stored },
    });
  });

  it('finds a name or email, without reading it as a phone number', async () => {
    await service.findAll({ search: ' Ratna ', status: 'inactive' });
    expect(arg(clientAccount.findMany).where).toEqual({
      isActive: false,
      OR: [{ name: { contains: 'Ratna' } }, { email: { contains: 'ratna' } }],
    });
  });

  it('shows one account with its invitations', async () => {
    const eventDate = new Date('2027-05-01T00:00:00Z');
    clientAccount.findUnique.mockResolvedValue(
      row({
        events: [
          {
            id: 'ev-1',
            title: 'Dimas & Laras',
            status: 'DRAFT',
            eventDate,
            order: { referenceCode: 'IRV-AAAAAA' },
          },
        ],
      }),
    );
    const detail = await service.findOne('client-1');
    expect(detail).toEqual({
      ...shown,
      events: [
        {
          id: 'ev-1',
          title: 'Dimas & Laras',
          status: 'DRAFT',
          eventDate,
          referenceCode: 'IRV-AAAAAA',
        },
      ],
    });
  });

  it('answers 404 for an unknown account', async () => {
    clientAccount.findUnique.mockResolvedValue(null);
    await expect(service.findOne('nobody')).rejects.toThrow(NotFoundException);
    await expect(service.setActive('nobody', false, actor)).rejects.toThrow(
      NotFoundException,
    );
  });

  // Otherwise switching the account on again would bring back the old devices.
  it('ends every session of an account that is switched off', async () => {
    await service.setActive('client-1', false, actor);
    expect(arg(clientAccount.update).data).toEqual({
      isActive: false,
      sessionVersion: { increment: 1 },
    });
    await service.setActive('client-1', true, actor);
    expect(arg(clientAccount.update).data).toEqual({ isActive: true });
    expect(logs.record).toHaveBeenCalledTimes(2);
  });

  describe('linking an invitation', () => {
    it('changes the invitation and its order together, and records it', async () => {
      await expect(
        service.linkEvent('ev-1', 'client-1', actor),
      ).resolves.toEqual({
        id: 'client-1',
        name: 'Ratna',
        phone: '6281234567890',
        email: null,
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(arg(event.update)).toMatchObject({
        where: { id: 'ev-1' },
        data: { clientAccountId: 'client-1' },
      });
      expect(arg(order.updateMany)).toEqual({
        where: { eventId: 'ev-1' },
        data: { clientAccountId: 'client-1' },
      });
      expect(arg(logs.record)).toMatchObject({
        actorUserId: 'admin-1',
        eventId: 'ev-1',
        metadata: { from: null, to: 'client-1' },
      });
    });

    it('can remove the owner from both', async () => {
      await expect(service.linkEvent('ev-1', null, actor)).resolves.toBeNull();
      expect(arg(event.update).data).toEqual({ clientAccountId: null });
      expect(arg(order.updateMany).data).toEqual({ clientAccountId: null });
    });

    it('needs an invitation and an account that exist', async () => {
      event.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.linkEvent('nothing', 'client-1', actor),
      ).rejects.toThrow(NotFoundException);
      clientAccount.findUnique.mockResolvedValue(null);
      await expect(service.linkEvent('ev-1', 'nobody', actor)).rejects.toThrow(
        NotFoundException,
      );
      expect(event.update).not.toHaveBeenCalled();
    });

    it('does not give it to an account that is switched off', async () => {
      clientAccount.findUnique.mockResolvedValue(row({ isActive: false }));
      await expect(
        service.linkEvent('ev-1', 'client-1', actor),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('lists drafts of clients that nobody touched for half a year', async () => {
    jest.useFakeTimers({ now: new Date('2027-07-15T00:00:00Z') });
    const draft = {
      id: 'ev-1',
      title: 'Pernikahan Rina & Bagas (Draf Klien #IRV-AAAAAA)',
      updatedAt: createdAt,
      clientAccount: { id: 'client-1', name: 'Ratna', phone: '62812' },
    };
    event.findMany.mockResolvedValue([draft]);
    await expect(service.staleDrafts()).resolves.toEqual([
      { ...draft, title: 'Pernikahan Rina & Bagas' },
    ]);
    const { where } = arg(event.findMany) as { where: Data };
    const since = new Date('2027-01-15T00:00:00Z');
    expect(where).toEqual({
      status: 'DRAFT',
      clientAccountId: { not: null },
      description: { startsWith: '[PENGAJUAN KLIEN' },
      updatedAt: { lt: since },
      medias: { none: { createdAt: { gte: since } } },
      guests: { none: { createdAt: { gte: since } } },
      OR: [
        { order: null },
        {
          order: {
            status: { in: ['DRAFT', 'AWAITING_PAYMENT', 'CANCELLED'] },
            updatedAt: { lt: since },
          },
        },
      ],
    });
    jest.useRealTimers();
  });
});
