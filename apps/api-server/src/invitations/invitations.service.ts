import { EVENT_STATUS } from '../events/event-status';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { UpdateInvitationDto } from './dto/update-invitation.dto';
import { PublicRsvpDto } from './dto/public-rsvp.dto';
import { CreateWishDto } from '../events/dto/create-wish.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Role, Prisma, InvitationStatus } from 'database';
import * as crypto from 'crypto';

import { PublicInvitationAccessService } from './public-invitation-access.service';
import { resolvePublicTemplate } from '../event-designs/active-design';
import { OWN_DESIGN_TEMPLATE } from '../event-designs/own-design';
import { validateEventContent } from '../templates/definitions';
import { mapRsvpStatus } from './public-invitation-rsvp';
import {
  publicEventDescription,
  stripPublicDraftTag,
} from '../events/events.service';
import { isBotUserAgent } from './crawler-detector';
import { isOrderQrCheckInEnabled } from '../orders/packages';
import {
  parseStoredMealOptions,
  validateMealChoice,
} from '../client-portal/meal-options';
import {
  MAX_GROUP_MEMBERS_PER_GROUP,
  sanitizeGroupMemberName,
  sanitizeGroupMemberNotes,
} from '../client-portal/group-guests';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly publicAccessService: PublicInvitationAccessService,
  ) {}

  private async assertEventAccessible(
    eventId: string,
    currentUserId: string,
    role: Role,
  ): Promise<void> {
    const where: Prisma.EventWhereInput =
      role === Role.SUPER_ADMIN
        ? { id: eventId }
        : { id: eventId, userId: currentUserId };

    const event = await this.prisma.event.findFirst({
      where,
      select: { id: true, status: true },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (event.status === EVENT_STATUS.ARCHIVED) {
      throw new ConflictException(
        'Cannot perform operations on an archived event',
      );
    }
  }

  generateSecureCode(): string {
    return crypto.randomBytes(16).toString('base64url');
  }

  async createInvitationWithRetry(
    prismaClient: Prisma.TransactionClient | PrismaService,
    data: {
      eventId: string;
      guestId: string;
      customMessage?: string | null;
      status?: InvitationStatus;
    },
  ) {
    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const uniqueCode = this.generateSecureCode();

      const createData: Prisma.InvitationUncheckedCreateInput = {
        eventId: data.eventId,
        guestId: data.guestId,
        uniqueCode,
      };

      if (data.customMessage !== undefined) {
        createData.customMessage = data.customMessage;
      }
      if (data.status !== undefined) {
        createData.status = data.status;
      }

      try {
        const invitation = await prismaClient.invitation.create({
          data: createData,
          select: this.safeSelect(),
        });
        return invitation;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          const target = error.meta?.target;

          let isGuestConflict = false;
          let isCodeConflict = false;

          if (Array.isArray(target)) {
            if (target.includes('guest_id') || target.includes('guestId')) {
              isGuestConflict = true;
            } else if (
              target.includes('unique_code') ||
              target.includes('uniqueCode')
            ) {
              isCodeConflict = true;
            }
          } else if (typeof target === 'string') {
            if (target.includes('guest_id') || target.includes('guestId')) {
              isGuestConflict = true;
            } else if (
              target.includes('unique_code') ||
              target.includes('uniqueCode')
            ) {
              isCodeConflict = true;
            }
          }

          if (isGuestConflict) {
            throw new ConflictException('Guest already has an invitation');
          }

          if (isCodeConflict) {
            if (attempt === maxRetries) {
              throw new InternalServerErrorException(
                'Failed to generate unique code after maximum retries',
              );
            }
            continue; // Retry
          }

          throw new InternalServerErrorException(
            'Database constraint violation',
          );
        }
        throw error;
      }
    }
    throw new InternalServerErrorException(
      'Failed to generate unique code after maximum retries',
    );
  }

  async create(
    eventId: string,
    guestId: string,
    currentUserId: string,
    role: Role,
    createInvitationDto: CreateInvitationDto,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    // Verify Guest belongs to this Event
    const guest = await this.prisma.guest.findFirst({
      where: { id: guestId, eventId },
      select: { id: true },
    });

    if (!guest) {
      throw new NotFoundException(
        'Guest not found or does not belong to this Event',
      );
    }

    return this.createInvitationWithRetry(this.prisma, {
      eventId,
      guestId,
      customMessage: createInvitationDto.customMessage,
    });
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
      this.prisma.invitation.count({ where: { eventId } }),
      this.prisma.invitation.findMany({
        where: { eventId },
        skip,
        take: limit,
        select: this.safeSelect(),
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

    const invitation = await this.prisma.invitation.findFirst({
      where: {
        id,
        eventId,
      },
      select: this.safeSelect(),
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    return invitation;
  }

  async update(
    eventId: string,
    id: string,
    currentUserId: string,
    role: Role,
    updateInvitationDto: UpdateInvitationDto,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const data: Prisma.InvitationUpdateInput = {};

    if (updateInvitationDto.customMessage !== undefined) {
      data.customMessage = updateInvitationDto.customMessage;
    }

    try {
      const invitation = await this.prisma.invitation.update({
        where: {
          id,
          eventId,
        },
        data,
        select: this.safeSelect(),
      });
      return invitation;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Invitation not found');
      }
      throw error;
    }
  }

  private safeSelect(): Prisma.InvitationSelect {
    return {
      id: true,
      guestId: true,
      eventId: true,
      uniqueCode: true,
      status: true,
      rsvpPax: true,
      customMessage: true,
      firstOpenedAt: true,
      lastOpenedAt: true,
      openCount: true,
      createdAt: true,
      updatedAt: true,
    };
  }

  async resolvePublic(uniqueCode: string, userAgent?: string) {
    const context =
      await this.publicAccessService.getEligibleContext(uniqueCode);

    let invitation: {
      customMessage: string | null;
      status: InvitationStatus;
      rsvpPax: number | null;
      mealChoice?: string | null;
      firstOpenedAt?: Date | null;
      openCount?: number;
      guest: {
        name: string;
        kind?: string;
        customGreeting: string | null;
        maxPax: number;
        tableNumber?: string | null;
      };
      event: {
        title: string;
        description: string | null;
        eventDate: Date;
        locationDetails: string | null;
        content: unknown;
        mealOptions?: unknown;
        templateVersionId?: string | null;
        templateVersion?: {
          id: string;
          versionNo: number;
          config: unknown;
        } | null;
        order?: {
          packageCode: string;
          options: unknown;
        } | null;
        template: {
          themeCode: string;
          renderer?: string;
          config: unknown;
          assets?: Array<{
            id: string;
            slot: string;
            mimeType: string;
            order: number;
          }>;
        } | null;
      };
    } | null = null;
    try {
      invitation = await this.prisma.invitation.findUnique({
        where: { id: context.invitationId },
        select: {
          customMessage: true,
          status: true,
          rsvpPax: true,
          mealChoice: true,
          firstOpenedAt: true,
          openCount: true,
          guest: {
            select: {
              name: true,
              kind: true,
              customGreeting: true,
              maxPax: true,
              tableNumber: true,
            },
          },
          event: {
            select: {
              title: true,
              description: true,
              eventDate: true,
              locationDetails: true,
              content: true,
              mealOptions: true,
              templateVersionId: true,
              templateVersion: {
                select: {
                  id: true,
                  versionNo: true,
                  config: true,
                },
              },
              order: {
                select: {
                  packageCode: true,
                  options: true,
                },
              },
              template: {
                select: {
                  themeCode: true,
                  renderer: true,
                  config: true,
                  assets: {
                    select: {
                      id: true,
                      slot: true,
                      mimeType: true,
                      order: true,
                    },
                    orderBy: [{ slot: 'asc' }, { order: 'asc' }],
                  },
                },
              },
            },
          },
        },
      });
    } catch (err: unknown) {
      const isMissingCol =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        (err.code === 'P2022' ||
          String(err.message).includes('table_number') ||
          String(err.message).includes('meal_choice') ||
          String(err.message).includes('meal_options') ||
          String(err.message).includes('kind'));

      if (isMissingCol) {
        invitation = await this.prisma.invitation.findUnique({
          where: { id: context.invitationId },
          select: {
            customMessage: true,
            status: true,
            rsvpPax: true,
            guest: {
              select: {
                name: true,
                customGreeting: true,
                maxPax: true,
              },
            },
            event: {
              select: {
                title: true,
                description: true,
                eventDate: true,
                locationDetails: true,
                content: true,
                templateVersionId: true,
                templateVersion: {
                  select: {
                    id: true,
                    versionNo: true,
                    config: true,
                  },
                },
                template: {
                  select: {
                    themeCode: true,
                    renderer: true,
                    config: true,
                    assets: {
                      select: {
                        id: true,
                        slot: true,
                        mimeType: true,
                        order: true,
                      },
                      orderBy: [{ slot: 'asc' }, { order: 'asc' }],
                    },
                  },
                },
              },
            },
          },
        });
      } else {
        throw err;
      }
    }

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    // Track invitation open (ignoring crawler/social preview bots)
    if (!isBotUserAgent(userAgent)) {
      try {
        const updateData: Prisma.InvitationUpdateInput = {
          openCount: { increment: 1 },
          lastOpenedAt: new Date(),
        };
        if (!invitation.firstOpenedAt) {
          updateData.firstOpenedAt = new Date();
        }
        if (
          invitation.status === InvitationStatus.PENDING ||
          invitation.status === InvitationStatus.SENT
        ) {
          updateData.status = InvitationStatus.OPENED;
        }
        await this.prisma.invitation.update({
          where: { id: context.invitationId },
          data: updateData,
        });
      } catch (trackErr) {
        this.logger.warn(
          `Failed to record open stats for invitation ${uniqueCode}: ${trackErr instanceof Error ? trackErr.message : String(trackErr)}`,
        );
      }
    }

    const medias = await this.prisma.media.findMany({
      where: { eventId: context.eventId },
      select: { id: true, type: true, slot: true, order: true },
      orderBy: [
        { slot: 'asc' },
        { order: 'asc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });

    const mediaDescriptors = medias.map((m) => ({
      id: m.id,
      type: m.type,
      slot: m.slot,
      order: m.order,
      src: `/invitations/public/${uniqueCode}/media/${m.id}`,
    }));

    const mediaBySlot: Record<string, typeof mediaDescriptors> = {};
    for (const m of mediaDescriptors) {
      if (!mediaBySlot[m.slot]) {
        mediaBySlot[m.slot] = [];
      }
      mediaBySlot[m.slot].push(m);
    }

    const canRespond = new Date() < context.eventDate;

    const [template, wishesCount, wishesList] = await Promise.all([
      resolvePublicTemplate(this.prisma, this.logger, {
        ...invitation.event,
        id: context.eventId,
      }),
      this.prisma.wish
        ? this.prisma.wish.count({
            where: { eventId: context.eventId, hiddenAt: null },
          })
        : Promise.resolve(0),
      this.prisma.wish
        ? this.prisma.wish.findMany({
            where: { eventId: context.eventId, hiddenAt: null },
            orderBy: { createdAt: 'desc' },
            take: 30,
            select: { id: true, name: true, message: true, createdAt: true },
          })
        : Promise.resolve([]),
    ]);

    let publicContent: Record<string, unknown> | null = null;
    if (invitation.event.content) {
      try {
        publicContent = validateEventContent(
          invitation.event.content,
          invitation.event.template ?? (template && OWN_DESIGN_TEMPLATE),
        );
      } catch {
        // Fail closed: do not expose malformed or unvalidated content publicly
        publicContent = null;
      }
    }

    const safeWishesList = Array.isArray(wishesList) ? wishesList : [];
    const safeWishesCount =
      typeof wishesCount === 'number' ? wishesCount : safeWishesList.length;

    return {
      invitation: {
        customMessage: invitation.customMessage,
      },
      guest: {
        name: invitation.guest.name,
        customGreeting: invitation.guest.customGreeting,
        maxPax: invitation.guest.maxPax,
        tableNumber: invitation.guest.tableNumber ?? null,
      },
      event: {
        title:
          stripPublicDraftTag(invitation.event.title) || invitation.event.title,
        description: publicEventDescription(invitation.event.description),
        eventDate: invitation.event.eventDate,
        locationDetails: invitation.event.locationDetails,
        content: publicContent,
        qrCheckInEnabled: isOrderQrCheckInEnabled(invitation.event.order),
      },
      template,
      media: mediaDescriptors,
      mediaBySlot,
      rsvp:
        invitation.guest.kind === 'GROUP'
          ? {
              response: 'PENDING' as const,
              pax: null,
              mealChoice: null,
              mealOptions: parseStoredMealOptions(invitation.event.mealOptions),
              canRespond,
              isGroup: true,
            }
          : {
              response: mapRsvpStatus(invitation.status),
              pax:
                invitation.status === InvitationStatus.RSVP_YES
                  ? invitation.rsvpPax
                  : null,
              mealChoice:
                invitation.status === InvitationStatus.RSVP_YES
                  ? (invitation.mealChoice ?? null)
                  : null,
              mealOptions: parseStoredMealOptions(invitation.event.mealOptions),
              canRespond,
            },
      wishes: {
        title: 'Untaian Doa & Ucapan',
        description:
          'Doa restu dan ucapan hangat dari keluarga, sahabat, dan kerabat terkasih.',
        total: safeWishesCount,
        items: safeWishesList.map((w) => ({
          id: w.id,
          name: w.name,
          message: w.message,
          createdAt:
            w.createdAt instanceof Date
              ? w.createdAt.toISOString()
              : String(w.createdAt),
        })),
      },
    };
  }

  async getPublicWishes(uniqueCode: string, limit = 50) {
    const context =
      await this.publicAccessService.getEligibleContext(uniqueCode);
    const safeLimit = Math.min(Math.max(1, limit), 100);

    const [total, items] = await Promise.all([
      this.prisma.wish
        ? this.prisma.wish.count({
            where: { eventId: context.eventId, hiddenAt: null },
          })
        : Promise.resolve(0),
      this.prisma.wish
        ? this.prisma.wish.findMany({
            where: { eventId: context.eventId, hiddenAt: null },
            orderBy: { createdAt: 'desc' },
            take: safeLimit,
            select: { id: true, name: true, message: true, createdAt: true },
          })
        : Promise.resolve([]),
    ]);

    const safeItems = Array.isArray(items) ? items : [];
    const safeTotal = typeof total === 'number' ? total : safeItems.length;

    return {
      total: safeTotal,
      items: safeItems.map((w) => ({
        id: w.id,
        name: w.name,
        message: w.message,
        createdAt:
          w.createdAt instanceof Date
            ? w.createdAt.toISOString()
            : String(w.createdAt),
      })),
    };
  }

  async createPublicWish(uniqueCode: string, dto: CreateWishDto) {
    const context =
      await this.publicAccessService.getEligibleContext(uniqueCode);

    const cleanName = (dto.name || '')
      .replace(/<[^>]*>?/gm, '')
      .trim()
      .slice(0, 120);

    const cleanMessage = (dto.message || '')
      .replace(/<[^>]*>?/gm, '')
      .trim()
      .slice(0, 500);

    if (!cleanName || !cleanMessage) {
      throw new BadRequestException('Nama dan pesan ucapan wajib diisi');
    }

    const wish = await this.prisma.wish.create({
      data: {
        eventId: context.eventId,
        name: cleanName,
        message: cleanMessage,
      },
      select: {
        id: true,
        name: true,
        message: true,
        createdAt: true,
      },
    });

    return {
      id: wish.id,
      name: wish.name,
      message: wish.message,
      createdAt: wish.createdAt.toISOString(),
    };
  }

  async updatePublicRsvp(uniqueCode: string, dto: PublicRsvpDto) {
    const context =
      await this.publicAccessService.getEligibleContext(uniqueCode);

    // 1. Check cutoff
    if (new Date() >= context.eventDate) {
      // Per instructions, 409 Conflict represents resource state conflict
      throw new ConflictException(
        'RSVP is closed because the event has already started',
      );
    }

    // 2. Cross-field Validation
    const mealOptions = Array.isArray(context.mealOptions)
      ? context.mealOptions
      : [];
    const isGroup = context.guestKind === 'GROUP';
    let mealChoiceUpdate: { mealChoice?: string | null } = {};

    if (dto.response === 'YES') {
      if (dto.pax === undefined || dto.pax === null) {
        throw new BadRequestException('Pax is required for YES response');
      }
      if (dto.pax > context.maxPax) {
        throw new BadRequestException(
          `Pax cannot exceed maximum allowed (${context.maxPax})`,
        );
      }
      if (dto.mealChoice !== undefined) {
        mealChoiceUpdate = {
          mealChoice: validateMealChoice(dto.mealChoice, mealOptions),
        };
      }
    } else if (dto.response === 'NO') {
      if (dto.pax !== undefined) {
        throw new BadRequestException(
          'Pax must not be provided for NO response',
        );
      }
      if (
        dto.mealChoice !== undefined &&
        dto.mealChoice !== null &&
        dto.mealChoice.trim() !== ''
      ) {
        throw new BadRequestException(
          'Pilihan menu hanya untuk tamu yang hadir.',
        );
      }
      mealChoiceUpdate = { mealChoice: null };
    }

    if (isGroup) {
      const memberName = sanitizeGroupMemberName(dto.memberName);
      const notes = sanitizeGroupMemberNotes(dto.notes);
      const newPax = dto.response === 'YES' ? (dto.pax ?? 1) : null;
      const newMealChoice =
        dto.response === 'YES' ? (mealChoiceUpdate.mealChoice ?? null) : null;

      const existingMember = await this.prisma.guestGroupMember.findFirst({
        where: { guestId: context.guestId, memberName },
        select: { id: true },
      });

      const saved = existingMember
        ? await this.prisma.guestGroupMember.update({
            where: { id: existingMember.id },
            data: {
              response: dto.response,
              pax: newPax,
              mealChoice: newMealChoice,
              notes,
            },
            select: {
              memberName: true,
              response: true,
              pax: true,
              mealChoice: true,
            },
          })
        : await (async () => {
            const count = await this.prisma.guestGroupMember.count({
              where: { guestId: context.guestId },
            });
            if (count >= MAX_GROUP_MEMBERS_PER_GROUP) {
              throw new BadRequestException(
                'Batas jawaban untuk link grup ini sudah tercapai.',
              );
            }
            return this.prisma.guestGroupMember.create({
              data: {
                guestId: context.guestId,
                eventId: context.eventId,
                memberName,
                response: dto.response,
                pax: newPax,
                mealChoice: newMealChoice,
                notes,
              },
              select: {
                memberName: true,
                response: true,
                pax: true,
                mealChoice: true,
              },
            });
          })();

      return {
        rsvp: {
          response: (saved.response === 'YES' ? 'YES' : 'NO') as 'YES' | 'NO',
          pax: saved.response === 'YES' ? saved.pax : null,
          mealChoice: saved.response === 'YES' ? saved.mealChoice : null,
          mealOptions,
          canRespond: true,
          isGroup: true,
          memberName: saved.memberName,
        },
      };
    }

    // 3. Status mapping
    const newStatus =
      dto.response === 'YES'
        ? InvitationStatus.RSVP_YES
        : InvitationStatus.RSVP_NO;
    const newPax = dto.response === 'YES' ? dto.pax : null;

    // 4. Atomic DB update
    const updated = await this.prisma.invitation.update({
      where: { id: context.invitationId },
      data: {
        status: newStatus,
        rsvpPax: newPax,
        ...mealChoiceUpdate,
      },
      select: {
        status: true,
        rsvpPax: true,
        mealChoice: true,
      },
    });

    return {
      rsvp: {
        response: mapRsvpStatus(updated.status),
        pax:
          updated.status === InvitationStatus.RSVP_YES ? updated.rsvpPax : null,
        mealChoice:
          updated.status === InvitationStatus.RSVP_YES
            ? (updated.mealChoice ?? null)
            : null,
        mealOptions,
        canRespond: true, // we just validated this above
      },
    };
  }
  async bulkCreate(
    eventId: string,
    currentUserId: string,
    role: Role,
  ): Promise<{
    totalGuests: number;
    created: number;
    alreadyExisting: number;
    failed: number;
  }> {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const guests = await this.prisma.guest.findMany({
      where: { eventId },
      select: {
        id: true,
        invitation: {
          select: { id: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const totalGuests = guests.length;
    const guestsWithoutInvitation = guests.filter((g) => !g.invitation);
    const alreadyExisting = totalGuests - guestsWithoutInvitation.length;

    let created = 0;
    let failed = 0;
    let skipped = 0;
    const BATCH_SIZE = 200;

    for (let i = 0; i < guestsWithoutInvitation.length; i += BATCH_SIZE) {
      const batch = guestsWithoutInvitation.slice(i, i + BATCH_SIZE);
      try {
        // guestId is unique, so skipDuplicates only drops guests that got an
        // invitation from another request after the read above.
        const result = await this.prisma.invitation.createMany({
          data: batch.map((guest) => ({
            eventId,
            guestId: guest.id,
            uniqueCode: this.generateSecureCode(),
          })),
          skipDuplicates: true,
        });
        created += result.count;
        skipped += batch.length - result.count;
      } catch (error: unknown) {
        failed += batch.length;
        this.logger.warn(
          `Bulk invitation create failed for ${batch.length} guests of event ${eventId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    // Skipped guests already have an invitation now, so they count as existing.
    const alreadyExistingTotal = alreadyExisting + skipped;

    return {
      totalGuests,
      created,
      alreadyExisting: alreadyExistingTotal,
      failed,
    };
  }

  async getInvitationStats(eventId: string, currentUserId: string, role: Role) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const invitations = await this.prisma.invitation.findMany({
      where: { eventId },
      select: {
        id: true,
        uniqueCode: true,
        status: true,
        rsvpPax: true,
        firstOpenedAt: true,
        lastOpenedAt: true,
        openCount: true,
        createdAt: true,
        guest: {
          select: {
            id: true,
            name: true,
            phoneNumber: true,
            category: true,
          },
        },
      },
    });

    const totalInvitations = invitations.length;
    let pendingCount = 0;
    let sentCount = 0;
    let openedCount = 0;
    let rsvpYesCount = 0;
    let rsvpNoCount = 0;
    let totalPaxConfirmed = 0;

    const unopenedGuests: Array<{
      invitationId: string;
      guestId: string;
      guestName: string;
      phoneNumber: string | null;
      category: string | null;
      uniqueCode: string;
      status: InvitationStatus;
      createdAt: Date;
    }> = [];

    const recentlyOpened: Array<{
      invitationId: string;
      guestName: string;
      uniqueCode: string;
      openCount: number;
      firstOpenedAt: Date | null;
      lastOpenedAt: Date | null;
      status: InvitationStatus;
    }> = [];

    for (const inv of invitations) {
      if (inv.status === InvitationStatus.PENDING) pendingCount++;
      else if (inv.status === InvitationStatus.SENT) sentCount++;
      else if (inv.status === InvitationStatus.OPENED) openedCount++;
      else if (inv.status === InvitationStatus.RSVP_YES) {
        rsvpYesCount++;
        totalPaxConfirmed += inv.rsvpPax ?? 1;
      } else if (inv.status === InvitationStatus.RSVP_NO) {
        rsvpNoCount++;
      }

      const isOpened =
        (inv.openCount && inv.openCount > 0) ||
        inv.status === InvitationStatus.OPENED ||
        inv.status === InvitationStatus.RSVP_YES ||
        inv.status === InvitationStatus.RSVP_NO;

      if (!isOpened) {
        unopenedGuests.push({
          invitationId: inv.id,
          guestId: inv.guest.id,
          guestName: inv.guest.name,
          phoneNumber: inv.guest.phoneNumber,
          category: inv.guest.category,
          uniqueCode: inv.uniqueCode,
          status: inv.status,
          createdAt: inv.createdAt,
        });
      } else {
        recentlyOpened.push({
          invitationId: inv.id,
          guestName: inv.guest.name,
          uniqueCode: inv.uniqueCode,
          openCount: inv.openCount ?? 0,
          firstOpenedAt: inv.firstOpenedAt,
          lastOpenedAt: inv.lastOpenedAt,
          status: inv.status,
        });
      }
    }

    recentlyOpened.sort((a, b) => {
      const timeA = a.lastOpenedAt?.getTime() ?? 0;
      const timeB = b.lastOpenedAt?.getTime() ?? 0;
      return timeB - timeA;
    });

    const totalEverOpened = totalInvitations - unopenedGuests.length;
    const openRatePercent =
      totalInvitations > 0
        ? Math.round((totalEverOpened / totalInvitations) * 100)
        : 0;

    const rsvpRatePercent =
      totalInvitations > 0
        ? Math.round(((rsvpYesCount + rsvpNoCount) / totalInvitations) * 100)
        : 0;

    return {
      summary: {
        totalInvitations,
        totalEverOpened,
        openRatePercent,
        rsvpRatePercent,
        pendingCount,
        sentCount,
        openedCount,
        rsvpYesCount,
        rsvpNoCount,
        totalPaxConfirmed,
        unopenedCount: unopenedGuests.length,
      },
      unopenedGuests: unopenedGuests.slice(0, 50),
      recentlyOpened: recentlyOpened.slice(0, 20),
    };
  }
}
