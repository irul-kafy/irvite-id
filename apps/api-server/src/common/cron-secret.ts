import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';

export const MIN_CRON_SECRET_LENGTH = 32;

/** Returns the configured CRON_SECRET, or null when unset or too short. */
export const resolveCronSecret = (
  env: Record<string, string | undefined>,
): string | null => {
  const secret = env.CRON_SECRET?.trim();
  return secret && secret.length >= MIN_CRON_SECRET_LENGTH ? secret : null;
};

const sha256 = (value: string): Buffer =>
  createHash('sha256').update(value, 'utf8').digest();

/** Constant-time string comparison (hashing equalises the lengths). */
export const secretsMatch = (provided: string, expected: string): boolean =>
  timingSafeEqual(sha256(provided), sha256(expected));

export interface CronRequestHeaders {
  authorization?: string;
  'x-cron-secret'?: string;
}

/**
 * Guards public cron endpoints. Fails closed: 503 when CRON_SECRET is not
 * configured (or shorter than 32 chars), 401 when the caller's secret is
 * missing or wrong. There is deliberately no fallback secret.
 */
export function assertCronRequest(
  env: Record<string, string | undefined>,
  headers: CronRequestHeaders,
): void {
  const configured = resolveCronSecret(env);
  if (!configured) {
    throw new ServiceUnavailableException('Cron belum dikonfigurasi.');
  }
  const bearer = headers.authorization?.replace(/^Bearer\s+/i, '').trim();
  const provided = headers['x-cron-secret']?.trim() || bearer;
  if (!provided || !secretsMatch(provided, configured)) {
    throw new UnauthorizedException('Invalid or missing cron secret');
  }
}
