import type { Prisma } from 'database';
import { Role } from 'database';
import { isPublicInvitationExpired } from '../invitations/public-invitation-expiry';
import { resolveOrderMaxGuests } from '../orders/packages';

/** The owner of an invitation, next to the roles of the team. */
export const CLIENT_ACTOR = 'CLIENT';
export type ActorRole = Role | typeof CLIENT_ACTOR;

/**
 * The one ownership rule: only SUPER_ADMIN opens every event. The team works on
 * events of its own user, a client on invitations of their own account. For a
 * client `actorId` is the client account id.
 */
export function eventScope(
  eventId: string,
  actorId: string,
  role: ActorRole,
): Prisma.EventWhereInput {
  if (role === Role.SUPER_ADMIN) return { id: eventId };
  return role === CLIENT_ACTOR
    ? { id: eventId, clientAccountId: actorId }
    : { id: eventId, userId: actorId };
}

/** Starts the internal note of every invitation a client made. Guests never see it. */
export const CLIENT_NOTE = '[PENGAJUAN KLIEN';
export const CLIENT_DRAFT_NOTE = `${CLIENT_NOTE}]`;

export const isClientMade = (description?: string | null): boolean =>
  description?.startsWith(CLIENT_NOTE) ?? false;

const ACTIVE_ORDER_STATUSES = ['PAID', 'IN_PROGRESS', 'LIVE', 'COMPLETED'];

/** Paid or published: from here on guests may already hold the link. */
export const isActivated = (event: {
  status: string;
  order?: { status?: string } | null;
}): boolean =>
  event.status === 'PUBLISHED' ||
  ACTIVE_ORDER_STATUSES.includes(event.order?.status ?? '');

/** A draft has no active period, so it stays editable after its estimated date. */
export function isReadOnly(
  event: { status: string; eventDate: Date; activeUntil?: Date | null },
  now = new Date(),
): boolean {
  if (event.status === 'ARCHIVED') return true;
  return (
    event.status !== 'DRAFT' &&
    isPublicInvitationExpired(event.eventDate, now, event.activeUntil)
  );
}

/** Guests a client may add before the invitation is paid. */
export const TRIAL_GUEST_LIMIT = 50;
/** Files a client may store before the invitation is paid, by type. */
export const TRIAL_MEDIA_LIMITS = { PHOTO: 30, VIDEO: 1, AUDIO: 1 } as const;

interface LimitedEvent {
  status?: string;
  description?: string | null;
  clientAccountId?: string | null;
}
type LimitedOrder =
  | { status?: string; packageCode?: string | null; options?: unknown }
  | null
  | undefined;

/** Made by a client and not paid yet. The team's own invitations have no trial. */
export const isOnTrial = (event: LimitedEvent, order: LimitedOrder): boolean =>
  Boolean(event.clientAccountId) &&
  isClientMade(event.description) &&
  !isActivated({ status: event.status ?? '', order });

/** The most guests an event may have, or null when nothing limits it. */
export const resolveEventGuestLimit = (
  event: LimitedEvent,
  order: LimitedOrder,
): number | null =>
  isOnTrial(event, order) ? TRIAL_GUEST_LIMIT : resolveOrderMaxGuests(order);
