import { EVENT_STATUS } from './event-status';
import { isPublicInvitationExpired } from '../invitations/public-invitation-expiry';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { MediaStorageService } from '../media/media-storage.service';
import { detectSignature } from '../media/media-signature';
import { PrismaService } from '../database/prisma.service';
import { CreateEventDto } from './dto/create-event.dto';
import {
  CreatePublicDraftDto,
  PUBLIC_DRAFT_MAX_STORED_PHOTOS,
  type PublicDraftPhotoInput,
} from './dto/create-public-draft.dto';
import { assertDraftLimit } from './draft-limit';
import { stripUnsafeTextChars } from './unsafe-text';
import {
  CLIENT_ACTOR,
  CLIENT_DRAFT_NOTE,
  eventScope,
  isActivated,
  isReadOnly,
} from './event-access';
import { notFound, ownerMediaSrc } from './owned-event';
import {
  EVENT_TEXT_LENGTH,
  firstCeremony,
  parseEventDate,
} from './event-schedule';
import type { CreateClientEventDto } from '../client-events/dto/create-client-event.dto';
import {
  buildOrderPricingSnapshot,
  calculateActiveUntil,
  isOrderQrCheckInEnabled,
  loadMasterPricingConfigFromPrisma,
} from '../orders/packages';
import { CreateWishDto } from './dto/create-wish.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventListQueryDto } from './dto/event-list-query.dto';
import { WishListQueryDto } from './dto/wish-list-query.dto';
import { Role, MediaType, Prisma, TemplateVersionStatus } from 'database';
import {
  resolveTemplateDefinition,
  validateEventContent,
  type TemplateRef,
} from '../templates/definitions';
import {
  copyTemplateDesignToEvent,
  DESIGN_COPY_TX_OPTIONS,
  lockTemplateRow,
  removeEventDesign,
} from '../event-designs/event-design-copy';
import { deleteUnreferencedFiles } from '../event-designs/shared-files';
import { resolvePublicTemplate } from '../event-designs/active-design';
import {
  assertEventPublishable,
  contentTemplateOf,
  OWN_DESIGN_TEMPLATE,
} from '../event-designs/own-design';
import {
  CLIENT_KEY_VERSION,
  generateClientPortalKey,
} from '../client-portal/client-portal.service';

