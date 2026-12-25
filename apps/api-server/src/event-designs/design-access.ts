import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from 'database';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { EVENT_STATUS } from '../events/event-status';

/** Why the design of an event cannot be edited in the studio. */
export type DesignLock = 'ARCHIVED' | 'CODED_TEMPLATE';

const LOCK_MESSAGES: Record<DesignLock, string> = {
  ARCHIVED: 'Acara ini diarsipkan. Pulihkan dulu untuk mengedit desainnya.',
  CODED_TEMPLATE: 'Template ini tidak bisa diedit di studio.',
};

const DESIGN_EVENT_SELECT = {
  id: true,
  status: true,
  templateId: true,
  templateVersionId: true,
  template: { select: { name: true, themeCode: true, renderer: true } },
} as const;

export type DesignEvent = Prisma.EventGetPayload<{
  select: typeof DESIGN_EVENT_SELECT;
}>;

/** An event of another admin answers like a missing one. */
export async function findAccessibleEvent(
  prisma: Pick<Prisma.TransactionClient, 'event'>,
  eventId: string,
  user: AuthenticatedUser,
): Promise<DesignEvent> {
  const event = await prisma.event.findFirst({
    where:
      user.role === Role.SUPER_ADMIN
        ? { id: eventId }
        : { id: eventId, userId: user.id },
    select: DESIGN_EVENT_SELECT,
  });
  if (!event) throw new NotFoundException('Event not found');
  return event;
}

export function designLock(event: DesignEvent): DesignLock | null {
  if (event.status === EVENT_STATUS.ARCHIVED) return 'ARCHIVED';
  // Without a template the event can still have a design of its own.
  return event.template && event.template.renderer !== 'GENERIC'
    ? 'CODED_TEMPLATE'
    : null;
}

export function assertDesignEditable(event: DesignEvent): void {
  const lock = designLock(event);
  if (lock) {
    throw new ConflictException({
      code: 'DESIGN_LOCKED',
      message: LOCK_MESSAGES[lock],
    });
  }
}
