import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { Prisma, InvitationStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { ShowcaseStoriesService } from '../showcase/showcase-stories.service';
import { isPublicInvitationExpired } from '../invitations/public-invitation-expiry';
import {
  CreatePortalGuestDto,
  UpdatePortalGuestDto,
} from './dto/client-portal.dto';
import { parseOrThrowGuestCategory } from '../guests/utils/guest-category';
import { normalizePhoneNumber } from '../guests/utils/phone-normalizer';
import { isOnTrial, resolveEventGuestLimit } from '../events/event-access';
import {
  countQuotaGuestsLocked,
  GUEST_WRITE_TX_OPTIONS,
  lockEventRow,
} from '../guests/utils/guest-quota-lock';
import {
  normalizeMealOptionsInput,
  parseStoredMealOptions,
  validateMealChoice,
} from './meal-options';
import {
  MAX_GIFT_NOTES_PER_EVENT,
  normalizeGiftNoteCreate,
  normalizeGiftNoteUpdate,
  summarizeGiftNoteRows,
} from './gift-notes';
import { normalizeGuestMessageTemplate } from './message-template';
import {
  normalizeGuestKind,
  summarizeGroupMembers,
} from './group-guests';

export const MAX_PORTAL_GUESTS_PER_EVENT = 2000;
export const MAX_PORTAL_PAX_PER_GUEST = 20;
export const CLIENT_KEY_VERSION = 2;

export type PortalAccess =
  | { kind: 'key'; key: string | undefined }
  | { kind: 'client'; clientId: string };

function normalizePortalAccess(
  access: PortalAccess | string | undefined,
): PortalAccess {
  if (typeof access === 'object' && access !== null && 'kind' in access) {
    return access;
  }
  return { kind: 'key', key: access };
}

function toIsoSafe(val: unknown): string {
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? new Date().toISOString() : val.toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    const d = new Date(val);
    return isNaN(d.getTime()) ? val : d.toISOString();
  }
  return new Date().toISOString();
}

export function generateClientPortalKey(): string {
  return crypto.randomBytes(12).toString('hex');
}

