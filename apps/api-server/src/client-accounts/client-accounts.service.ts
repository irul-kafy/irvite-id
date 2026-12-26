import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'database';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { recordActivitySafely } from '../common/safe-activity-log';
import { clientEventTitle } from '../client-events/client-event-title';
import { PrismaService } from '../database/prisma.service';
import { CLIENT_NOTE } from '../events/event-access';
import { ClientAccountQueryDto } from './dto/client-accounts.dto';

type Actor = Pick<AuthenticatedUser, 'id' | 'role'>;

const ACCOUNT_FIELDS = {
  id: true,
  name: true,
  phone: true,
  email: true,
  isActive: true,
  passwordHash: true,
  createdAt: true,
  _count: { select: { events: true } },
} satisfies Prisma.ClientAccountSelect;

type AccountRow = Prisma.ClientAccountGetPayload<{
  select: typeof ACCOUNT_FIELDS;
}>;

/** Written out field by field, so the password hash can never slip along. */
const toView = (account: AccountRow) => ({
  id: account.id,
  name: account.name,
  phone: account.phone,
  email: account.email,
  isActive: account.isActive,
  hasPassword: account.passwordHash !== null,
  eventCount: account._count.events,
  createdAt: account.createdAt,
});

function searchFilter(search: string): Prisma.ClientAccountWhereInput[] {
  const filters: Prisma.ClientAccountWhereInput[] = [
    { name: { contains: search } },
    { email: { contains: search.toLowerCase() } },
  ];
  // Phone numbers are stored as 62812…; people type 0812… or +62 812….
  const digits = search.replace(/\D/g, '');
  if (digits.length >= 3) {
    filters.push({ phone: { contains: digits.replace(/^0/, '62') } });
  }
  return filters;
}

const STALE_AFTER_MONTHS = 6;

@Injectable()
export class ClientAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  async findAll(query: ClientAccountQueryDto) {
    const { page = 1, limit = 20, status = 'all' } = query;
    const search = query.search?.trim();
    const where: Prisma.ClientAccountWhereInput = {
      ...(status === 'all' ? {} : { isActive: status === 'active' }),
      ...(search ? { OR: searchFilter(search) } : {}),
    };
    const [accounts, total] = await Promise.all([
      this.prisma.clientAccount.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: ACCOUNT_FIELDS,
      }),
      this.prisma.clientAccount.count({ where }),
    ]);
    return {
      data: accounts.map(toView),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string) {
    const account = await this.prisma.clientAccount.findUnique({
      where: { id },
      select: {
        ...ACCOUNT_FIELDS,
        events: {
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: {
            id: true,
            title: true,
            status: true,
            eventDate: true,
            order: { select: { referenceCode: true } },
          },
        },
      },
    });
    if (!account) throw new NotFoundException('Akun klien tidak ditemukan.');
    return {
      ...toView(account),
      events: account.events.map(({ order, ...event }) => ({
        ...event,
        referenceCode: order?.referenceCode ?? null,
      })),
    };
  }

  /** Invitations clients started and left: nothing changed in them for half a year. */
  async staleDrafts() {
    const since = new Date();
    since.setMonth(since.getMonth() - STALE_AFTER_MONTHS);
    const drafts = await this.prisma.event.findMany({
      where: {
        status: 'DRAFT',
        clientAccountId: { not: null },
        description: { startsWith: CLIENT_NOTE },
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
      },
      orderBy: { updatedAt: 'asc' },
      take: 100,
      select: {
        id: true,
        title: true,
        updatedAt: true,
        clientAccount: { select: { id: true, name: true, phone: true } },
      },
    });
    return drafts.map((draft) => ({
      ...draft,
      title: clientEventTitle(draft.title),
    }));
  }

  async setActive(id: string, isActive: boolean, actor: Actor) {
    const existing = await this.prisma.clientAccount.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Akun klien tidak ditemukan.');

    const account = await this.prisma.clientAccount.update({
      where: { id },
      data: isActive
        ? { isActive }
        : // Devices signed in now must not come back when it is switched on again.
          { isActive, sessionVersion: { increment: 1 } },
      select: ACCOUNT_FIELDS,
    });
    await recordActivitySafely(this.activityLogs, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: isActive
        ? 'CLIENT_ACCOUNT_ACTIVATED'
        : 'CLIENT_ACCOUNT_DEACTIVATED',
      entityType: 'ClientAccount',
      entityId: id,
      metadata: { clientName: account.name },
    });
    return toView(account);
  }

  /** Gives an invitation to an account, or takes the owner away with `null`. */
  async linkEvent(
    eventId: string,
    clientAccountId: string | null,
    actor: Actor,
  ) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, clientAccountId: true },
    });
    if (!event) throw new NotFoundException('Acara tidak ditemukan.');

    const account = clientAccountId
      ? await this.prisma.clientAccount.findUnique({
          where: { id: clientAccountId },
          select: ACCOUNT_FIELDS,
        })
      : null;
    if (clientAccountId && !account) {
      throw new NotFoundException('Akun klien tidak ditemukan.');
    }
    if (account && !account.isActive) {
      throw new BadRequestException(
        'Akun klien ini nonaktif. Aktifkan dulu sebelum menghubungkannya.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.event.update({
        where: { id: eventId },
        data: { clientAccountId },
        select: { id: true },
      });
      await tx.order.updateMany({
        where: { eventId },
        data: { clientAccountId },
      });
    });
    await recordActivitySafely(this.activityLogs, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: account ? 'EVENT_CLIENT_LINKED' : 'EVENT_CLIENT_UNLINKED',
      entityType: 'Event',
      entityId: eventId,
      eventId,
      metadata: {
        eventTitle: event.title,
        from: event.clientAccountId,
        to: clientAccountId,
        ...(account ? { clientName: account.name } : {}),
      },
    });
    return account
      ? {
          id: account.id,
          name: account.name,
          phone: account.phone,
          email: account.email,
        }
      : null;
  }
}
