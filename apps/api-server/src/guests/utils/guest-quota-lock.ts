import { Prisma } from 'database';

/**
 * Transaction options for writes that hold the per-event order row lock.
 * Interactive transactions default to a 5 s timeout, which is too short for a
 * 200 row chunk on a remote database.
 */
export const GUEST_WRITE_TX_OPTIONS = { timeout: 30000, maxWait: 5000 } as const;

/**
 * Takes a row lock on the event's order row for the rest of the transaction.
 *
 * The package guest quota is "count the guests, then insert". Two concurrent
 * writers (manual add plus an import, or two imports) could both read the same
 * count and both insert. Locking the order row first serialises them, so the
 * recount that follows sees the other writer's committed rows.
 *
 * Table and column names come from `Order` in schema.prisma
 * (`@@map("orders")`, `eventId @map("event_id")`). Nothing here is user
 * controlled; the event id is passed as a bound parameter.
 */
export async function lockEventOrderRow(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM orders WHERE event_id = ${eventId} FOR UPDATE`;
}
