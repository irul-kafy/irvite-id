import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from 'database';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  CLIENT_ACTOR,
  eventScope,
  isOnTrial,
  isReadOnly,
  TRIAL_MEDIA_LIMITS,
} from '../events/event-access';
import { EVENT_STATUS } from '../events/event-status';

/** Why the design of an event cannot be edited in the studio. */
export type DesignLock = 'ARCHIVED' | 'CODED_TEMPLATE' | 'EXPIRED';

const LOCK_MESSAGES: Record<DesignLock, string> = {
  ARCHIVED: 'Acara ini diarsipkan. Pulihkan dulu untuk mengedit desainnya.',
  CODED_TEMPLATE: 'Template ini tidak bisa diedit di studio.',
  EXPIRED: 'Masa aktif undangan sudah habis.',
};

export type DesignActor =
  | { kind: 'staff'; id: string; role: Role }
  | { kind: 'client'; id: string; name: string };

export type DesignActorInput = AuthenticatedUser | DesignActor;

export function toDesignActor(input: DesignActorInput): DesignActor {
  if ('kind' in input) return input;
  return { kind: 'staff', id: input.id, role: input.role };
}

const DESIGN_EVENT_SELECT = {
  id: true,
  status: true,
  eventDate: true,
  activeUntil: true,
  description: true,
  clientAccountId: true,
  templateId: true,
  templateVersionId: true,
  template: { select: { name: true, themeCode: true, renderer: true } },
  order: { select: { status: true } },
} as const;

export type DesignEvent = Prisma.EventGetPayload<{
  select: typeof DESIGN_EVENT_SELECT;
}>;

/** An event of another admin or another client answers like a missing one (404). */
export async function findAccessibleEvent(
  prisma: Pick<Prisma.TransactionClient, 'event'>,
  eventId: string,
  actorInput: DesignActorInput,
): Promise<DesignEvent> {
  const actor = toDesignActor(actorInput);
  const event = await prisma.event.findFirst({
    where: eventScope(
      eventId,
      actor.id,
      actor.kind === 'client' ? CLIENT_ACTOR : actor.role,
    ),
    select: DESIGN_EVENT_SELECT,
  });
  if (!event) throw new NotFoundException('Event not found');
  return event;
}

export function designLock(
  event: DesignEvent,
  actorInput?: DesignActorInput,
): DesignLock | null {
  if (event.status === EVENT_STATUS.ARCHIVED) return 'ARCHIVED';
  const actor = actorInput ? toDesignActor(actorInput) : null;
  if (
    actor?.kind === 'client' &&
    event.eventDate instanceof Date &&
    isReadOnly(event)
  ) {
    return 'EXPIRED';
  }
  // Without a template the event can still have a design of its own.
  return event.template && event.template.renderer !== 'GENERIC'
    ? 'CODED_TEMPLATE'
    : null;
}

export function assertDesignEditable(
  event: DesignEvent,
  actorInput?: DesignActorInput,
): void {
  const lock = designLock(event, actorInput);
  if (lock) {
    throw new ConflictException({
      code: 'DESIGN_LOCKED',
      message: LOCK_MESSAGES[lock],
    });
  }
}

const PHOTO_SLOTS = new Set(['image', 'ornament', 'background']);

/** Enforce trial media limits (30 photos, 1 video, 1 audio) on unactivated client designs. */
export function assertClientTrialDesignAssets(
  event: DesignEvent,
  actorInput: DesignActorInput,
  assets: ReadonlyArray<{ slot: string }>,
): void {
  const actor = toDesignActor(actorInput);
  if (actor.kind !== 'client' || !isOnTrial(event, event.order)) return;
  let photos = 0;
  let videos = 0;
  let audios = 0;
  for (const { slot } of assets) {
    if (PHOTO_SLOTS.has(slot)) photos++;
    else if (slot === 'video') videos++;
    else if (slot === 'music') audios++;
  }
  if (photos > TRIAL_MEDIA_LIMITS.PHOTO) {
    throw new BadRequestException(
      `Undangan belum aktif maksimal ${TRIAL_MEDIA_LIMITS.PHOTO} foto.`,
    );
  }
  if (videos > TRIAL_MEDIA_LIMITS.VIDEO) {
    throw new BadRequestException(
      `Undangan belum aktif maksimal ${TRIAL_MEDIA_LIMITS.VIDEO} video.`,
    );
  }
  if (audios > TRIAL_MEDIA_LIMITS.AUDIO) {
    throw new BadRequestException(
      `Undangan belum aktif maksimal ${TRIAL_MEDIA_LIMITS.AUDIO} musik.`,
    );
  }
}
