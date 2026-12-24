import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';

/**
 * The e-ticket module is still a prototype (in-memory store, no payment step),
 * so it stays off on every hosted deployment unless ENABLE_TICKETING is set.
 * Local development keeps it on by default.
 */
export function isTicketingEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.ENABLE_TICKETING?.trim().toLowerCase();
  if (raw) return raw === 'true' || raw === '1' || raw === 'yes';
  return env.NODE_ENV !== 'production' && !env.VERCEL;
}

/** Answers 404 for every ticketing route while the module is off. */
@Injectable()
export class TicketingEnabledGuard implements CanActivate {
  canActivate(): boolean {
    if (!isTicketingEnabled()) {
      throw new NotFoundException('Layanan tiket belum tersedia.');
    }
    return true;
  }
}
