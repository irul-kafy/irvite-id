import { createHash } from 'crypto';
import { ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { ThrottlerGuard, seconds } from '@nestjs/throttler';
import type { ThrottlerOptions } from '@nestjs/throttler';
import type { Request } from 'express';
import { readClientToken } from '../client-auth/client-token-cookie';

const THROTTLE_ACCOUNT_KEY = 'throttleAccountField';
const THROTTLE_CLIENT_KEY = 'throttleClientSession';

/**
 * Marks a login route: attempts are counted per account named in this body field.
 * All logins reach the API through the web apps, so they share a few server
 * addresses. Counting by address alone lets one attacker lock everybody out.
 */
export const ThrottleAccount = (field: string) =>
  SetMetadata(THROTTLE_ACCOUNT_KEY, field);

/**
 * Marks a route of signed-in clients: requests are counted per session, because
 * they all come from the website's server address.
 */
export const ThrottleClientSession = () =>
  SetMetadata(THROTTLE_CLIENT_KEY, true);

/** Route params that name one public resource (an invitation, event or portal). */
const RESOURCE_PARAMS = ['uniqueCode', 'slug', 'eventId'] as const;
const MAX_PART_LENGTH = 191;

const clean = (value: unknown): string | null =>
  typeof value === 'string' && value.trim()
    ? value.trim().toLowerCase().slice(0, MAX_PART_LENGTH)
    : null;

/**
 * Address of the caller. On Vercel the socket belongs to the platform, so req.ip is
 * the same for everybody; the platform sets (and overwrites) these headers itself.
 * Elsewhere they could be forged, so they are ignored.
 */
export function clientAddress(
  req: Pick<Request, 'ip' | 'headers'>,
  env: Record<string, string | undefined> = process.env,
): string {
  if (env.VERCEL) {
    for (const name of ['x-vercel-forwarded-for', 'x-real-ip']) {
      const raw = req.headers[name];
      const first = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0].trim();
      if (first) return first;
    }
  }
  return req.ip ?? 'unknown';
}

/**
 * Rate limit with a fair counter key:
 * - signed-in staff: per user (requires JwtAuthGuard to run first);
 * - login routes: per address and account;
 * - signed-in clients: per session;
 * - public invitation, event and portal routes: per address and resource, so guests
 *   of one wedding never use up the allowance of another;
 * - anything else: per address.
 */
@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
  /** Shown to visitors as is; every limit in this app lasts 60 seconds. */
  protected errorMessage =
    'Terlalu banyak percobaan. Tunggu 1 menit, lalu coba lagi.';

  protected async getTracker(
    req: Record<string, any>,
    context?: ExecutionContext,
  ): Promise<string> {
    const request = req as Request & { user?: { id?: string } };
    if (request.user?.id) return `user:${request.user.id}`;

    const address = await super.getTracker({
      ip: clientAddress(request),
    });

    const field =
      context &&
      this.reflector.get<string | undefined>(
        THROTTLE_ACCOUNT_KEY,
        context.getHandler(),
      );
    if (field) {
      const body = request.body as Record<string, unknown> | undefined;
      return `${address}|account:${clean(body?.[field]) ?? '-'}`;
    }

    if (
      context &&
      this.reflector.get<boolean | undefined>(
        THROTTLE_CLIENT_KEY,
        context.getHandler(),
      )
    ) {
      const token = readClientToken(request.headers);
      if (token) {
        return `client:${createHash('sha256').update(token).digest('hex')}`;
      }
    }

    for (const param of RESOURCE_PARAMS) {
      const value = clean(request.params?.[param]);
      if (value) return `${address}|${param}:${value}`;
    }
    return address;
  }
}

/**
 * Default allowance, plus a wider per-address cap on login routes so trying one
 * password against many accounts is still limited.
 */
export const THROTTLERS: ThrottlerOptions[] = [
  { name: 'default', ttl: seconds(60), limit: 300 },
  {
    name: 'login',
    ttl: seconds(60),
    limit: 60,
    skipIf: (context) =>
      !Reflect.hasMetadata(THROTTLE_ACCOUNT_KEY, context.getHandler()),
    getTracker: (req) => clientAddress(req as Request),
  },
];
