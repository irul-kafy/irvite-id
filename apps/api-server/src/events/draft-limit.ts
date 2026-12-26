import { BadRequestException } from '@nestjs/common';
import type { Prisma } from 'database';

/** Invitations of their own making a client may keep before one is paid or cancelled. */
export const MAX_INACTIVE_EVENTS = 5;

/**
 * Call it inside the transaction that adds the invitation. The account row is
 * locked first, so two orders at once cannot both take the last place. The count
 * is a locking read because TiDB's plain reads use the snapshot from BEGIN.
 */
export async function assertDraftLimit(
  tx: Prisma.TransactionClient,
  clientAccountId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM client_accounts WHERE id = ${clientAccountId} FOR UPDATE`;
  const inactive = await tx.$queryRaw<
    unknown[]
  >`SELECT e.id FROM events e LEFT JOIN orders o ON o.event_id = e.id WHERE e.client_account_id = ${clientAccountId} AND e.status = 'DRAFT' AND e.description LIKE '[PENGAJUAN KLIEN%' AND (o.id IS NULL OR o.status IN ('DRAFT', 'AWAITING_PAYMENT')) FOR UPDATE`;
  if (inactive.length >= MAX_INACTIVE_EVENTS) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'DRAFT_LIMIT',
      message: `Akun Anda sudah punya ${MAX_INACTIVE_EVENTS} undangan yang belum aktif. Aktifkan atau batalkan salah satunya dulu lewat admin.`,
    });
  }
}
