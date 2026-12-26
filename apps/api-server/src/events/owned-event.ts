import { ConflictException, NotFoundException } from '@nestjs/common';
import type { OrderStatus, Prisma } from 'database';
import { isActivated, isReadOnly } from './event-access';

export type Content = Record<string, unknown>;

export interface OwnedOrder {
  id: string;
  status: OrderStatus;
  referenceCode: string;
  packageCode: string;
  priceAmount: number;
}

export interface OwnedEvent {
  id: string;
  title: string;
  status: string;
  description: string | null;
  templateId: string | null;
  eventDate: Date;
  activeUntil: Date | null;
  content: Content;
  order: OwnedOrder | null;
  isActivated: boolean;
}

/** MariaDB hands JSON over as text in raw queries, TiDB as an object. */
export function asContent(value: unknown): Content {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return {};
    }
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? { ...(parsed as Content) }
    : {};
}

/** Where the owner's browser gets a file, also while guests cannot see it yet. */
export const ownerMediaSrc = (eventId: string, mediaId: string) =>
  `/client/events/${eventId}/media/${mediaId}/file`;

/** One answer for "not yours" and "not there", so ids cannot be probed. */
export const notFound = () =>
  new NotFoundException('Undangan tidak ditemukan.');

/**
 * Locks an invitation of this client for the rest of the transaction. Its values
 * come from the locking read itself: on TiDB a plain read inside the transaction
 * would still show the row as it was before waiting for the lock.
 */
export async function lockOwnedEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
  clientId: string,
): Promise<OwnedEvent> {
  const [row] = await tx.$queryRaw<
    {
      id: string;
      title: string;
      status: string;
      description: string | null;
      template_id: string | null;
      event_date: Date;
      active_until: Date | null;
      content: unknown;
    }[]
  >`SELECT id, title, status, description, template_id, event_date, active_until, content FROM events WHERE id = ${eventId} AND client_account_id = ${clientId} FOR UPDATE`;
  if (!row) throw notFound();
  const [order] = await tx.$queryRaw<
    {
      id: string;
      status: OrderStatus;
      reference_code: string;
      package_code: string;
      price_amount: number;
    }[]
  >`SELECT id, status, reference_code, package_code, price_amount FROM orders WHERE event_id = ${eventId} FOR UPDATE`;
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    description: row.description,
    templateId: row.template_id,
    eventDate: row.event_date,
    activeUntil: row.active_until,
    content: asContent(row.content),
    order: order
      ? {
          id: order.id,
          status: order.status,
          referenceCode: order.reference_code,
          packageCode: order.package_code,
          priceAmount: Number(order.price_amount),
        }
      : null,
    isActivated: isActivated({ status: row.status, order }),
  };
}

export function assertWritable(event: {
  status: string;
  eventDate: Date;
  activeUntil: Date | null;
}): void {
  if (!isReadOnly(event)) return;
  throw new ConflictException({
    statusCode: 409,
    code: 'READ_ONLY',
    message:
      'Masa aktif undangan ini sudah berakhir, jadi isinya tidak bisa diubah lagi.',
  });
}
