import { ConflictException } from '@nestjs/common';
import type { Prisma } from 'database';
import type { TemplateRef } from '../templates/definitions';

/** What an event without a template counts as once it has a design of its own. */
export const OWN_DESIGN_TEMPLATE: TemplateRef = {
  themeCode: 'GENERIC',
  renderer: 'GENERIC',
};

type DesignReader = Pick<Prisma.TransactionClient, 'eventDesignVersion'>;

async function hasDesign(
  prisma: DesignReader,
  where: Prisma.EventDesignVersionWhereInput,
): Promise<boolean> {
  const version = await prisma.eventDesignVersion.findFirst({
    where,
    select: { id: true },
  });
  return version !== null;
}

/** The template whose content and photo rules an event follows; null when there is none. */
export async function contentTemplateOf(
  prisma: DesignReader,
  event: { id: string; template?: TemplateRef | null },
): Promise<TemplateRef | null> {
  if (event.template) return event.template;
  return (await hasDesign(prisma, { eventId: event.id }))
    ? OWN_DESIGN_TEMPLATE
    : null;
}

/** Whether the event has a saved draft design (published or not). */
export function hasDesignDraft(
  prisma: DesignReader,
  eventId: string,
): Promise<boolean> {
  return hasDesign(prisma, { eventId, status: 'DRAFT' });
}

/** Whether guests would see a design: every template has one, an own design must be live. */
export async function isDesignLive(
  prisma: DesignReader,
  event: { id: string; templateId: string | null },
): Promise<boolean> {
  return (
    event.templateId !== null ||
    hasDesign(prisma, { eventId: event.id, status: 'PUBLISHED' })
  );
}

/** Guests of an event without a template would get an empty page until its design is live. */
export async function assertEventPublishable(
  prisma: DesignReader,
  event: { id: string; templateId: string | null },
): Promise<void> {
  if (event.templateId !== null) return;
  const eventId = event.id;
  if (
    (await hasDesign(prisma, { eventId, status: 'DRAFT' })) &&
    !(await hasDesign(prisma, { eventId, status: 'PUBLISHED' }))
  ) {
    throw new ConflictException('Tayangkan desain undangan dulu.');
  }
}
