import { Prisma } from 'database';

/**
 * Transaction options for writes that hold the per-event row lock.
 * Interactive transactions default to a 5 s timeout, which is too short for a
 * 200 row chunk on a remote database.
 */
export const GUEST_WRITE_TX_OPTIONS = {
  timeout: 30000,
  maxWait: 5000,
} as const;

/**
 * Takes a row lock on the event for the rest of the transaction. Every event has
 * that row, also one that has no order yet.
 *
 * The package guest quota is "count the guests, then insert". Two concurrent
 * writers (manual add plus an import, or two imports) could both read the same
 * count and both insert. Locking the event row first serialises them. The
 * recount that follows must use `countQuotaGuestsLocked`, not
 * `tx.guest.count`, to see the other writer's committed rows.
 *
 * The table name comes from `Event` in schema.prisma (`@@map("events")`).
 * Nothing here is user controlled; the event id is passed as a bound parameter.
 */
export async function lockEventRow(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
}

/**
 * Counts the guests that use the package quota (no walk-ins, no crew), reading
 * the latest committed rows. Call it after `lockEventRow`.
 *
 * TiDB (production) takes a transaction's snapshot at BEGIN, so a plain SELECT
 * after waiting for the event lock still misses the guests the previous lock
 * holder committed. A FOR UPDATE read returns the latest committed rows on both
 * TiDB and MySQL. The rows are counted here because TiDB documents that
 * behaviour for row reads and says nothing about `COUNT(*) ... FOR UPDATE`.
 *
 * Same condition as the Prisma filter
 * `{ eventId, isWalkIn: false, category: { not: 'CREW_VENDOR' } }`.
 */
export async function countQuotaGuestsLocked(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<number> {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM guests WHERE event_id = ${eventId} AND is_walk_in = false AND category <> 'CREW_VENDOR' FOR UPDATE`;
  return rows.length;
}
