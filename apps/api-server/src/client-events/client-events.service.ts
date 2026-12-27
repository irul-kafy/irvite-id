import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { isReadOnly } from '../events/event-access';
import { isPublicInvitationExpired } from '../invitations/public-invitation-expiry';
import { clientEventTitle } from './client-event-title';

export const ORDER_FIELDS = {
  referenceCode: true,
  packageCode: true,
  priceAmount: true,
  status: true,
  createdAt: true,
} as const;
const LIST_LIMIT = 100;

/** The existing guest page of an invitation; its key only goes to the owner. */
export function managePath(eventId: string, content: unknown): string | null {
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    return null;
  }
  const { clientKey, clientPortalEnabled } = content as Record<string, unknown>;
  if (clientPortalEnabled === false) return null;
  const key = typeof clientKey === 'string' ? clientKey.trim() : '';
  return key ? `/kelola/${eventId}~${key}` : null;
}

@Injectable()
export class ClientEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(clientId: string) {
    const [events, orphanOrders] = await Promise.all([
      this.prisma.event.findMany({
        where: { clientAccountId: clientId },
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          eventDate: true,
          activeUntil: true,
          content: true,
          template: { select: { name: true, renderer: true } },
          designVersions: { select: { id: true }, take: 1 },
          order: { select: ORDER_FIELDS },
        },
      }),
      // An order outlives its invitation, and the client may still look it up.
      this.prisma.order.findMany({
        where: { clientAccountId: clientId, eventId: null },
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
        select: ORDER_FIELDS,
      }),
    ]);

    const now = new Date();
    return {
      events: events.map(({ content, template, designVersions, ...event }) => {
        const readOnly = isReadOnly(event, now);
        return {
          ...event,
          title: clientEventTitle(event.title),
          isLive:
            event.status === 'PUBLISHED' &&
            !isPublicInvitationExpired(event.eventDate, now, event.activeUntil),
          templateName: template?.name ?? null,
          hasStudioDesign: designVersions.length > 0,
          canOpenStudio:
            !readOnly && (!template || template.renderer === 'GENERIC'),
          managePath: managePath(event.id, content),
        };
      }),
      orphanOrders,
    };
  }
}
