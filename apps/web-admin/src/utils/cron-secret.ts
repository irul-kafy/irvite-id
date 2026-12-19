import { createHash, timingSafeEqual } from 'node:crypto';

export const MIN_CRON_SECRET_LENGTH = 32;

export type CronCheckResult =
  | { ok: true; secret: string }
  | { ok: false; status: 401 | 503 };

const sha256 = (value: string): Buffer =>
  createHash('sha256').update(value, 'utf8').digest();

/**
 * Server-only cron authorization. Fails closed: 503 when CRON_SECRET is unset
 * or shorter than 32 chars, 401 when the caller's secret is missing or wrong.
 * Comparison is constant-time. There is deliberately no fallback secret.
 */
export function checkCronRequest(
  env: Record<string, string | undefined>,
  headers: Headers,
): CronCheckResult {
  const configured = env.CRON_SECRET?.trim();
  if (!configured || configured.length < MIN_CRON_SECRET_LENGTH) {
    return { ok: false, status: 503 };
  }
  const bearer = (headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const provided = (headers.get('x-cron-secret') || '').trim() || bearer;
  if (!provided || !timingSafeEqual(sha256(provided), sha256(configured))) {
    return { ok: false, status: 401 };
  }
  return { ok: true, secret: configured };
}