export function stripPublicDraftTag(title: string | null | undefined): string {
  if (!title || typeof title !== 'string') return '';
  return title
    .replace(/\s*\((?:Draf Klien|PENGAJUAN KLIEN)\s*#[A-Za-z0-9-]+\)/gi, '')
    .trim();
}

/**
 * The description guests may see. Orders store an internal note there with the
 * client's name and WhatsApp number, which must not reach a public response.
 */
export function publicEventDescription(
  description: string | null | undefined,
): string | null {
  if (!description || /\[PENGAJUAN KLIEN\s*[#\]]/i.test(description))
    return null;
  return description;
}

/** What a guest page is made of. */
const PUBLIC_VIEW_SELECT = {
  id: true,
  title: true,
  description: true,
  eventDate: true,
  activeUntil: true,
  locationDetails: true,
  content: true,
  status: true,
  slug: true,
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
        select: { id: true, slot: true, mimeType: true, order: true },
        orderBy: [{ slot: 'asc' }, { order: 'asc' }],
      },
    },
  },
} satisfies Prisma.EventSelect;

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaStorageService: MediaStorageService,
  ) {}

  private selectSafeEvent() {
    return {
      id: true,
      userId: true,
      templateId: true,
      templateVersionId: true,
      title: true,
      slug: true,
      description: true,
      eventDate: true,
      activeUntil: true,
      locationDetails: true,
      content: true,
      status: true,
      familyScannerEnabled: true,
      familyScannerOpenedAt: true,
      familyScannerClosedAt: true,
      familyScannerUpdatedById: true,
      familyScannerUpdatedBy: {
        select: {
          id: true,
          email: true,
        },
      },
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          email: true,
          role: true,
        },
      },
      order: {
        select: {
          id: true,
          referenceCode: true,
          packageCode: true,
          priceAmount: true,
          status: true,
          paidAt: true,
        },
      },
    };
  }

  private async verifyTemplateExists(templateId: string) {
    const template = await this.prisma.template.findUnique({
      where: { id: templateId },
      select: { id: true, themeCode: true, renderer: true, status: true },
    });
    if (!template) {
      throw new NotFoundException(`Template with ID ${templateId} not found`);
    }
    return template;
  }

  async latestPublishedVersionId(templateId: string): Promise<string | null> {
    const latestVersion = await this.prisma.templateVersion.findFirst({
      where: {
        templateId,
        status: TemplateVersionStatus.PUBLISHED,
      },
      orderBy: { versionNo: 'desc' },
      select: { id: true },
    });
    return latestVersion?.id ?? null;
  }

  async create(
    userId: string,
    createEventDto: CreateEventDto,
    actorRole: Role = Role.ADMIN,
  ) {
    let contentTemplate: TemplateRef | null = null;
    let pinnedTemplateVersionId: string | null = null;
    if (createEventDto.templateId) {
      const template = await this.verifyTemplateExists(
        createEventDto.templateId,
      );
      if (template.status !== 'AVAILABLE') {
        throw new BadRequestException(
          `Template is not available for new usage (status: ${template.status})`,
        );
      }
      contentTemplate = template;
      pinnedTemplateVersionId = await this.latestPublishedVersionId(
        createEventDto.templateId,
      );
    }

    const { content, assignedUserId, ...eventData } = createEventDto;
    let ownerUserId = userId;
    if (actorRole === Role.SUPER_ADMIN && assignedUserId) {
      const targetSupervisor = await this.prisma.user.findUnique({
        where: { id: assignedUserId },
        select: { id: true, role: true, isActive: true },
      });
      if (!targetSupervisor || !targetSupervisor.isActive) {
        throw new BadRequestException(
          'Akun Supervisor yang dipilih tidak ditemukan atau sedang nonaktif.',
        );
      }
      if (
        targetSupervisor.role !== Role.ADMIN &&
        targetSupervisor.role !== Role.SUPER_ADMIN
      ) {
        throw new BadRequestException(
          'Acara hanya dapat ditugaskan ke akun dengan peran Supervisor (ADMIN) atau SUPER_ADMIN.',
        );
      }
      ownerUserId = targetSupervisor.id;
    }

    const validatedContent = validateEventContent(content, contentTemplate);
    const contentWithClientKey =
      validatedContent &&
      typeof validatedContent === 'object' &&
      !Array.isArray(validatedContent)
        ? {
            ...validatedContent,
            clientKey: generateClientPortalKey(),
            clientKeyVersion: CLIENT_KEY_VERSION,
          }
        : validatedContent;

    const eventDateParsed = new Date(eventData.eventDate);
    const activeUntilParsed =
      eventData.activeUntil && !isNaN(Date.parse(eventData.activeUntil))
        ? new Date(eventData.activeUntil)
        : new Date(eventDateParsed.getTime() + 180 * 24 * 60 * 60 * 1000);

    const newEventData: Prisma.EventUncheckedCreateInput = {
      ...eventData,
      ...(createEventDto.templateId
        ? { templateVersionId: pinnedTemplateVersionId }
        : {}),
      eventDate: eventDateParsed,
      activeUntil: activeUntilParsed,
      content: contentWithClientKey as Prisma.InputJsonValue,
      userId: ownerUserId,
    };
    const studioTemplateId =
      contentTemplate?.renderer === 'GENERIC'
        ? createEventDto.templateId
        : undefined;

    try {
      if (!studioTemplateId) {
        return await this.prisma.event.create({
          data: newEventData,
          select: this.selectSafeEvent(),
        });
      }
      return await this.prisma.$transaction(async (tx) => {
        await lockTemplateRow(tx, studioTemplateId);
        const newEvent = await tx.event.create({
          data: newEventData,
          select: this.selectSafeEvent(),
        });
        await copyTemplateDesignToEvent(tx, {
          eventId: newEvent.id,
          templateId: studioTemplateId,
          templateVersionId: pinnedTemplateVersionId,
          createdBy: userId,
        });
        return newEvent;
      }, DESIGN_COPY_TX_OPTIONS);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Slug is already in use');
      }
      throw error;
    }
  }

  async findAll(userId: string, role: Role, query: EventListQueryDto) {
    const { page = 1, limit = 10 } = query;
    const skip = (page - 1) * limit;

    const whereScope: Prisma.EventWhereInput =
      role === Role.SUPER_ADMIN ? {} : { userId };
    if (query.filter === 'active')
      whereScope.status = { in: ['DRAFT', 'PUBLISHED'] };
    if (query.filter === 'archived') whereScope.status = 'ARCHIVED';

    const [data, total] = await Promise.all([
      this.prisma.event.findMany({
        where: whereScope,
        skip,
        take: limit,
        select: this.selectSafeEvent(),
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.event.count({ where: whereScope }),
    ]);

    return {
      data: data.map((event) => ({
        ...event,
        content: this.stripMediaFallback(event.content),
      })),
      meta: {
        total,
        page,
        limit,
        lastPage: Math.ceil(total / limit),
      },
    };
  }

  private stripMediaFallback(content: Prisma.JsonValue): Prisma.JsonValue {
    if (
      content &&
      typeof content === 'object' &&
      !Array.isArray(content) &&
      '_mediaFallback' in content
    ) {
      const rest = { ...(content as Record<string, unknown>) };
      delete rest._mediaFallback;
      return rest as Prisma.JsonValue;
    }
    return content;
  }

  async summary(userId: string, role: Role) {
    const scope: Prisma.EventWhereInput =
      role === Role.SUPER_ADMIN ? {} : { userId };
    const upcoming = {
      ...scope,
      status: { not: 'ARCHIVED' },
      eventDate: { gte: new Date() },
    };
    const [
      totalEvents,
      publishedEvents,
      upcomingEvents,
      totalGuests,
      templates,
      totalInvitations,
      attending,
      declined,
      nextEvents,
      templateHighlights,
    ] = await Promise.all([
      this.prisma.event.count({ where: scope }),
      this.prisma.event.count({ where: { ...scope, status: 'PUBLISHED' } }),
      this.prisma.event.count({ where: upcoming }),
      this.prisma.guest.count({ where: { event: scope } }),
      this.prisma.template.count({ where: { status: 'AVAILABLE' } }),
      this.prisma.invitation.count({
        where: { event: scope, guest: { isWalkIn: false } },
      }),
      this.prisma.invitation.count({
        where: {
          event: scope,
          status: 'RSVP_YES',
          guest: { isWalkIn: false },
        },
      }),
      this.prisma.invitation.count({
        where: {
          event: scope,
          status: 'RSVP_NO',
          guest: { isWalkIn: false },
        },
      }),
      this.prisma.event.findMany({
        where: upcoming,
        take: 5,
        orderBy: [{ eventDate: 'asc' }, { id: 'asc' }],
        select: {
          ...this.selectSafeEvent(),
          _count: { select: { guests: true } },
        },
      }),
      this.prisma.template.findMany({
        where: { status: 'AVAILABLE' },
        take: 4,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, themeCode: true },
      }),
    ]);
    const rsvp = {
      totalInvitations,
      attending,
      declined,
      pending: totalInvitations - attending - declined,
    };
    return {
      totalEvents,
      publishedEvents,
      upcomingEvents,
      totalGuests,
      templates,
      rsvp,
      templateHighlights,
      nextEvents: nextEvents.map(({ _count, ...event }) => ({
        ...event,
        content: this.stripMediaFallback(event.content),
        guestCount: _count.guests,
      })),
    };
  }

  async findOne(id: string, userId: string, role: Role) {
    const whereScope = role === Role.SUPER_ADMIN ? { id } : { id, userId };

    const event = await this.prisma.event.findFirst({
      where: whereScope,
      select: {
        ...this.selectSafeEvent(),
        // Contact details of the client: only the super admin manages accounts
        ...(role === Role.SUPER_ADMIN
          ? {
              clientAccount: {
                select: { id: true, name: true, phone: true, email: true },
              },
            }
          : {}),
      },
    });

    if (!event) {
      throw new NotFoundException(`Event not found`);
    }

    const content =
      event.content &&
      typeof event.content === 'object' &&
      !Array.isArray(event.content)
        ? (event.content as Record<string, unknown>)
        : {};

    let clientKey =
      typeof content.clientKey === 'string' && content.clientKey.trim()
        ? content.clientKey.trim()
        : undefined;

    if (!clientKey) {
      const generatedKey = generateClientPortalKey();
      const backfilledContent = {
        ...content,
        clientKey: generatedKey,
        clientKeyVersion: CLIENT_KEY_VERSION,
      };
      await this.prisma.event.update({
        where: { id: event.id },
        data: {
          content: backfilledContent,
        },
      });
      clientKey = generatedKey;
    }

    const clientPortalEnabled = content.clientPortalEnabled !== false;

    let safeContent = event.content;
    if ('_mediaFallback' in content) {
      const restContent = { ...content };
      delete restContent._mediaFallback;
      safeContent = restContent as Prisma.JsonValue;
    }

    let orderWithOpts: {
      packageCode?: string | null;
      options?: unknown;
    } | null =
      (event as { order?: { id?: string; packageCode?: string | null } | null })
        .order ?? null;
    const orderId = (event as { order?: { id?: string } | null }).order?.id;
    if (
      orderId &&
      typeof (this.prisma as { order?: { findUnique?: unknown } }).order
        ?.findUnique === 'function'
    ) {
      try {
        const fetchedOrder = await this.prisma.order.findUnique({
          where: { id: orderId },
          select: { packageCode: true, options: true },
        });
        if (fetchedOrder) {
          orderWithOpts = fetchedOrder;
        }
      } catch {
        // Fallback to event.order summary
      }
    }

    return {
      ...event,
      content: safeContent,
      clientKey,
      clientPortalEnabled,
      qrCheckInEnabled: isOrderQrCheckInEnabled(orderWithOpts),
      usesOwnDesign:
        event.templateId === null &&
        (await contentTemplateOf(this.prisma, event)) !== null,
    };
  }

  async assignSupervisor(
    eventId: string,
    targetUserId: string,
    actor: { id: string; email?: string; role: Role },
  ) {
    if (!actor || actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang dapat menugaskan atau memindahkan Supervisor acara.',
      );
    }

    const existingEvent = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, userId: true },
    });

    if (!existingEvent) {
      throw new NotFoundException('Event not found');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!targetUser || !targetUser.isActive) {
      throw new BadRequestException(
        'Akun Supervisor yang dipilih tidak ditemukan atau sedang nonaktif.',
      );
    }

    if (
      targetUser.role !== Role.ADMIN &&
      targetUser.role !== Role.SUPER_ADMIN
    ) {
      throw new BadRequestException(
        'Acara hanya dapat ditugaskan ke akun dengan peran Supervisor (ADMIN) atau SUPER_ADMIN.',
      );
    }

    const updated = await this.prisma.event.update({
      where: { id: eventId },
      data: { userId: targetUser.id },
      select: this.selectSafeEvent(),
    });

    const activityLogRepo = (
      this.prisma as {
        activityLog?: { create?: (args: unknown) => Promise<unknown> };
      }
    ).activityLog;
    if (typeof activityLogRepo?.create === 'function') {
      try {
        await activityLogRepo.create({
          data: {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: 'EVENT_SUPERVISOR_ASSIGNED',
            entityType: 'Event',
            entityId: eventId,
            eventId,
            metadata: {
              eventTitle: existingEvent.title,
              previousUserId: existingEvent.userId,
              assignedUserId: targetUser.id,
              assignedEmail: targetUser.email,
              assignedRole: targetUser.role,
            },
          },
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[EventsService] Gagal mencatat audit EVENT_SUPERVISOR_ASSIGNED: ${msg}`,
        );
      }
    }

    return {
      ...updated,
      content: this.stripMediaFallback(updated.content),
    };
  }

  async setFamilyScanner(
    eventId: string,
    enabled: boolean,
    actor: { id: string; email?: string; role: Role },
  ) {
    const whereScope =
      actor.role === Role.SUPER_ADMIN
        ? { id: eventId }
        : { id: eventId, userId: actor.id };

    const existingEvent = await this.prisma.event.findFirst({
      where: whereScope,
      select: {
        id: true,
        title: true,
        status: true,
        eventDate: true,
        activeUntil: true,
        familyScannerEnabled: true,
      },
    });

    if (!existingEvent) {
      throw new NotFoundException('Event not found');
    }

    if (enabled && existingEvent.status === EVENT_STATUS.ARCHIVED) {
      throw new BadRequestException(
        'Scanner keluarga tidak dapat dibuka untuk acara yang sudah diarsipkan.',
      );
    }
    if (enabled && existingEvent.status !== EVENT_STATUS.PUBLISHED) {
      throw new BadRequestException(
        'Scanner keluarga hanya dapat dibuka untuk acara yang sudah tayang.',
      );
    }
    if (enabled && isReadOnly(existingEvent)) {
      throw new BadRequestException(
        'Scanner keluarga tidak dapat dibuka karena masa aktif acara telah berakhir.',
      );
    }

    const now = new Date();
    const updated = await this.prisma.event.update({
      where: { id: eventId },
      data: {
        familyScannerEnabled: enabled,
        ...(enabled
          ? { familyScannerOpenedAt: now }
          : { familyScannerClosedAt: now }),
        familyScannerUpdatedById: actor.id,
      },
      select: this.selectSafeEvent(),
    });

    const activityLogRepo = (
      this.prisma as {
        activityLog?: { create?: (args: unknown) => Promise<unknown> };
      }
    ).activityLog;
    if (typeof activityLogRepo?.create === 'function') {
      try {
        await activityLogRepo.create({
          data: {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: enabled
              ? 'EVENT_FAMILY_SCANNER_OPENED'
              : 'EVENT_FAMILY_SCANNER_CLOSED',
            entityType: 'Event',
            entityId: eventId,
            eventId,
            metadata: {
              eventTitle: existingEvent.title,
              previousEnabled: existingEvent.familyScannerEnabled,
              enabled,
            },
          },
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[EventsService] Gagal mencatat audit family scanner: ${msg}`,
        );
      }
    }

    return {
      ...updated,
      content: this.stripMediaFallback(updated.content),
    };
  }

  async update(
    id: string,
    userId: string,
    role: Role,
    updateEventDto: UpdateEventDto,
  ) {
    const whereScope = role === Role.SUPER_ADMIN ? { id } : { id, userId };

    const existingEvent = await this.prisma.event.findFirst({
      where: whereScope,
      select: {
        id: true,
        title: true,
        status: true,
        templateId: true,
        eventDate: true,
        activeUntil: true,
        content: true,
        template: {
          select: {
            themeCode: true,
            renderer: true,
          },
        },
        order: { select: { packageCode: true } },
      },
    });

    if (!existingEvent) {
      throw new NotFoundException(`Event not found`);
    }

    if (existingEvent.status === EVENT_STATUS.ARCHIVED) {
      throw new ConflictException(
        'Archived events cannot be modified. Restore the event first.',
      );
    }

    if (updateEventDto.status === EVENT_STATUS.ARCHIVED) {
      throw new ConflictException(
        'Archiving must be performed via archive action',
      );
    }

    let activeTemplate: TemplateRef | null = existingEvent.template;
    let nextTemplateVersionId: string | null | undefined = undefined;

    // Template change rule
    if (
      updateEventDto.templateId !== undefined &&
      updateEventDto.templateId !== existingEvent.templateId
    ) {
      if (existingEvent.status === 'PUBLISHED') {
        throw new ConflictException(
          'Cannot change template on a published event',
        );
      }

      const existingContent = existingEvent.content as Record<
        string,
        unknown
      > | null;
      if (existingContent && Object.keys(existingContent).length > 0) {
        throw new ConflictException(
          'Clear event content before changing template',
        );
      }

      const templateMediaCount = await this.prisma.media.count({
        where: {
          eventId: id,
          slot: { not: 'general' },
        },
      });

      if (templateMediaCount > 0) {
        throw new ConflictException(
          'Remove template-specific media before changing template',
        );
      }

      if (updateEventDto.templateId) {
        const newTemplate = await this.verifyTemplateExists(
          updateEventDto.templateId,
        );
        if (newTemplate.status !== 'AVAILABLE') {
          throw new BadRequestException(
            `Template is not available for new usage (status: ${newTemplate.status})`,
          );
        }
        activeTemplate = newTemplate;
        nextTemplateVersionId = await this.latestPublishedVersionId(
          updateEventDto.templateId,
        );
      } else {
        activeTemplate = null;
        nextTemplateVersionId = null;
      }
    }

    if (
      updateEventDto.status === 'PUBLISHED' &&
      existingEvent.status !== 'PUBLISHED' &&
      nextTemplateVersionId === undefined
    ) {
      await assertEventPublishable(this.prisma, existingEvent);
    }

    const {
      content,
      clientPortalEnabled,
      regenerateClientKey,
      ...safeUpdateData
    } = updateEventDto;
    const dataToUpdate: Prisma.EventUncheckedUpdateInput = {
      ...safeUpdateData,
      ...(nextTemplateVersionId !== undefined
        ? { templateVersionId: nextTemplateVersionId }
        : {}),
    };
    if (safeUpdateData.activeUntil) {
      dataToUpdate.activeUntil = new Date(safeUpdateData.activeUntil);
    }
    if (safeUpdateData.eventDate) {
      dataToUpdate.eventDate = new Date(safeUpdateData.eventDate);
    }
    // A draft made by a client has no active period until it is published.
    if (
      updateEventDto.status === 'PUBLISHED' &&
      existingEvent.order &&
      !existingEvent.activeUntil &&
      !safeUpdateData.activeUntil
    ) {
      dataToUpdate.activeUntil = calculateActiveUntil(
        safeUpdateData.eventDate
          ? new Date(safeUpdateData.eventDate)
          : existingEvent.eventDate,
        existingEvent.order.packageCode,
      );
    }

    const existingContentObj =
      existingEvent.content &&
      typeof existingEvent.content === 'object' &&
      !Array.isArray(existingEvent.content)
        ? { ...(existingEvent.content as Record<string, unknown>) }
        : {};

    let contentToUpdateObj: Record<string, unknown> | null = null;

    if (content !== undefined) {
      if (content === null) {
        dataToUpdate.content = Prisma.DbNull;
      } else {
        const validatedContent = validateEventContent(
          content,
          nextTemplateVersionId === undefined
            ? await contentTemplateOf(this.prisma, existingEvent)
            : activeTemplate,
        );
        const incomingContentObj =
          content && typeof content === 'object' && !Array.isArray(content)
            ? (content as Record<string, unknown>)
            : {};

        const integrationsToPreserve =
          incomingContentObj.integrations || existingContentObj.integrations;

        contentToUpdateObj = validatedContent ? { ...validatedContent } : {};
        if (integrationsToPreserve) {
          contentToUpdateObj.integrations = integrationsToPreserve;
        }
        if (incomingContentObj.clientPortalEnabled !== undefined) {
          contentToUpdateObj.clientPortalEnabled =
            incomingContentObj.clientPortalEnabled;
        } else if (existingContentObj.clientPortalEnabled !== undefined) {
          contentToUpdateObj.clientPortalEnabled =
            existingContentObj.clientPortalEnabled;
        }
        delete contentToUpdateObj.clientKey;
        delete contentToUpdateObj.clientKeyVersion;
        if (existingContentObj.clientKey) {
          contentToUpdateObj.clientKey = existingContentObj.clientKey;
          contentToUpdateObj.clientKeyVersion =
            existingContentObj.clientKeyVersion ?? CLIENT_KEY_VERSION;
        }
        delete contentToUpdateObj._mediaFallback;
      }
    }

    if (clientPortalEnabled !== undefined) {
      if (!contentToUpdateObj) {
        contentToUpdateObj = { ...existingContentObj };
        delete contentToUpdateObj._mediaFallback;
      }
      contentToUpdateObj.clientKey =
        contentToUpdateObj.clientKey ?? existingContentObj.clientKey;
      contentToUpdateObj.clientPortalEnabled = clientPortalEnabled;
    }

    if (regenerateClientKey) {
      if (!contentToUpdateObj) {
        contentToUpdateObj = { ...existingContentObj };
        delete contentToUpdateObj._mediaFallback;
      }
      contentToUpdateObj.clientKey = generateClientPortalKey();
      contentToUpdateObj.clientKeyVersion = CLIENT_KEY_VERSION;
    }

    if (contentToUpdateObj) {
      dataToUpdate.content = contentToUpdateObj as Prisma.InputJsonObject;
    }

    if (
      updateEventDto.status === 'PUBLISHED' &&
      updateEventDto.title === undefined &&
      typeof existingEvent.title === 'string' &&
      /\((?:Draf Klien|PENGAJUAN KLIEN)\s*#[A-Za-z0-9-]+\)/i.test(
        existingEvent.title,
      )
    ) {
      const cleanedTitle = stripPublicDraftTag(existingEvent.title);
      if (cleanedTitle) {
        dataToUpdate.title = cleanedTitle;
      }
    }

    const updateArgs = {
      where: { id: existingEvent.id },
      data: dataToUpdate,
      select: this.selectSafeEvent(),
    };
    const templateChanged = nextTemplateVersionId !== undefined;
    const newStudioTemplateId =
      templateChanged && activeTemplate?.renderer === 'GENERIC'
        ? updateEventDto.templateId
        : undefined;
    // An event without a template can have a design of its own.
    const leavesStudioDesign =
      templateChanged &&
      (!existingEvent.template ||
        existingEvent.template.renderer === 'GENERIC');

    try {
      let updatedEvent: Prisma.EventGetPayload<typeof updateArgs>;
      if (newStudioTemplateId || leavesStudioDesign) {
        let oldFiles: string[] = [];
        updatedEvent = await this.prisma.$transaction(async (tx) => {
          if (newStudioTemplateId) {
            await lockTemplateRow(tx, newStudioTemplateId);
          }
          // Locks the event row before its design is replaced
          const updated = await tx.event.update(updateArgs);
          oldFiles = await removeEventDesign(tx, existingEvent.id);
          if (newStudioTemplateId) {
            await copyTemplateDesignToEvent(tx, {
              eventId: existingEvent.id,
              templateId: newStudioTemplateId,
              templateVersionId: nextTemplateVersionId ?? null,
              createdBy: userId,
            });
          }
          return updated;
        }, DESIGN_COPY_TX_OPTIONS);
        await deleteUnreferencedFiles(
          this.prisma,
          this.mediaStorageService,
          oldFiles,
          this.logger,
        );
      } else {
        updatedEvent = await this.prisma.event.update(updateArgs);
      }

      const updatedContent =
        updatedEvent.content &&
        typeof updatedEvent.content === 'object' &&
        !Array.isArray(updatedEvent.content)
          ? (updatedEvent.content as Record<string, unknown>)
          : {};

      const clientKey =
        typeof updatedContent.clientKey === 'string'
          ? updatedContent.clientKey
          : undefined;

      const clientPortalEnabled = updatedContent.clientPortalEnabled !== false;

      let safeUpdatedContent = updatedEvent.content;
      if ('_mediaFallback' in updatedContent) {
        const restUpdatedContent = { ...updatedContent };
        delete restUpdatedContent._mediaFallback;
        safeUpdatedContent = restUpdatedContent as Prisma.JsonValue;
      }

      return {
        ...updatedEvent,
        content: safeUpdatedContent,
        clientKey,
        clientPortalEnabled,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException('Slug is already in use');
        }
        if (error.code === 'P2025') {
          throw new NotFoundException(`Event not found`);
        }
      }
      throw error;
    }
  }

  async resolvePublic(slug: string) {
    if (!slug || typeof slug !== 'string' || slug.trim() === '') {
      throw new NotFoundException('Event not found');
    }

    const event = await this.prisma.event.findUnique({
      where: { slug },
      select: PUBLIC_VIEW_SELECT,
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    // Must be PUBLISHED
    if (event.status !== 'PUBLISHED') {
      throw new NotFoundException('Event not found');
    }

    // Must not be expired
    const now = new Date();
    if (isPublicInvitationExpired(event.eventDate, now, event.activeUntil)) {
      throw new NotFoundException('Event not found');
    }
    return this.publicView(
      event,
      (mediaId) => `/events/public/${slug}/media/${mediaId}`,
    );
  }

  /** The page guests will see, for its owner, also while it is a draft. */
  async resolveOwnerPreview(
    eventId: string,
    clientId: string,
    tryTemplateId?: string,
  ) {
    const event = await this.prisma.event.findFirst({
      where: eventScope(eventId, clientId, CLIENT_ACTOR),
      select: {
        ...PUBLIC_VIEW_SELECT,
        order: { select: { status: true } },
      },
    });
    if (!event) throw notFound();
    let previewTemplate:
      | {
          themeCode: string;
          config: unknown;
          assets?: Array<{
            slot: string;
            mimeType: string;
            order: number;
            src: string;
          }>;
        }
      | undefined;
    if (tryTemplateId) {
      const studioTpl = await this.prisma.template.findFirst({
        where: {
          id: tryTemplateId,
          renderer: 'GENERIC',
          status: 'AVAILABLE',
        },
        select: {
          id: true,
          themeCode: true,
          config: true,
          versions: {
            where: { status: 'PUBLISHED' },
            orderBy: { versionNo: 'desc' },
            take: 1,
            select: { config: true },
          },
          assets: {
            select: { id: true, slot: true, mimeType: true, order: true },
            orderBy: [{ slot: 'asc' }, { order: 'asc' }],
          },
        },
      });
      if (!studioTpl) {
        throw new NotFoundException('Desain ini sedang tidak tersedia.');
      }
      const assets = studioTpl.assets
        .filter((asset) => asset.slot !== 'thumbnail')
        .map(({ id: assetId, slot, mimeType, order }) => ({
          slot,
          mimeType,
          order,
          src: `/templates/assets/${assetId}/file`,
        }));
      previewTemplate = {
        themeCode: studioTpl.themeCode,
        config: studioTpl.versions[0]?.config ?? studioTpl.config,
        ...(assets.length > 0 ? { assets } : {}),
      };
    }
    const view = await this.publicView(
      event,
      (mediaId) => ownerMediaSrc(event.id, mediaId),
      { includeDraft: true },
    );
    return {
      ...view,
      ...(previewTemplate ? { template: previewTemplate } : {}),
      isActivated: isActivated(event),
    };
  }

  private async publicView(
    event: Prisma.EventGetPayload<{ select: typeof PUBLIC_VIEW_SELECT }>,
    mediaSrc: (mediaId: string) => string,
    options: { includeDraft?: boolean } = {},
  ) {
    // Fetch public medias
    const medias = await this.prisma.media.findMany({
      where: { eventId: event.id },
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
      src: mediaSrc(m.id),
    }));

    const mediaBySlot: Record<string, typeof mediaDescriptors> = {};
    for (const m of mediaDescriptors) {
      if (!mediaBySlot[m.slot]) {
        mediaBySlot[m.slot] = [];
      }
      mediaBySlot[m.slot].push(m);
    }

    const [template, wishesCount, wishesList] = await Promise.all([
      resolvePublicTemplate(this.prisma, this.logger, event, options),
      this.prisma.wish.count({ where: { eventId: event.id, hiddenAt: null } }),
      this.prisma.wish.findMany({
        where: { eventId: event.id, hiddenAt: null },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { id: true, name: true, message: true, createdAt: true },
      }),
    ]);

    let publicContent: Record<string, unknown> | null = null;
    if (event.content) {
      try {
        publicContent = validateEventContent(
          event.content,
          event.template ?? (template && OWN_DESIGN_TEMPLATE),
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
      event: {
        title: stripPublicDraftTag(event.title) || event.title,
        description: publicEventDescription(event.description),
        eventDate: event.eventDate,
        locationDetails: event.locationDetails,
        slug: event.slug,
        content: publicContent,
      },
      template,
      media: mediaDescriptors,
      mediaBySlot,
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

  async getPublicWishes(slug: string, limit = 50) {
    if (!slug || typeof slug !== 'string' || slug.trim() === '') {
      throw new NotFoundException('Event not found');
    }

    const event = await this.prisma.event.findUnique({
      where: { slug },
      select: { id: true, status: true, eventDate: true, activeUntil: true },
    });

    if (!event || event.status !== 'PUBLISHED') {
      throw new NotFoundException('Event not found');
    }

    if (
      isPublicInvitationExpired(event.eventDate, new Date(), event.activeUntil)
    ) {
      throw new NotFoundException('Event not found');
    }

    const safeLimit = Math.min(Math.max(1, limit), 100);

    const [total, items] = await Promise.all([
      this.prisma.wish.count({ where: { eventId: event.id, hiddenAt: null } }),
      this.prisma.wish.findMany({
        where: { eventId: event.id, hiddenAt: null },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
        select: { id: true, name: true, message: true, createdAt: true },
      }),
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

  async createPublicWish(slug: string, dto: CreateWishDto) {
    if (!slug || typeof slug !== 'string' || slug.trim() === '') {
      throw new NotFoundException('Event not found');
    }

    const event = await this.prisma.event.findUnique({
      where: { slug },
      select: { id: true, status: true, eventDate: true, activeUntil: true },
    });

    if (!event || event.status !== 'PUBLISHED') {
      throw new NotFoundException('Event not found');
    }

    const now = new Date();
    if (isPublicInvitationExpired(event.eventDate, now, event.activeUntil)) {
      throw new BadRequestException('Event has expired');
    }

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
        eventId: event.id,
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

  async getAdminWishes(
    eventId: string,
    userId: string,
    role: Role,
    query: WishListQueryDto,
  ) {
    const whereScope =
      role === Role.SUPER_ADMIN ? { id: eventId } : { id: eventId, userId };

    const event = await this.prisma.event.findFirst({
      where: whereScope,
      select: { id: true, title: true },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;
    const search = typeof query.search === 'string' ? query.search.trim() : '';

    const where: Prisma.WishWhereInput = {
      eventId,
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { message: { contains: search } },
            ],
          }
        : {}),
    };

    const [wCount, wList] = await Promise.all([
      this.prisma.wish.count({ where }),
      this.prisma.wish.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: { id: true, name: true, message: true, createdAt: true },
      }),
    ]);
    const total = typeof wCount === 'number' ? wCount : 0;
    const items = Array.isArray(wList) ? wList : [];

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      items: items.map((w) => ({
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

  async deleteWish(
    eventId: string,
    wishId: string,
    userId: string,
    role: Role,
  ) {
    const whereScope =
      role === Role.SUPER_ADMIN ? { id: eventId } : { id: eventId, userId };

    const event = await this.prisma.event.findFirst({
      where: whereScope,
      select: { id: true },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (!wishId || typeof wishId !== 'string') {
      throw new BadRequestException('ID ucapan tidak valid');
    }

    const wish = await this.prisma.wish.findFirst({
      where: {
        id: wishId,
        eventId,
      },
      select: { id: true, name: true },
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
  async archive(id: string, userId: string, role: Role) {
    const whereScope = role === Role.SUPER_ADMIN ? { id } : { id, userId };

    const existingEvent = await this.prisma.event.findFirst({
      where: whereScope,
      select: { id: true, status: true },
    });

    if (!existingEvent) {
      throw new NotFoundException('Event not found');
    }

    if (existingEvent.status === EVENT_STATUS.ARCHIVED) {
      return { success: true, message: 'Event is already archived' };
    }

    await this.prisma.event.update({
      where: { id },
      data: {
        status: EVENT_STATUS.ARCHIVED,
        familyScannerEnabled: false,
        familyScannerClosedAt: new Date(),
      },
    });

    return { success: true, message: 'Event archived successfully' };
  }

  async restore(id: string, userId: string, role: Role) {
    const whereScope = role === Role.SUPER_ADMIN ? { id } : { id, userId };

    const existingEvent = await this.prisma.event.findFirst({
      where: whereScope,
      select: { id: true, status: true },
    });

    if (!existingEvent) {
      throw new NotFoundException('Event not found');
    }

    if (existingEvent.status !== EVENT_STATUS.ARCHIVED) {
      throw new ConflictException(
        `Only archived events can be restored. Current status is ${existingEvent.status}.`,
      );
    }

    const restoredEvent = await this.prisma.event.update({
      where: { id },
      data: {
        status: EVENT_STATUS.DRAFT,
        familyScannerEnabled: false,
      },
      select: this.selectSafeEvent(),
    });

    return {
      success: true,
      message: 'Event restored successfully to DRAFT status',
      data: restoredEvent,
    };
  }

  async permanentDelete(id: string, userId: string, role: Role) {
    if (role !== Role.SUPER_ADMIN && role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Forbidden: Insufficient permissions to delete event permanently',
      );
    }
    const whereScope = role === Role.SUPER_ADMIN ? { id } : { id, userId };

    const existingEvent = await this.prisma.event.findFirst({
      where: whereScope,
      select: { id: true, title: true, status: true },
    });

    if (!existingEvent) {
      throw new NotFoundException('Event not found');
    }

    if (existingEvent.status !== EVENT_STATUS.ARCHIVED) {
      throw new BadRequestException(
        `Only archived events can be permanently deleted. Current status is ${existingEvent.status}. Archive the event first.`,
      );
    }

    // Step 1: Collect only media file keys belonging to target event BEFORE DB deletion
    const eventMedias = await this.prisma.media.findMany({
      where: { eventId: id },
      select: { url: true },
    });
    const mediaUrls = eventMedias.map((m) => m.url);

    let designFiles: string[] = [];

    // Step 2: Atomic bottom-up database deletion in transaction
    const deletedCounts = await this.prisma.$transaction(async (tx) => {
      // 1. attendance_check_ins
      const checkIns = await tx.attendanceCheckIn.deleteMany({
        where: {
          attendance: {
            eventId: id,
          },
        },
      });

      // 2. attendances
      const attendances = await tx.attendance.deleteMany({
        where: { eventId: id },
      });

      // 3. invitations
      const invitations = await tx.invitation.deleteMany({
        where: { eventId: id },
      });

      // 4. guests
      const guests = await tx.guest.deleteMany({
        where: { eventId: id },
      });

      // 5. medias
      const medias = await tx.media.deleteMany({
        where: { eventId: id },
      });

      // 6. staff_events
      const staffEvents = await tx.staffEvent.deleteMany({
        where: { eventId: id },
      });

      // 7. orders (retain financial records by detaching eventId = null)
      const orders = await tx.order.updateMany({
        where: { eventId: id },
        data: { eventId: null },
      });

      // 8. wishes
      const wishes = await tx.wish.deleteMany({
        where: { eventId: id },
      });

      // 9. offline_sync_ops
      const offlineOps = await tx.offlineSyncOp.deleteMany({
        where: { eventId: id },
      });

      // 10. activity_logs (retain audit trail by detaching eventId = null)
      const activityLogs = await tx.activityLog.updateMany({
        where: { eventId: id },
        data: { eventId: null },
      });

      // 11. event design (config versions and references to shared files)
      designFiles = await removeEventDesign(tx, id);

      // 12. event
      await tx.event.delete({
        where: { id },
      });

      return {
        checkIns: checkIns.count,
        attendances: attendances.count,
        invitations: invitations.count,
        guests: guests.count,
        medias: medias.count,
        staffEvents: staffEvents.count,
        orders: orders.count,
        wishes: wishes.count,
        offlineSyncOps: offlineOps.count,
        activityLogs: activityLogs.count,
        events: 1,
      };
    });

    // Step 3: Attempt physical file deletion only AFTER successful DB commit
    const mediaCleanupWarnings: string[] = [];
    for (const key of mediaUrls) {
      try {
        await this.mediaStorageService.deleteFile(key);
      } catch (err: unknown) {
        const msg = `Failed to delete physical media file "${key}" after DB commit: ${err instanceof Error ? err.message : String(err)}`;
        this.logger.warn(msg);
        mediaCleanupWarnings.push(msg);
      }
    }
    // Templates and other events may still use the design's files
    await deleteUnreferencedFiles(
      this.prisma,
      this.mediaStorageService,
      designFiles,
      this.logger,
    );

    return {
      status: 'success',
      message: 'Event and associated data permanently deleted',
      data: {
        id: existingEvent.id,
        title: existingEvent.title,
        deletedCounts,
        warnings:
          mediaCleanupWarnings.length > 0 ? mediaCleanupWarnings : undefined,
      },
    };
  }

  private sanitizeClientDraftContent(
    rawContent: Record<string, unknown> | undefined | null,
    template: TemplateRef | string,
  ): Record<string, unknown> {
    const definition = resolveTemplateDefinition(template);
    const raw =
      rawContent && typeof rawContent === 'object' && !Array.isArray(rawContent)
        ? rawContent
        : {};

    const p1 =
      typeof raw.partnerOneName === 'string' &&
      stripUnsafeTextChars(raw.partnerOneName)
        ? stripUnsafeTextChars(raw.partnerOneName).slice(0, 60)
        : 'Mempelai Wanita';
    const p2 =
      typeof raw.partnerTwoName === 'string' &&
      stripUnsafeTextChars(raw.partnerTwoName)
        ? stripUnsafeTextChars(raw.partnerTwoName).slice(0, 60)
        : 'Mempelai Pria';

    const validTimeZones = new Set([
      'Asia/Jakarta',
      'Asia/Makassar',
      'Asia/Jayapura',
    ]);
    const tz =
      typeof raw.timeZone === 'string' && validTimeZones.has(raw.timeZone)
        ? raw.timeZone
        : 'Asia/Jakarta';

    if (!definition) {
      return {};
    }

    const declaredMap = new Map(
      definition.contentFields.map((field) => [field.key, field]),
    );
    const sanitized: Record<string, unknown> = {
      partnerOneName: p1,
      partnerTwoName: p2,
      timeZone: tz,
    };

    for (const [key, fieldDef] of declaredMap.entries()) {
      if (
        key === 'partnerOneName' ||
        key === 'partnerTwoName' ||
        key === 'timeZone'
      ) {
        continue;
      }

      const val = raw[key];
      if (val === undefined || val === null || val === '') {
        continue;
      }

      if (fieldDef.type === 'text' || fieldDef.type === 'textarea') {
        if (typeof val === 'string' && val.trim() !== '') {
          const maxLen = fieldDef.maxLength ?? 1500;
          sanitized[key] = val.trim().slice(0, maxLen);
        }
      } else if (fieldDef.type === 'repeater' && key === 'ceremonies') {
        if (Array.isArray(val)) {
          const maxItems = fieldDef.maxItems ?? 4;
          const items = val
            .filter((c): c is Record<string, unknown> =>
              Boolean(c && typeof c === 'object' && !Array.isArray(c)),
            )
            .slice(0, maxItems)
            .map((c, idx) => {
              const title =
                typeof c.title === 'string' && c.title.trim()
                  ? c.title.trim().slice(0, 80)
                  : idx === 0
                    ? 'Akad Nikah'
                    : 'Resepsi';
              const rawStart =
                typeof c.startDateTime === 'string' &&
                !isNaN(Date.parse(c.startDateTime))
                  ? c.startDateTime.trim()
                  : new Date(Date.now() + 90 * 86400000)
                      .toISOString()
                      .slice(0, 16);
              const venue =
                typeof c.venue === 'string' && c.venue.trim()
                  ? c.venue.trim().slice(0, 120)
                  : 'Lokasi Acara';
              const address =
                typeof c.address === 'string' && c.address.trim()
                  ? c.address.trim().slice(0, 300)
                  : venue;

              const ceremonyObj: Record<string, unknown> = {
                title,
                startDateTime: rawStart,
                venue,
                address,
              };

              if (
                typeof c.endDateTime === 'string' &&
                c.endDateTime.trim() &&
                !isNaN(Date.parse(c.endDateTime))
              ) {
                ceremonyObj.endDateTime = c.endDateTime.trim();
              }

              if (typeof c.mapsUrl === 'string' && c.mapsUrl.trim()) {
                const trimmedUrl = c.mapsUrl.trim().slice(0, 500);
                if (/^https?:\/\/[^\s]+$/i.test(trimmedUrl)) {
                  ceremonyObj.mapsUrl = trimmedUrl;
                }
              }

              return ceremonyObj;
            });

          if (items.length > 0) {
            sanitized[key] = items;
          }
        }
      } else if (fieldDef.type === 'repeater' && key === 'giftAccounts') {
        if (Array.isArray(val)) {
          const maxItems = fieldDef.maxItems ?? 3;
          const accounts = val
            .filter((g): g is Record<string, unknown> =>
              Boolean(g && typeof g === 'object' && !Array.isArray(g)),
            )
            .slice(0, maxItems)
            .map((g) => {
              const bankName =
                typeof g.bankName === 'string'
                  ? stripUnsafeTextChars(g.bankName).slice(0, 60)
                  : '';
              const accountNumber =
                typeof g.accountNumber === 'string'
                  ? stripUnsafeTextChars(g.accountNumber).slice(0, 40)
                  : '';
              const accountHolder =
                typeof g.accountHolder === 'string'
                  ? stripUnsafeTextChars(g.accountHolder).slice(0, 100)
                  : typeof g.accountHolderName === 'string'
                    ? stripUnsafeTextChars(g.accountHolderName).slice(0, 100)
                    : '';
              return { bankName, accountNumber, accountHolder };
            })
            .filter(
              (g) =>
                g.bankName !== '' &&
                g.accountNumber !== '' &&
                g.accountHolder !== '',
            );

          if (accounts.length > 0) {
            sanitized[key] = accounts;
          }
        }
      } else if (fieldDef.type === 'repeater' && key === 'story') {
        if (Array.isArray(val)) {
          const maxItems = fieldDef.maxItems ?? 6;
          const stories = val
            .filter((s): s is Record<string, unknown> =>
              Boolean(s && typeof s === 'object' && !Array.isArray(s)),
            )
            .slice(0, maxItems)
            .map((s) => ({
              year:
                typeof s.year === 'string' && s.year.trim()
                  ? s.year.trim().slice(0, 40)
                  : '2025',
              title:
                typeof s.title === 'string' && s.title.trim()
                  ? s.title.trim().slice(0, 80)
                  : 'Kisah Kami',
              description:
                typeof s.description === 'string'
                  ? s.description.trim().slice(0, 500)
                  : '',
            }))
            .filter((s) => s.title !== '' && s.description !== '');

          if (stories.length > 0) {
            sanitized[key] = stories;
          }
        }
      }
    }

    return sanitized;
  }

  /** The template and the validated content of an invitation a client makes. */
  private async prepareClientDraft(
    themeCode: string,
    content: Record<string, unknown> | undefined,
    templateId?: string,
  ) {
    let normalizedThemeCode = (themeCode || '')
      .trim()
      .toUpperCase()
      .replace(/-/g, '_');
    if (normalizedThemeCode === 'RANAH_ASMARA')
      normalizedThemeCode = 'RANAH_CINTA';
    if (normalizedThemeCode === 'ENCHANTED_WOODLAND')
      normalizedThemeCode = 'AETHERIA';
    const template = await this.prisma.template.findFirst({
      where: templateId
        ? { id: templateId, renderer: 'GENERIC', status: 'AVAILABLE' }
        : {
            themeCode: normalizedThemeCode,
            status: 'AVAILABLE',
          },
      select: {
        id: true,
        name: true,
        themeCode: true,
        renderer: true,
        status: true,
      },
    });

    if (!template) {
      throw new BadRequestException(
        templateId
          ? 'Desain ini sedang tidak tersedia.'
          : `Template '${normalizedThemeCode}' tidak ditemukan atau sedang tidak tersedia.`,
      );
    }

    const pinnedTemplateVersionId = await this.latestPublishedVersionId(
      template.id,
    );

    const adminUser =
      (await this.prisma.user.findFirst({
        where: { role: Role.SUPER_ADMIN },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      })) ??
      (await this.prisma.user.findFirst({
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }));

    if (!adminUser) {
      throw new BadRequestException('Sistem belum memiliki akun Super Admin.');
    }

    const sanitizedContent = this.sanitizeClientDraftContent(content, template);
    const validatedContent = validateEventContent(sanitizedContent, template);
    const contentWithClientKey = {
      ...(validatedContent &&
      typeof validatedContent === 'object' &&
      !Array.isArray(validatedContent)
        ? validatedContent
        : {}),
      clientKey: generateClientPortalKey(),
      clientKeyVersion: CLIENT_KEY_VERSION,
    };

    const p1 =
      typeof sanitizedContent.partnerOneName === 'string' &&
      sanitizedContent.partnerOneName.trim()
        ? sanitizedContent.partnerOneName.trim()
        : 'Mempelai';
    const p2 =
      typeof sanitizedContent.partnerTwoName === 'string' &&
      sanitizedContent.partnerTwoName.trim()
        ? sanitizedContent.partnerTwoName.trim()
        : 'Pasangan';
    const refHex = crypto.randomBytes(3).toString('hex').toUpperCase();

    const slugBase = `${p1}-${p2}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);

    return {
      template,
      templateVersionId: pinnedTemplateVersionId,
      userId: adminUser.id,
      content: contentWithClientKey,
      title: `Pernikahan ${p1} & ${p2}`,
      slug: `${slugBase || 'undangan'}-${refHex.toLowerCase()}`,
      refHex,
    };
  }

  /**
   * Stores the draft of a client, within their limit of inactive invitations.
   * It has no active period yet: that starts when it is paid or published.
   */
  private async storeClientDraft(
    draft: Awaited<ReturnType<EventsService['prepareClientDraft']>>,
    details: {
      clientAccountId: string;
      title: string;
      description: string;
      eventDate: Date;
      locationDetails: string | null;
    },
    order?: Omit<Prisma.OrderUncheckedCreateInput, 'eventId'>,
  ) {
    const { template, templateVersionId } = draft;
    const isStudioTemplate = template.renderer === 'GENERIC';
    return this.prisma.$transaction(
      async (tx) => {
        await assertDraftLimit(tx, details.clientAccountId);
        if (isStudioTemplate) await lockTemplateRow(tx, template.id);
        const createdEvent = await tx.event.create({
          data: {
            ...details,
            userId: draft.userId,
            templateId: template.id,
            templateVersionId,
            slug: draft.slug,
            activeUntil: null,
            content: draft.content,
            status: EVENT_STATUS.DRAFT,
          },
          select: this.selectSafeEvent(),
        });
        if (order) {
          await tx.order.create({
            data: { ...order, eventId: createdEvent.id },
          });
        }
        if (isStudioTemplate) {
          await copyTemplateDesignToEvent(tx, {
            eventId: createdEvent.id,
            templateId: template.id,
            templateVersionId,
          });
        }
        return createdEvent;
      },
      isStudioTemplate ? DESIGN_COPY_TX_OPTIONS : undefined,
    );
  }

  /** An invitation without an order: the client fills it in first and orders later. */
  async createClientInvitation(
    dto: CreateClientEventDto,
    clientAccountId: string,
  ) {
    const content: Record<string, unknown> = { ...dto.content };
    for (const key of ['partnerOneName', 'partnerTwoName'] as const) {
      const name = dto[key] ?? content[key];
      if (typeof name !== 'string' || !stripUnsafeTextChars(name)) {
        throw new BadRequestException('Isi nama kedua mempelai dulu.');
      }
      content[key] = name;
    }
    if (dto.startMode === 'blank') {
      return this.createBlankClientStudioInvitation(
        dto,
        content,
        clientAccountId,
      );
    }
    const draft = await this.prepareClientDraft(
      dto.themeCode ?? '',
      content,
      dto.templateId,
    );
    if (!dto.templateId && draft.template.renderer === 'GENERIC') {
      throw new BadRequestException(
        'Desain ini belum bisa dipakai di sini. Pilih desain lain.',
      );
    }
    const schedule = firstCeremony(draft.content);
    if (!schedule && !dto.eventDate) {
      throw new BadRequestException('Isi tanggal acara dulu.');
    }
    const event = await this.storeClientDraft(draft, {
      clientAccountId,
      title: draft.title,
      description: CLIENT_DRAFT_NOTE,
      eventDate: schedule?.eventDate ?? parseEventDate(dto.eventDate ?? ''),
      locationDetails:
        schedule?.locationDetails ||
        dto.locationDetails?.trim().slice(0, EVENT_TEXT_LENGTH) ||
        null,
    });
    return {
      id: event.id,
      slug: event.slug,
      ...(await this.saveDraftPhotos(event.id, draft.template, dto.photos)),
    };
  }

  /** Creates a blank client event with an empty rev-2 blocks Studio draft. */
  private async createBlankClientStudioInvitation(
    dto: CreateClientEventDto,
    content: Record<string, unknown>,
    clientAccountId: string,
  ) {
    if (!dto.eventDate) {
      throw new BadRequestException('Isi tanggal acara dulu.');
    }
    const adminUser =
      (await this.prisma.user.findFirst({
        where: { role: Role.SUPER_ADMIN },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      })) ??
      (await this.prisma.user.findFirst({
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }));
    if (!adminUser) {
      throw new BadRequestException('Sistem belum memiliki akun Super Admin.');
    }
    const p1 = stripUnsafeTextChars(String(content.partnerOneName)).slice(
      0,
      60,
    );
    const p2 = stripUnsafeTextChars(String(content.partnerTwoName)).slice(
      0,
      60,
    );
    const refHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const slugBase = `${p1}-${p2}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const eventDate = parseEventDate(dto.eventDate);
    const locationDetails =
      dto.locationDetails?.trim().slice(0, EVENT_TEXT_LENGTH) || null;
    const sanitizedContent = {
      partnerOneName: p1,
      partnerTwoName: p2,
      clientKey: generateClientPortalKey(),
      clientKeyVersion: CLIENT_KEY_VERSION,
    };
    const blankConfig = {
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      theme: {
        primaryColor: '#1d3e33',
        secondaryColor: '#c59a58',
        backgroundColor: '#f8f4ee',
        textColor: '#211c18',
      },
      typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
      sections: [
        { id: 'hero', enabled: true, order: 0, variant: 'default' },
        { id: 'greeting', enabled: true, order: 1, variant: 'default' },
        { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
        { id: 'countdown', enabled: true, order: 3, variant: 'default' },
        { id: 'gallery', enabled: true, order: 4, variant: 'default' },
        { id: 'location', enabled: true, order: 5, variant: 'default' },
        { id: 'rsvp', enabled: true, order: 6, variant: 'default' },
        { id: 'guestQr', enabled: false, order: 7, variant: 'default' },
        { id: 'closing', enabled: true, order: 8, variant: 'default' },
      ],
      blocks: [
        {
          id: `blk_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          kind: 'cover',
          label: 'Sampul',
          height: { mode: 'screen' },
          elements: [],
        },
        {
          id: `blk_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          kind: 'custom',
          label: 'Bagian Baru',
          height: { mode: 'auto' },
          elements: [],
        },
      ],
    };

    const created = await this.prisma.$transaction(async (tx) => {
      await assertDraftLimit(tx, clientAccountId);
      const ev = await tx.event.create({
        data: {
          clientAccountId,
          userId: adminUser.id,
          templateId: null,
          templateVersionId: null,
          title: `Pernikahan ${p1} & ${p2}`,
          description: CLIENT_DRAFT_NOTE,
          slug: `${slugBase || 'undangan'}-${refHex.toLowerCase()}`,
          eventDate,
          activeUntil: null,
          locationDetails,
          content: sanitizedContent,
          status: EVENT_STATUS.DRAFT,
        },
        select: this.selectSafeEvent(),
      });
      await tx.eventDesignVersion.create({
        data: {
          eventId: ev.id,
          versionNo: 1,
          status: 'DRAFT',
          config: blankConfig,
          assets: [],
          originVersionId: null,
          sourceTemplateId: null,
          sourceTemplateVersionId: null,
          createdBy: clientAccountId,
        },
      });
      return ev;
    }, DESIGN_COPY_TX_OPTIONS);

    return {
      id: created.id,
      slug: created.slug,
      submittedPhotosCount: 0,
      savedPhotosCount: 0,
    };
  }

  /** Stores the photos a client sent along, as far as the template has a place for them. */
  private async saveDraftPhotos(
    eventId: string,
    template: TemplateRef,
    photos: PublicDraftPhotoInput[] | undefined,
  ) {
    const submittedPhotosCount = Array.isArray(photos) ? photos.length : 0;
    let savedPhotosCount = 0;
    const slotCounts = new Map<string, number>();
    const definition = resolveTemplateDefinition(template);
    if (definition && Array.isArray(photos) && photos.length > 0) {
      const photosToProcess = photos.slice(0, PUBLIC_DRAFT_MAX_STORED_PHOTOS);
      for (let i = 0; i < photosToProcess.length; i++) {
        const photoInput = photosToProcess[i];
        if (
          !photoInput ||
          typeof photoInput.slot !== 'string' ||
          typeof photoInput.dataUrl !== 'string'
        ) {
          continue;
        }
        const slotKey = photoInput.slot.trim();
        const slotDef =
          definition.mediaSlots.find(
            (s) => s.key === slotKey && s.mediaType === 'PHOTO',
          ) ??
          (slotKey === 'qris'
            ? {
                key: 'qris',
                label: 'Barcode QRIS',
                mediaType: 'PHOTO' as const,
                multiple: false,
                maxItems: 1,
                maxSizeBytes: 5 * 1024 * 1024,
              }
            : undefined);
        if (!slotDef) continue;

        const currentSlotCount = slotCounts.get(slotKey) ?? 0;
        const maxAllowed = slotDef.maxItems ?? (slotDef.multiple ? 12 : 1);
        if (currentSlotCount >= maxAllowed) continue;

        const dataUrlMatch =
          /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
            photoInput.dataUrl.trim(),
          );
        if (!dataUrlMatch) continue;

        try {
          const base64Clean = dataUrlMatch[1].replace(/\s+/g, '');
          const buffer = Buffer.from(base64Clean, 'base64');
          if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
            continue;
          }
          const sig = detectSignature(buffer);
          if (
            !sig ||
            !['image/jpeg', 'image/png', 'image/webp'].includes(sig.mime)
          ) {
            continue;
          }
          const key = this.mediaStorageService.generateKey(sig.extension);
          await this.mediaStorageService.writeFile(key, buffer);
          await this.prisma.media.create({
            data: {
              eventId: eventId,
              slot: slotKey,
              url: key,
              type: MediaType.PHOTO,
              order:
                typeof photoInput.order === 'number'
                  ? photoInput.order
                  : currentSlotCount,
            },
          });
          slotCounts.set(slotKey, currentSlotCount + 1);
          savedPhotosCount++;
        } catch (err) {
          this.logger.warn(
            `Failed to persist client draft photo for event ${eventId}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    const droppedPhotosCount = Math.max(
      0,
      submittedPhotosCount - savedPhotosCount,
    );
    return { savedPhotosCount, droppedPhotosCount };
  }

  async createPublicDraft(dto: CreatePublicDraftDto, clientAccountId: string) {
    const draft = await this.prepareClientDraft(dto.themeCode, dto.content);
    const { template } = draft;
    const sanitizedContent: Record<string, unknown> = draft.content;
    const referenceCode = `IRV-${draft.refHex}`;

    const parsedDate =
      dto.eventDate && !isNaN(Date.parse(dto.eventDate))
        ? new Date(dto.eventDate)
        : new Date(Date.now() + 90 * 86400000);

    const clientNameClean = (dto.clientName || 'Klien IRVITE')
      .trim()
      .slice(0, 120);
    const clientWaClean = (dto.clientWhatsapp || '-').trim().slice(0, 40);
    const clientNotesClean = (dto.clientNotes || '').trim().slice(0, 1000);

    const descriptionLines = [
      `[PENGAJUAN KLIEN #${referenceCode}]`,
      `Pemesan: ${clientNameClean}`,
      `WhatsApp: ${clientWaClean}`,
      `Template: ${template.name} (${template.themeCode})`,
    ];
    if (clientNotesClean) {
      descriptionLines.push(`Catatan Klien: ${clientNotesClean}`);
    }

    const ceremoniesList = Array.isArray(sanitizedContent.ceremonies)
      ? (sanitizedContent.ceremonies as Array<Record<string, unknown>>)
      : [];
    const firstVenue =
      typeof ceremoniesList[0]?.venue === 'string'
        ? ceremoniesList[0].venue
        : '';
    const firstAddress =
      typeof ceremoniesList[0]?.address === 'string'
        ? ceremoniesList[0].address
        : '';
    const resolvedLocation =
      (dto.locationDetails && dto.locationDetails.trim()) ||
      [firstVenue, firstAddress].filter(Boolean).join(', ') ||
      null;

    let pricingSnapshot: ReturnType<typeof buildOrderPricingSnapshot>;
    let masterConfig: Awaited<
      ReturnType<typeof loadMasterPricingConfigFromPrisma>
    >;
    try {
      masterConfig = await loadMasterPricingConfigFromPrisma(this.prisma, {
        strict: true,
      });
    } catch (pricingLoadErr) {
      throw new ServiceUnavailableException(
        `Gagal memproses pesanan: konfigurasi harga master tidak dapat dibaca (${pricingLoadErr instanceof Error ? pricingLoadErr.message : String(pricingLoadErr)})`,
      );
    }
    try {
      pricingSnapshot = buildOrderPricingSnapshot(
        dto.packageCode,
        dto.options,
        null,
        masterConfig,
      );
    } catch (pricingErr) {
      throw new BadRequestException(
        `Konfigurasi paket tidak valid: ${pricingErr instanceof Error ? pricingErr.message : String(pricingErr)}`,
      );
    }

    let newEvent: {
      id: string;
      slug: string;
      title: string;
      status: string;
    };
    try {
      newEvent = await this.storeClientDraft(
        draft,
        {
          clientAccountId,
          title: `${draft.title} (Draf Klien #${referenceCode})`,
          // The full notes are on the order.
          description: descriptionLines.join('\n').slice(0, EVENT_TEXT_LENGTH),
          eventDate: parsedDate,
          locationDetails:
            resolvedLocation?.slice(0, EVENT_TEXT_LENGTH) ?? null,
        },
        {
          referenceCode,
          clientAccountId,
          clientName: clientNameClean,
          clientWhatsapp: clientWaClean,
          packageCode: pricingSnapshot.packageCode,
          priceAmount: pricingSnapshot.priceAmount,
          pricingVersion: pricingSnapshot.pricingVersion,
          options: pricingSnapshot.options as unknown as Prisma.InputJsonValue,
          status: 'DRAFT',
          notes: clientNotesClean || null,
        },
      );
    } catch (txErr) {
      if (txErr instanceof BadRequestException) {
        throw txErr;
      }
      this.logger.error(
        `Failed to create atomic public draft event+order (${referenceCode}): ${txErr instanceof Error ? txErr.message : String(txErr)}`,
      );
      throw new BadRequestException(
        `Gagal menyimpan draf dan pesanan ke server: ${txErr instanceof Error ? txErr.message : 'Terjadi kesalahan transaksi database.'}`,
      );
    }

    const { savedPhotosCount, droppedPhotosCount } = await this.saveDraftPhotos(
      newEvent.id,
      template,
      dto.photos,
    );

    return {
      id: newEvent.id,
      referenceCode,
      slug: newEvent.slug,
      title: newEvent.title,
      themeCode: template.themeCode,
      templateName: template.name,
      status: newEvent.status,
      savedPhotosCount,
      droppedPhotosCount,
    };
  }
}
