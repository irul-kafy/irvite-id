import { Injectable } from '@nestjs/common';
import { InvitationStatus } from 'database';
import { PrismaService } from '../database/prisma.service';
import {
  contentTemplateOf,
  hasDesignDraft,
  isDesignLive,
} from '../event-designs/own-design';
import {
  CLIENT_ACTOR,
  eventScope,
  isActivated,
  isOnTrial,
  isReadOnly,
  resolveEventGuestLimit,
  TRIAL_MEDIA_LIMITS,
} from '../events/event-access';
import { unusedMediaOf } from '../media/platform-slots';
import { resolveTemplateDefinition } from '../templates/definitions';
import { whatActivationNeeds } from './activation-readiness';
import { clientEventTitle } from './client-event-title';
import { managePath, ORDER_FIELDS } from './client-events.service';
import { contentGroupsOf } from './content-groups';
import { asContent, notFound, ownerMediaSrc } from '../events/owned-event';

const isFilled = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '';

/** Everything the portal pages of one invitation show. */
@Injectable()
export class ClientEventPortalService {
  constructor(private readonly prisma: PrismaService) {}

  async get(clientId: string, eventId: string) {
    const event = await this.prisma.event.findFirst({
      where: eventScope(eventId, clientId, CLIENT_ACTOR),
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        description: true,
        clientAccountId: true,
        eventDate: true,
        activeUntil: true,
        locationDetails: true,
        templateId: true,
        content: true,
        familyScannerEnabled: true,
        template: {
          select: {
            name: true,
            themeCode: true,
            renderer: true,
            previewImageUrl: true,
          },
        },
        order: { select: { ...ORDER_FIELDS, options: true } },
      },
    });
    if (!event) throw notFound();

    const [client, media, stats, designLive, designDraft, contentTemplate] =
      await Promise.all([
        this.prisma.clientAccount.findUnique({
          where: { id: clientId },
          select: { name: true, phone: true },
        }),
        this.prisma.media.findMany({
          where: { eventId },
          select: { id: true, slot: true, type: true, order: true },
          orderBy: [
            { slot: 'asc' },
            { order: 'asc' },
            { createdAt: 'asc' },
            { id: 'asc' },
          ],
        }),
        this.countAnswers(eventId),
        isDesignLive(this.prisma, event),
        hasDesignDraft(this.prisma, eventId),
        contentTemplateOf(this.prisma, event),
      ]);
    const definition = resolveTemplateDefinition(contentTemplate);
    const stored = asContent(event.content);
    // Only what the design knows: the rest is internal.
    const content = Object.fromEntries(
      (definition?.contentFields ?? []).flatMap(({ key }) =>
        stored[key] === undefined ? [] : [[key, stored[key]]],
      ),
    );
    const activated = isActivated(event);
    const readOnly = isReadOnly(event);

    return {
      id: event.id,
      title: clientEventTitle(event.title),
      slug: event.slug,
      status: event.status,
      isLive: event.status === 'PUBLISHED' && !readOnly,
      isActivated: activated,
      readOnly,
      eventDate: event.eventDate,
      activeUntil: event.activeUntil,
      locationDetails: event.locationDetails,
      template: event.template && {
        id: event.templateId,
        name: event.template.name,
        themeCode: event.template.themeCode,
        previewImageUrl: event.template.previewImageUrl ?? null,
      },
      canOpenStudio:
        !readOnly && (!event.template || event.template.renderer === 'GENERIC'),
      familyScannerEnabled: Boolean(event.familyScannerEnabled),
      designLive,
      hasDesignDraft: designDraft,
      order: event.order && {
        referenceCode: event.order.referenceCode,
        packageCode: event.order.packageCode,
        priceAmount: event.order.priceAmount,
        status: event.order.status,
        createdAt: event.order.createdAt,
      },
      content,
      groups: contentGroupsOf(definition),
      media: media.map((file) => ({
        ...file,
        src: ownerMediaSrc(event.id, file.id),
      })),
      unusedMedia: unusedMediaOf(media, definition).map((file) => file.id),
      stats,
      checklist: {
        mempelai:
          isFilled(content.partnerOneFullName) &&
          isFilled(content.partnerTwoFullName),
        acara:
          Array.isArray(content.ceremonies) && content.ceremonies.length > 0,
        desain: designLive,
        tamu: stats.guests > 0,
        aktivasi: activated,
      },
      activationNeeds: activated
        ? null
        : whatActivationNeeds({
            designLive,
            hasDesignDraft: designDraft,
            content,
            eventDate: event.eventDate,
          }),
      limits: {
        guests: resolveEventGuestLimit(event, event.order),
        media: isOnTrial(event, event.order) ? TRIAL_MEDIA_LIMITS : null,
      },
      managePath: managePath(event.id, event.content),
      client,
    };
  }

  /** Walk-ins never had an invitation to answer, so they only count as present. */
  private async countAnswers(eventId: string) {
    const invitedPersonal = {
      eventId,
      guest: { isWalkIn: false, kind: { not: 'GROUP' } },
    };
    const [
      personalYes,
      personalNo,
      attended,
      guests,
      groupGuestsCount,
      groupMembers,
      wishes,
      giftNotes,
    ] = await Promise.all([
      this.prisma.invitation.count({
        where: { ...invitedPersonal, status: InvitationStatus.RSVP_YES },
      }),
      this.prisma.invitation.count({
        where: { ...invitedPersonal, status: InvitationStatus.RSVP_NO },
      }),
      this.prisma.invitation.count({
        where: { eventId, attendances: { some: {} } },
      }),
      this.prisma.guest.count({ where: { eventId, isWalkIn: false } }),
      this.prisma.guest.count({
        where: { eventId, isWalkIn: false, kind: 'GROUP' },
      }),
      this.prisma.guestGroupMember
        ? this.prisma.guestGroupMember
            .findMany({
              where: { eventId, guest: { isWalkIn: false, kind: 'GROUP' } },
              select: { response: true },
            })
            .catch(() => [] as Array<{ response: string }>)
        : Promise.resolve([] as Array<{ response: string }>),
      this.prisma.wish.count({ where: { eventId, hiddenAt: null } }),
      this.prisma.giftNote
        ? this.prisma.giftNote.count({ where: { eventId } }).catch(() => 0)
        : Promise.resolve(0),
    ]);
    let groupYes = 0;
    let groupNo = 0;
    for (const member of groupMembers) {
      if (member.response === 'YES') groupYes += 1;
      else if (member.response === 'NO') groupNo += 1;
    }
    const personalGuests = Math.max(0, guests - groupGuestsCount);
    return {
      guests,
      yes: personalYes + groupYes,
      no: personalNo + groupNo,
      unanswered: Math.max(0, personalGuests - personalYes - personalNo),
      wishes,
      attended,
      giftNotes,
    };
  }
}