export function isClientKeyValid(
  event: { id?: string; createdAt?: Date | string | null; content?: unknown },
  inputKey: string,
): boolean {
  if (!inputKey || typeof inputKey !== 'string') return false;
  const cleanInput = inputKey.trim();
  if (!cleanInput) return false;

  let storedKey: string | undefined;
  if (
    event.content &&
    typeof event.content === 'object' &&
    !Array.isArray(event.content) &&
    'clientKey' in event.content &&
    typeof (event.content as { clientKey?: unknown }).clientKey === 'string'
  ) {
    storedKey = (event.content as { clientKey: string }).clientKey.trim();
  }

  if (!storedKey) {
    return false;
  }

  const inputBuffer = Buffer.from(cleanInput, 'utf8');
  const storedBuffer = Buffer.from(storedKey, 'utf8');
  if (inputBuffer.length !== storedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(inputBuffer, storedBuffer);
}

@Injectable()
export class ClientPortalService {
  private readonly logger = new Logger(ClientPortalService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly storiesService?: ShowcaseStoriesService,
  ) {}

  private async getEventOrThrow(eventId: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        slug: true,
        eventDate: true,
        activeUntil: true,
        locationDetails: true,
        status: true,
        content: true,
        createdAt: true,
        description: true,
        clientAccountId: true,
        mealOptions: true,
        guestMessageTemplate: true,
      },
    });

    if (!event) {
      throw new NotFoundException('Event tidak ditemukan');
    }

    return event;
  }

  private assertEventWritable(event: {
    status: string;
    eventDate?: Date | string | null;
    activeUntil?: Date | string | null;
  }) {
    if (event.status === 'ARCHIVED') {
      throw new ConflictException(
        'Acara telah diarsipkan dan tidak dapat menerima perubahan data.',
      );
    }
    // A draft has no active period yet: its date may be an old estimate.
    if (event.eventDate && event.status !== 'DRAFT') {
      const eventDateObj =
        event.eventDate instanceof Date
          ? event.eventDate
          : new Date(event.eventDate);
      const activeUntilObj =
        event.activeUntil instanceof Date
          ? event.activeUntil
          : typeof event.activeUntil === 'string'
            ? new Date(event.activeUntil)
            : null;
      if (
        !isNaN(eventDateObj.getTime()) &&
        isPublicInvitationExpired(eventDateObj, new Date(), activeUntilObj)
      ) {
        throw new ConflictException(
          'Masa aktif undangan acara telah berakhir dan tidak dapat diubah.',
        );
      }
    }
  }

  async validateAccess(eventId: string, access?: PortalAccess | string) {
    const event = await this.getEventOrThrow(eventId);
    const resolved = normalizePortalAccess(access);

    if (resolved.kind === 'client') {
      if (!resolved.clientId || event.clientAccountId !== resolved.clientId) {
        throw new NotFoundException('Event tidak ditemukan');
      }
      return { event, validKey: '' };
    }

    const key = resolved.key;
    if (!key || !isClientKeyValid(event, key)) {
      throw new UnauthorizedException(
        'Kunci akses portal klien tidak valid atau telah kedaluwarsa.',
      );
    }

    const content =
      event.content &&
      typeof event.content === 'object' &&
      !Array.isArray(event.content)
        ? (event.content as Record<string, unknown>)
        : {};

    if (content.clientPortalEnabled === false) {
      throw new ForbiddenException(
        'Akses Portal Kelola Tamu telah dinonaktifkan oleh penyelenggara.',
      );
    }

    const validKey =
      typeof content.clientKey === 'string' ? content.clientKey.trim() : '';

    return { event, validKey };
  }

  /**
   * Batch generates missing invitations for guests in a separate write operation
   * rather than mutating DB state inside GET /client-portal/:eventId.
   */
  async syncMissingInvitations(
    eventId: string,
    access?: PortalAccess | string,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const guestsWithoutInvitation = await this.prisma.guest.findMany({
      where: {
        eventId,
        invitation: null,
      },
      select: { id: true },
    });

    if (guestsWithoutInvitation.length === 0) {
      return { createdCount: 0 };
    }

    let createdCount = 0;
    const BATCH_SIZE = 200;
    for (let i = 0; i < guestsWithoutInvitation.length; i += BATCH_SIZE) {
      const batch = guestsWithoutInvitation.slice(i, i + BATCH_SIZE);
      try {
        // guestId is unique: skipDuplicates drops guests that already got an
        // invitation from a concurrent sync, and only real inserts are counted.
        const result = await this.prisma.invitation.createMany({
          data: batch.map((g) => ({
            eventId,
            guestId: g.id,
            uniqueCode: crypto.randomBytes(16).toString('base64url'),
            status: InvitationStatus.PENDING,
          })),
          skipDuplicates: true,
        });
        createdCount += result.count;
      } catch (error: unknown) {
        // Left uncreated on purpose: the next sync picks these guests up again.
        this.logger.warn(
          `syncMissingInvitations failed for ${batch.length} guests of event ${eventId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return { createdCount };
  }

  async getPortalData(eventId: string, access?: PortalAccess | string) {
    const resolved = normalizePortalAccess(access);
    const { event, validKey } = await this.validateAccess(eventId, resolved);

    const [
      rawGuests,
      wishesCount,
      rawWishes,
      giftNotesCount,
      rawGroupMembers,
      reviewState,
    ] = await Promise.all([
      this.prisma.guest.findMany({
        where: { eventId },
        select: {
          id: true,
          name: true,
          kind: true,
          category: true,
          phoneNumber: true,
          email: true,
          tableNumber: true,
          maxPax: true,
          isWalkIn: true,
          customGreeting: true,
          createdAt: true,
          invitation: {
            select: {
              id: true,
              uniqueCode: true,
              status: true,
              rsvpPax: true,
              mealChoice: true,
              updatedAt: true,
              attendances: {
                select: {
                  scannedPax: true,
                  scannedAt: true,
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.wish.count({ where: { eventId } }),
      this.prisma.wish.findMany({
        where: { eventId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          name: true,
          message: true,
          hiddenAt: true,
          createdAt: true,
        },
      }),
      this.prisma.giftNote
        ? this.prisma.giftNote.count({ where: { eventId } }).catch(() => 0)
        : Promise.resolve(0),
      this.prisma.guestGroupMember
        ? this.prisma.guestGroupMember
            .findMany({
              where: { eventId },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.storiesService
        ? this.storiesService.getEventReviewState(event)
        : Promise.resolve(null),
    ]);

    const membersByGuest = new Map<
      string,
      Array<{
        id: string;
        guestId: string;
        memberName: string;
        response: 'YES' | 'NO';
        pax: number | null;
        mealChoice: string | null;
        notes: string | null;
        createdAt: string;
        updatedAt: string;
      }>
    >();
    for (const m of Array.isArray(rawGroupMembers) ? rawGroupMembers : []) {
      const bucket = membersByGuest.get(m.guestId) ?? [];
      bucket.push({
        id: m.id,
        guestId: m.guestId,
        memberName: m.memberName,
        response: m.response === 'YES' ? 'YES' : 'NO',
        pax: m.pax ?? null,
        mealChoice: m.mealChoice ?? null,
        notes: m.notes ?? null,
        createdAt: toIsoSafe(m.createdAt),
        updatedAt: toIsoSafe(m.updatedAt),
      });
      membersByGuest.set(m.guestId, bucket);
    }

    let totalPax = 0;
    let waSentCount = 0;
    let waPendingCount = 0;
    let rsvpYesCount = 0;
    let rsvpYesPax = 0;
    let rsvpNoCount = 0;
    let rsvpPendingCount = 0;
    let attendedCount = 0;

    const guests = rawGuests.map((g) => {
      const inv = g.invitation;
      const isSent = Boolean(
        inv &&
        (inv.status === InvitationStatus.SENT ||
          inv.status === InvitationStatus.OPENED ||
          inv.status === InvitationStatus.RSVP_YES ||
          inv.status === InvitationStatus.RSVP_NO),
      );

      totalPax += g.maxPax;
      if (isSent) {
        waSentCount++;
      } else {
        waPendingCount++;
      }

      const isGroup = g.kind === 'GROUP';
      const groupMembers = membersByGuest.get(g.id) ?? [];
      const isWalkIn = Boolean(g.isWalkIn);
      if (!isWalkIn) {
        if (isGroup) {
          const groupSummary = summarizeGroupMembers(groupMembers);
          rsvpYesCount += groupSummary.yesCount;
          rsvpNoCount += groupSummary.noCount;
          rsvpYesPax += groupSummary.yesPax;
        } else if (inv?.status === InvitationStatus.RSVP_YES) {
          rsvpYesCount++;
          rsvpYesPax += inv.rsvpPax || g.maxPax;
        } else if (inv?.status === InvitationStatus.RSVP_NO) {
          rsvpNoCount++;
        } else {
          rsvpPendingCount++;
        }
      }

      const hasAttended = Boolean(
        inv?.attendances && inv.attendances.length > 0,
      );
      if (hasAttended) attendedCount++;

      return {
        id: g.id,
        name: g.name,
        kind: (isGroup ? 'GROUP' : 'PERSONAL') as 'PERSONAL' | 'GROUP',
        groupMembers,
        category: g.category || 'REGULAR',
        phoneNumber: g.phoneNumber,
        email: g.email,
        tableNumber: g.tableNumber || null,
        maxPax: g.maxPax,
        customGreeting: g.customGreeting,
        createdAt: toIsoSafe(g.createdAt),
        invitation: inv
          ? {
              id: inv.id,
              uniqueCode: inv.uniqueCode,
              status: inv.status,
              rsvpPax: inv.rsvpPax,
              mealChoice: inv.mealChoice ?? null,
              updatedAt: toIsoSafe(inv.updatedAt),
            }
          : null,
        isWaSent: isSent,
        hasAttended,
      };
    });

    const wishes = (Array.isArray(rawWishes) ? rawWishes : []).map((w) => ({
      id: w.id,
      name: w.name,
      message: w.message,
      hiddenAt: w.hiddenAt ? toIsoSafe(w.hiddenAt) : null,
      createdAt: toIsoSafe(w.createdAt),
    }));

    return {
      event: {
        id: event.id,
        title:
          (event.title || '')
            .replace(
              /\s*\((?:Draf Klien|PENGAJUAN KLIEN)\s*#[A-Za-z0-9-]+\)/gi,
              '',
            )
            .trim() ||
          event.title ||
          '',
        slug: event.slug,
        eventDate: toIsoSafe(event.eventDate),
        status: event.status,
        locationDetails: event.locationDetails,
        mealOptions: parseStoredMealOptions(event.mealOptions),
        guestMessageTemplate: event.guestMessageTemplate ?? null,
        ...(resolved.kind === 'key' ? { clientKey: validKey } : {}),
      },
      stats: {
        totalGuests: guests.length,
        totalPax,
        waSentCount,
        waPendingCount,
        rsvpYesCount,
        rsvpYesPax,
        rsvpNoCount,
        rsvpPendingCount,
        attendedCount,
        wishesCount,
        giftNotesCount,
      },
      guests,
      wishes,
      ...(reviewState ? { reviewState } : {}),
    };
  }

  async getPortalReviewState(eventId: string, key?: string) {
    const { event } = await this.validateAccess(eventId, key);
    if (!this.storiesService) {
      throw new BadRequestException('Modul ulasan belum aktif.');
    }
    return this.storiesService.getEventReviewState(event);
  }

  async submitPortalReview(
    eventId: string,
    key: string | undefined,
    dto: { rating: number; comment: string; photoUrl?: string },
  ) {
    const { event } = await this.validateAccess(eventId, key);
    if (event.status === 'ARCHIVED') {
      throw new ConflictException(
        'Acara telah diarsipkan dan tidak dapat menerima ulasan baru.',
      );
    }
    if (!this.storiesService) {
      throw new BadRequestException('Modul ulasan belum aktif.');
    }
    return this.storiesService.submitPortalReview(event, dto);
  }

  async uploadPortalReviewPhoto(
    eventId: string,
    key: string | undefined,
    file: Express.Multer.File | undefined,
  ) {
    const { event } = await this.validateAccess(eventId, key);
    if (event.status === 'ARCHIVED') {
      throw new ConflictException(
        'Acara telah diarsipkan dan tidak dapat menerima unggahan foto.',
      );
    }
    if (!this.storiesService) {
      throw new BadRequestException('Modul ulasan belum aktif.');
    }
    return this.storiesService.uploadPortalReviewPhoto(file, event.id);
  }

  private async resolveAndAssertUniquePortalPhone(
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

  private async resolvePortalQuota(
    eventId: string,
    event: Parameters<typeof resolveEventGuestLimit>[0],
  ) {
    const { order } = event as {
      order?: Parameters<typeof resolveEventGuestLimit>[1];
    };
    const eventOrder =
      order !== undefined
        ? order
        : await this.prisma.order.findUnique({
            where: { eventId },
            select: { packageCode: true, options: true, status: true },
          });
    const limit = resolveEventGuestLimit(event, eventOrder);
    const maxAllowedGuests = limit ?? MAX_PORTAL_GUESTS_PER_EVENT;

    return {
      isCapped: limit !== null,
      maxAllowedGuests,
      quotaExceededMessage: isOnTrial(event, eventOrder)
        ? `Undangan yang belum aktif bisa menampung ${maxAllowedGuests} tamu. Aktifkan undangan untuk menambah tamu.`
        : `Batas maksimum kuota hingga ${maxAllowedGuests} undangan (1 undangan bisa untuk keluarga) telah tercapai.`,
    };
  }

  async addGuest(
    eventId: string,
    access: PortalAccess | string | undefined,
    dto: CreatePortalGuestDto,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const cleanName = dto.name?.trim();
    if (!cleanName) {
      throw new BadRequestException('Nama tamu wajib diisi.');
    }

    if (
      dto.maxPax !== undefined &&
      (dto.maxPax < 1 || dto.maxPax > MAX_PORTAL_PAX_PER_GUEST)
    ) {
      throw new BadRequestException(
        `Jumlah kuota kehadiran (maxPax) harus antara 1 hingga ${MAX_PORTAL_PAX_PER_GUEST}.`,
      );
    }

    const category = parseOrThrowGuestCategory(dto.category);

    const { isCapped, maxAllowedGuests, quotaExceededMessage } =
      await this.resolvePortalQuota(eventId, event);

    // Early rejection keeps the original error precedence (quota before phone checks);
    // for capped events the authoritative recount runs under the event lock below.
    if (
      category !== 'CREW_VENDOR' &&
      (await this.prisma.guest.count({
        where: {
          eventId,
          isWalkIn: false,
          category: { not: 'CREW_VENDOR' },
        },
      })) >= maxAllowedGuests
    ) {
      throw new BadRequestException(quotaExceededMessage);
    }

    const maxPax = dto.maxPax && dto.maxPax > 0 ? dto.maxPax : 1;
    const kind = normalizeGuestKind(dto.kind);
    const phoneNumber = await this.resolveAndAssertUniquePortalPhone(
      eventId,
      dto.phoneNumber,
    );
    const email = dto.email?.trim() || null;
    const tableNumber = dto.tableNumber?.trim() || null;
    const customGreeting = dto.customGreeting?.trim() || null;

    let guest: {
      id: string;
      name: string;
      kind?: string;
      category: string;
      phoneNumber: string | null;
      email: string | null;
      tableNumber: string | null;
      maxPax: number;
      customGreeting: string | null;
      createdAt: Date;
    };
    try {
      const createGuest = (db: Pick<Prisma.TransactionClient, 'guest'>) =>
        db.guest.create({
          data: {
            eventId,
            name: cleanName,
            kind,
            category,
            maxPax,
            phoneNumber,
            email,
            tableNumber,
            customGreeting,
          },
          select: {
            id: true,
            name: true,
            kind: true,
            category: true,
            phoneNumber: true,
            email: true,
            tableNumber: true,
            maxPax: true,
            customGreeting: true,
            createdAt: true,
          },
        });

      if (category === 'CREW_VENDOR') {
        guest = await createGuest(this.prisma);
      } else if (!isCapped) {
        // No package cap to protect; the default portal cap was checked above.
        guest = await createGuest(this.prisma);
      } else {
        // Same lock-and-recount as GuestsService.create: serialise with other writers
        // (admin add, import) so concurrent adds cannot overshoot the quota.
        guest = await this.prisma.$transaction(async (tx) => {
          await lockEventRow(tx, eventId);
          if ((await countQuotaGuestsLocked(tx, eventId)) >= maxAllowedGuests) {
            throw new BadRequestException(quotaExceededMessage);
          }
          return createGuest(tx);
        }, GUEST_WRITE_TX_OPTIONS);
      }
    } catch (err: unknown) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'Nomor telepon/WhatsApp sudah terdaftar untuk tamu lain pada acara ini.',
        );
      }
      throw err;
    }

    // Auto-create invitation
    const uniqueCode = crypto.randomBytes(16).toString('base64url');
    const invitation = await this.prisma.invitation.create({
      data: {
        eventId,
        guestId: guest.id,
        uniqueCode,
        status: InvitationStatus.PENDING,
      },
      select: {
        id: true,
        uniqueCode: true,
        status: true,
        rsvpPax: true,
        updatedAt: true,
      },
    });

    return {
      id: guest.id,
      name: guest.name,
      kind: (guest.kind === 'GROUP' ? 'GROUP' : 'PERSONAL') as
        | 'PERSONAL'
        | 'GROUP',
      groupMembers: [],
      category: guest.category,
      phoneNumber: guest.phoneNumber,
      email: guest.email,
      tableNumber: guest.tableNumber,
      maxPax: guest.maxPax,
      customGreeting: guest.customGreeting,
      createdAt: guest.createdAt.toISOString(),
      invitation: {
        id: invitation.id,
        uniqueCode: invitation.uniqueCode,
        status: invitation.status,
        rsvpPax: invitation.rsvpPax,
        mealChoice: null,
        updatedAt: invitation.updatedAt.toISOString(),
      },
      isWaSent: false,
      hasAttended: false,
    };
  }

  async updateGuest(
    eventId: string,
    guestId: string,
    access: PortalAccess | string | undefined,
    dto: UpdatePortalGuestDto,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    if (
      dto.maxPax !== undefined &&
      (dto.maxPax < 1 || dto.maxPax > MAX_PORTAL_PAX_PER_GUEST)
    ) {
      throw new BadRequestException(
        `Jumlah kuota kehadiran (maxPax) harus antara 1 hingga ${MAX_PORTAL_PAX_PER_GUEST}.`,
      );
    }

    const existing = await this.prisma.guest.findFirst({
      where: { id: guestId, eventId },
      select: {
        id: true,
        kind: true,
        category: true,
        isWalkIn: true,
        invitation: {
          select: { id: true },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Data tamu tidak ditemukan.');
    }

    const data: Prisma.GuestUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.category !== undefined)
      data.category = parseOrThrowGuestCategory(dto.category);
    if (dto.phoneNumber !== undefined)
      data.phoneNumber = await this.resolveAndAssertUniquePortalPhone(
        eventId,
        dto.phoneNumber,
        guestId,
      );
    if (dto.email !== undefined) data.email = dto.email?.trim() || null;
    if (dto.maxPax !== undefined) data.maxPax = dto.maxPax;
    if (dto.customGreeting !== undefined)
      data.customGreeting = dto.customGreeting?.trim() || null;
    if (dto.tableNumber !== undefined)
      data.tableNumber = dto.tableNumber?.trim() || null;
    if (dto.mealChoice !== undefined && existing.kind !== 'GROUP') {
      const mealOptions = parseStoredMealOptions(event.mealOptions);
      const validatedMealChoice = validateMealChoice(
        dto.mealChoice,
        mealOptions,
      );
      if (existing.invitation) {
        data.invitation = {
          update: { mealChoice: validatedMealChoice },
        };
      } else if (validatedMealChoice !== null) {
        data.invitation = {
          create: {
            eventId,
            uniqueCode: crypto.randomBytes(16).toString('base64url'),
            status: InvitationStatus.PENDING,
            mealChoice: validatedMealChoice,
          },
        };
      }
    }

    let updated: {
      id: string;
      name: string;
      category: string;
      phoneNumber: string | null;
      email: string | null;
      tableNumber: string | null;
      maxPax: number;
      customGreeting: string | null;
      createdAt: Date;
      invitation: {
        id: string;
        uniqueCode: string;
        status: InvitationStatus;
        rsvpPax: number | null;
        mealChoice?: string | null;
        updatedAt: Date;
      } | null;
    };
    try {
      const updateGuest = (db: Pick<Prisma.TransactionClient, 'guest'>) =>
        db.guest.update({
          where: { id: guestId },
          data,
          select: {
            id: true,
            name: true,
            category: true,
            phoneNumber: true,
            email: true,
            tableNumber: true,
            maxPax: true,
            customGreeting: true,
            createdAt: true,
            invitation: {
              select: {
                id: true,
                uniqueCode: true,
                status: true,
                rsvpPax: true,
                mealChoice: true,
                updatedAt: true,
              },
            },
          },
        });

      // A crew guest does not use the quota, so moving one to another category
      // takes a new slot. Walk-ins are never counted.
      const takesQuotaSlot =
        existing.category === 'CREW_VENDOR' &&
        !existing.isWalkIn &&
        data.category !== undefined &&
        data.category !== 'CREW_VENDOR';

      if (!takesQuotaSlot) {
        updated = await updateGuest(this.prisma);
      } else {
        const { maxAllowedGuests, quotaExceededMessage } =
          await this.resolvePortalQuota(eventId, event);
        updated = await this.prisma.$transaction(async (tx) => {
          await lockEventRow(tx, eventId);
          if ((await countQuotaGuestsLocked(tx, eventId)) >= maxAllowedGuests) {
            throw new BadRequestException(quotaExceededMessage);
          }
          return updateGuest(tx);
        }, GUEST_WRITE_TX_OPTIONS);
      }
    } catch (err: unknown) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'Nomor telepon/WhatsApp sudah terdaftar untuk tamu lain pada acara ini.',
        );
      }
      throw err;
    }

    return {
      id: updated.id,
      name: updated.name,
      kind: (existing.kind === 'GROUP' ? 'GROUP' : 'PERSONAL') as
        | 'PERSONAL'
        | 'GROUP',
      category: updated.category,
      phoneNumber: updated.phoneNumber,
      email: updated.email,
      tableNumber: updated.tableNumber,
      maxPax: updated.maxPax,
      customGreeting: updated.customGreeting,
      createdAt: updated.createdAt.toISOString(),
      invitation: updated.invitation
        ? {
            id: updated.invitation.id,
            uniqueCode: updated.invitation.uniqueCode,
            status: updated.invitation.status,
            rsvpPax: updated.invitation.rsvpPax,
            mealChoice: updated.invitation.mealChoice ?? null,
            updatedAt: updated.invitation.updatedAt.toISOString(),
          }
        : null,
      isWaSent: Boolean(
        updated.invitation &&
        (updated.invitation.status === InvitationStatus.SENT ||
          updated.invitation.status === InvitationStatus.OPENED ||
          updated.invitation.status === InvitationStatus.RSVP_YES ||
          updated.invitation.status === InvitationStatus.RSVP_NO),
      ),
    };
  }

  async deleteGuest(
    eventId: string,
    guestId: string,
    access: PortalAccess | string | undefined,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const existing = (await this.prisma.guest.findFirst({
      where: { id: guestId, eventId },
      include: {
        invitation: {
          include: {
            attendances: true,
          },
        },
      },
    })) as {
      id: string;
      invitation?: {
        id: string;
        attendances?: Array<{ id: string }>;
      } | null;
    } | null;
    if (!existing) {
      throw new NotFoundException('Data tamu tidak ditemukan.');
    }

    if (
      existing.invitation?.attendances &&
      existing.invitation.attendances.length > 0
    ) {
      throw new ConflictException(
        'Tidak dapat menghapus tamu yang sudah memiliki riwayat kehadiran (check-in).',
      );
    }

    await this.prisma.guest.delete({
      where: { id: guestId },
    });

    return { success: true, id: guestId };
  }

  async setGuestWaStatus(
    eventId: string,
    guestId: string,
    access: PortalAccess | string | undefined,
    isSent: boolean,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const guest = await this.prisma.guest.findFirst({
      where: { id: guestId, eventId },
      select: { id: true },
    });
    if (!guest) {
      throw new NotFoundException('Tamu tidak ditemukan.');
    }

    let invitation = await this.prisma.invitation.findFirst({
      where: { guestId, eventId },
    });

    if (!invitation) {
      const uniqueCode = crypto.randomBytes(16).toString('base64url');
      invitation = await this.prisma.invitation.create({
        data: {
          eventId,
          guestId,
          uniqueCode,
          status: isSent ? InvitationStatus.SENT : InvitationStatus.PENDING,
        },
      });
    } else {
      if (isSent) {
        if (invitation.status === InvitationStatus.PENDING) {
          invitation = await this.prisma.invitation.update({
            where: { id: invitation.id },
            data: { status: InvitationStatus.SENT },
          });
        }
      } else {
        if (invitation.status === InvitationStatus.SENT) {
          invitation = await this.prisma.invitation.update({
            where: { id: invitation.id },
            data: { status: InvitationStatus.PENDING },
          });
        }
      }
    }

    return {
      success: true,
      guestId,
      status: invitation.status,
      isWaSent:
        invitation.status === InvitationStatus.SENT ||
        invitation.status === InvitationStatus.OPENED ||
        invitation.status === InvitationStatus.RSVP_YES ||
        invitation.status === InvitationStatus.RSVP_NO,
    };
  }

  async deleteWish(
    eventId: string,
    wishId: string,
    access?: PortalAccess | string,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    if (!wishId || typeof wishId !== 'string') {
      throw new BadRequestException('ID ucapan tidak valid');
    }

    const wish = await this.prisma.wish.findFirst({
      where: {
        id: wishId,
        eventId,
      },
      select: { id: true },
    });

    if (!wish) {
      throw new NotFoundException('Ucapan tidak ditemukan');
    }

    await this.prisma.wish.delete({
      where: { id: wishId },
    });

    return {
      success: true,
      message: 'Ucapan berhasil dihapus',
    };
  }

  async updateMealOptions(
    eventId: string,
    access: PortalAccess | string | undefined,
    rawOptions: unknown,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const mealOptions = normalizeMealOptionsInput(rawOptions);

    await this.prisma.event.update({
      where: { id: eventId },
      data: {
        mealOptions: mealOptions.length > 0 ? mealOptions : Prisma.JsonNull,
      },
    });

    return { mealOptions };
  }

  private serializeGiftNote(row: {
    id: string;
    senderName: string;
    kind: string;
    amount: number | null;
    itemName: string | null;
    notes: string | null;
    thankedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: row.id,
      senderName: row.senderName,
      kind: row.kind as 'TRANSFER' | 'CASH' | 'ITEM',
      amount: row.amount,
      itemName: row.itemName,
      notes: row.notes,
      thankedAt: row.thankedAt ? toIsoSafe(row.thankedAt) : null,
      createdAt: toIsoSafe(row.createdAt),
      updatedAt: toIsoSafe(row.updatedAt),
    };
  }

  async listGiftNotes(
    eventId: string,
    access: PortalAccess | string | undefined,
  ) {
    await this.validateAccess(eventId, access);
    const rows = await this.prisma.giftNote.findMany({
      where: { eventId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const items = rows.map((row) => this.serializeGiftNote(row));
    return {
      items,
      summary: summarizeGiftNoteRows(items),
    };
  }

  async createGiftNote(
    eventId: string,
    access: PortalAccess | string | undefined,
    dto: {
      senderName?: unknown;
      kind?: unknown;
      amount?: unknown;
      itemName?: unknown;
      notes?: unknown;
      thanked?: boolean;
    },
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const existingCount = await this.prisma.giftNote.count({
      where: { eventId },
    });
    if (existingCount >= MAX_GIFT_NOTES_PER_EVENT) {
      throw new BadRequestException(
        `Maksimal ${MAX_GIFT_NOTES_PER_EVENT} catatan hadiah per acara.`,
      );
    }

    const data = normalizeGiftNoteCreate(dto);
    const created = await this.prisma.giftNote.create({
      data: {
        eventId,
        ...data,
      },
    });
    return this.serializeGiftNote(created);
  }

  async updateGiftNote(
    eventId: string,
    giftNoteId: string,
    access: PortalAccess | string | undefined,
    dto: {
      senderName?: unknown;
      kind?: unknown;
      amount?: unknown;
      itemName?: unknown;
      notes?: unknown;
      thanked?: boolean;
    },
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const existing = await this.prisma.giftNote.findFirst({
      where: { id: giftNoteId, eventId },
    });
    if (!existing) {
      throw new NotFoundException('Catatan hadiah tidak ditemukan.');
    }

    const data = normalizeGiftNoteUpdate(dto, existing);
    const updated = await this.prisma.giftNote.update({
      where: { id: giftNoteId },
      data,
    });
    return this.serializeGiftNote(updated);
  }

  async deleteGiftNote(
    eventId: string,
    giftNoteId: string,
    access: PortalAccess | string | undefined,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const existing = await this.prisma.giftNote.findFirst({
      where: { id: giftNoteId, eventId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Catatan hadiah tidak ditemukan.');
    }

    await this.prisma.giftNote.delete({
      where: { id: giftNoteId },
    });

    return { success: true, id: giftNoteId };
  }

  async setWishVisibility(
    eventId: string,
    wishId: string,
    access: PortalAccess | string | undefined,
    hidden: boolean,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const existing = await this.prisma.wish.findFirst({
      where: { id: wishId, eventId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Ucapan tidak ditemukan');
    }

    const updated = await this.prisma.wish.update({
      where: { id: wishId },
      data: { hiddenAt: hidden ? new Date() : null },
      select: { id: true, hiddenAt: true },
    });

    return {
      id: updated.id,
      hidden: Boolean(updated.hiddenAt),
      hiddenAt: updated.hiddenAt ? toIsoSafe(updated.hiddenAt) : null,
    };
  }

  async updateGuestMessageTemplate(
    eventId: string,
    access: PortalAccess | string | undefined,
    rawTemplate: unknown,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const guestMessageTemplate = normalizeGuestMessageTemplate(rawTemplate);

    await this.prisma.event.update({
      where: { id: eventId },
      data: { guestMessageTemplate },
    });

    return { guestMessageTemplate };
  }

  async deleteGroupMember(
    eventId: string,
    guestId: string,
    memberId: string,
    access: PortalAccess | string | undefined,
  ) {
    const { event } = await this.validateAccess(eventId, access);
    this.assertEventWritable(event);

    const existing = await this.prisma.guestGroupMember.findFirst({
      where: { id: memberId, guestId, eventId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Jawaban anggota grup tidak ditemukan.');
    }

    await this.prisma.guestGroupMember.delete({
      where: { id: memberId },
    });

    return { success: true, id: memberId };
  }
}
