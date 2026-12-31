import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateGuestDto } from './dto/create-guest.dto';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Role, Prisma } from 'database';
import { ReportsService } from '../reports/reports.service';
import { ExportQueryDto } from '../reports/dto/export-query.dto';
import { parseOrThrowGuestCategory } from './utils/guest-category';
import { normalizePhoneNumber } from './utils/phone-normalizer';
import {
  ActorRole,
  eventScope,
  resolveEventGuestLimit,
} from '../events/event-access';
import {
  countQuotaGuestsLocked,
  GUEST_WRITE_TX_OPTIONS,
  lockEventRow,
} from './utils/guest-quota-lock';

@Injectable()
export class GuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: ReportsService,
  ) {}

  private async assertEventAccessible(
    eventId: string,
    currentUserId: string,
    role: Role,
    options?: { writable?: boolean },
  ) {
    const event = await this.prisma.event.findFirst({
      where: eventScope(eventId, currentUserId, role),
      select: {
        id: true,
        status: true,
        description: true,
        clientAccountId: true,
      },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (options?.writable && event.status === 'ARCHIVED') {
      throw new ConflictException(
        'Acara telah diarsipkan dan tidak dapat menerima perubahan data.',
      );
    }
    return event;
  }

  async exportGuests(
    eventId: string,
    currentUserId: string,
    role: ActorRole,
    query: ExportQueryDto,
  ) {
    if (role === Role.STAFF) {
      throw new ForbiddenException(
        'Staff is not authorized to export guest data',
      );
    }

    const whereScope: Prisma.EventWhereInput = eventScope(
      eventId,
      currentUserId,
      role,
    );

    const event = await this.prisma.event.findFirst({
      where: whereScope,
      select: {
        title: true,
        slug: true,
        eventDate: true,
        locationDetails: true,
      },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    return this.reportsService.exportGuestData(eventId, event, query);
  }

  private async resolveAndAssertUniquePhone(
    eventId: string,
    rawPhone: string | null | undefined,
    excludeGuestId?: string,
  ): Promise<string | null> {
    if (rawPhone === null || rawPhone === undefined) {
      return null;
    }
    const trimmed = rawPhone.trim();
    if (!trimmed) {
      return null;
    }
    const normalized = normalizePhoneNumber(trimmed);
    if (!normalized.valid || !normalized.phoneNumber) {
      throw new BadRequestException(
        'Format nomor telepon/WhatsApp tidak valid.',
      );
    }
    const duplicate = await this.prisma.guest.findFirst({
      where: {
        eventId,
        phoneNumber: normalized.phoneNumber,
        ...(excludeGuestId ? { id: { not: excludeGuestId } } : {}),
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        'Nomor telepon/WhatsApp sudah terdaftar untuk tamu lain pada acara ini.',
      );
    }
    return normalized.phoneNumber;
  }

  async create(
    eventId: string,
    currentUserId: string,
    role: Role,
    createGuestDto: CreateGuestDto,
  ) {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
      { writable: true },
    );

    const resolvedCategory =
      createGuestDto.category !== undefined
        ? parseOrThrowGuestCategory(createGuestDto.category)
        : 'REGULAR';

    const eventOrder = await this.prisma.order.findUnique({
      where: { eventId },
      select: { packageCode: true, options: true, status: true },
    });
    const maxGuests = resolveEventGuestLimit(event, eventOrder);
    // The cap is checked and the guest inserted in one transaction holding a
    // row lock on the event's order, so concurrent adds and imports cannot
    // both pass the same count. CREW_VENDOR does not use the quota.
    const quotaLimit =
      maxGuests !== null && resolvedCategory !== 'CREW_VENDOR'
        ? maxGuests
        : null;

    const data: Prisma.GuestUncheckedCreateInput = {
      eventId,
      name: createGuestDto.name,
    };

    if (createGuestDto.customGreeting !== undefined) {
      data.customGreeting = createGuestDto.customGreeting;
    }
    if (createGuestDto.email !== undefined) {
      data.email = createGuestDto.email;
    }
    if (createGuestDto.phoneNumber !== undefined) {
      data.phoneNumber = await this.resolveAndAssertUniquePhone(
        eventId,
        createGuestDto.phoneNumber,
      );
    }
    if (createGuestDto.category !== undefined) {
      data.category = resolvedCategory;
    }
    if (createGuestDto.maxPax !== undefined) {
      data.maxPax = createGuestDto.maxPax;
    }
    if (createGuestDto.tableNumber !== undefined) {
      data.tableNumber = createGuestDto.tableNumber;
    }

    try {
      if (quotaLimit === null) {
        return await this.prisma.guest.create({
          data,
          select: this.safeGuestSelect(),
        });
      }
      return await this.prisma.$transaction(async (tx) => {
        await lockEventRow(tx, eventId);
        const currentGuestCount = await countQuotaGuestsLocked(tx, eventId);
        if (currentGuestCount >= quotaLimit) {
          throw new BadRequestException(this.quotaExceededMessage(quotaLimit));
        }
        return tx.guest.create({
          data,
          select: this.safeGuestSelect(),
        });
      }, GUEST_WRITE_TX_OPTIONS);
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Nomor telepon/WhatsApp sudah terdaftar untuk tamu lain pada acara ini.',
        );
      }
      throw error;
    }
  }

  async findAll(
    eventId: string,
    currentUserId: string,
    role: Role,
    query: PaginationQueryDto,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const [total, data] = await Promise.all([
      this.prisma.guest.count({ where: { eventId } }),
      this.prisma.guest.findMany({
        where: { eventId },
        skip,
        take: limit,
        select: this.safeGuestListSelect(),
      }),
    ]);

    const lastPage = Math.ceil(total / limit);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        lastPage,
      },
    };
  }

  async findOne(
    eventId: string,
    id: string,
    currentUserId: string,
    role: Role,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const guest = await this.prisma.guest.findFirst({
      where: {
        id,
        eventId,
      },
      select: this.safeGuestSelect(),
    });

    if (!guest) {
      throw new NotFoundException('Guest not found');
    }

    return guest;
  }

  async update(
    eventId: string,
    id: string,
    currentUserId: string,
    role: Role,
    updateGuestDto: UpdateGuestDto,
  ) {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
      { writable: true },
    );

    const data: Prisma.GuestUpdateInput = {};

    if (updateGuestDto.name !== undefined) {
      data.name = updateGuestDto.name;
    }
    if (updateGuestDto.customGreeting !== undefined) {
      data.customGreeting = updateGuestDto.customGreeting;
    }
    if (updateGuestDto.email !== undefined) {
      data.email = updateGuestDto.email;
    }
    if (updateGuestDto.phoneNumber !== undefined) {
      data.phoneNumber = await this.resolveAndAssertUniquePhone(
        eventId,
        updateGuestDto.phoneNumber,
        id,
      );
    }
    if (updateGuestDto.category !== undefined) {
      data.category = parseOrThrowGuestCategory(updateGuestDto.category);
    }
    const quotaLimit =
      data.category !== undefined && data.category !== 'CREW_VENDOR'
        ? await this.quotaLimitForLeavingCrew(event, id)
        : null;
    if (updateGuestDto.maxPax !== undefined) {
      data.maxPax = updateGuestDto.maxPax;
    }
    if (updateGuestDto.tableNumber !== undefined) {
      data.tableNumber = updateGuestDto.tableNumber;
    }

    const updateGuest = (db: Pick<Prisma.TransactionClient, 'guest'>) =>
      db.guest.update({
        where: {
          id,
          eventId,
        },
        data,
        select: this.safeGuestSelect(),
      });

    try {
      if (quotaLimit === null) {
        return await updateGuest(this.prisma);
      }
      return await this.prisma.$transaction(async (tx) => {
        await lockEventRow(tx, eventId);
        if ((await countQuotaGuestsLocked(tx, eventId)) >= quotaLimit) {
          throw new BadRequestException(this.quotaExceededMessage(quotaLimit));
        }
        return updateGuest(tx);
      }, GUEST_WRITE_TX_OPTIONS);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Guest not found');
        }
        if (error.code === 'P2002') {
          throw new ConflictException(
            'Nomor telepon/WhatsApp sudah terdaftar untuk tamu lain pada acara ini.',
          );
        }
      }
      throw error;
    }
  }

  /**
   * The package cap to enforce when a guest is moved to a category that uses
   * the quota, or null when the move takes no new slot: the guest already uses
   * the quota, is a walk-in, or the package has no cap. An unknown guest also
   * returns null and is reported by the update itself.
   */
  private async quotaLimitForLeavingCrew(
    event: Parameters<typeof resolveEventGuestLimit>[0] & { id: string },
    guestId: string,
  ): Promise<number | null> {
    const eventId = event.id;
    const current = await this.prisma.guest.findFirst({
      where: { id: guestId, eventId },
      select: { category: true, isWalkIn: true },
    });
    if (current?.category !== 'CREW_VENDOR' || current.isWalkIn) {
      return null;
    }
    const eventOrder = await this.prisma.order.findUnique({
      where: { eventId },
      select: { packageCode: true, options: true, status: true },
    });
    return resolveEventGuestLimit(event, eventOrder);
  }

  private quotaExceededMessage(quotaLimit: number): string {
    return `Batas kapasitas tamu undangan untuk paket acara ini (${quotaLimit} tamu) telah tercapai. Silakan upgrade kapasitas paket terlebih dahulu.`;
  }

  private safeGuestSelect(): Prisma.GuestSelect {
    return {
      id: true,
      eventId: true,
      name: true,
      customGreeting: true,
      email: true,
      phoneNumber: true,
      category: true,
      maxPax: true,
      tableNumber: true,
      createdAt: true,
    };
  }

  private safeGuestListSelect(): Prisma.GuestSelect {
    return {
      ...this.safeGuestSelect(),
      invitation: {
        select: {
          uniqueCode: true,
          status: true,
          rsvpPax: true,
          firstOpenedAt: true,
          lastOpenedAt: true,
          openCount: true,
          attendances: {
            select: {
              scannedAt: true,
              status: true,
              scannedPax: true,
            },
          },
        },
      },
    };
  }

  async delete(
    eventId: string,
    guestId: string,
    currentUserId: string,
    role: Role,
  ): Promise<{ success: boolean; message: string }> {
    await this.assertEventAccessible(eventId, currentUserId, role, {
      writable: true,
    });

    const guest = await this.prisma.guest.findFirst({
      where: { id: guestId, eventId },
      include: {
        invitation: {
          include: {
            attendances: true,
          },
        },
      },
    });

    if (!guest) {
      throw new NotFoundException('Guest not found');
    }

    if (guest.invitation && guest.invitation.attendances.length > 0) {
      throw new ConflictException(
        'Cannot delete guest with completed attendance/check-in history',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (guest.invitation) {
        await tx.invitation.delete({
          where: { id: guest.invitation.id },
        });
      }
      await tx.guest.delete({
        where: { id: guestId },
      });
    });

    return { success: true, message: 'Guest deleted successfully' };
  }
}
