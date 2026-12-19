import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { assertCronRequest, MIN_CRON_SECRET_LENGTH } from './cron-secret';
import { ActivityLogsController } from '../activity-logs/activity-logs.controller';
import { OrdersController } from '../orders/orders.controller';
import type { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { OrdersService } from '../orders/orders.service';

const SECRET = 'c'.repeat(MIN_CRON_SECRET_LENGTH);

describe('assertCronRequest (H4)', () => {
  it('requires at least 32 characters', () => {
    expect(MIN_CRON_SECRET_LENGTH).toBe(32);
  });

  it('fails closed with 503 when CRON_SECRET is unset', () => {
    expect(() => assertCronRequest({}, { 'x-cron-secret': SECRET })).toThrow(
      ServiceUnavailableException,
    );
  });

  it('fails closed with 503 when CRON_SECRET is too short', () => {
    expect(() =>
      assertCronRequest({ CRON_SECRET: 'short' }, { 'x-cron-secret': 'short' }),
    ).toThrow(ServiceUnavailableException);
  });

  it('rejects the old hardcoded fallback value', () => {
    expect(() =>
      assertCronRequest({}, { 'x-cron-secret': 'irvite-cron-default-secret' }),
    ).toThrow(ServiceUnavailableException);
  });

  it('rejects a missing or wrong secret with 401', () => {
    const env = { CRON_SECRET: SECRET };
    expect(() => assertCronRequest(env, {})).toThrow(UnauthorizedException);
    expect(() =>
      assertCronRequest(env, { 'x-cron-secret': `${SECRET}x` }),
    ).toThrow(UnauthorizedException);
    expect(() =>
      assertCronRequest(env, { authorization: 'Bearer nope' }),
    ).toThrow(UnauthorizedException);
  });

  it('accepts the header or a bearer token', () => {
    const env = { CRON_SECRET: SECRET };
    expect(() =>
      assertCronRequest(env, { 'x-cron-secret': SECRET }),
    ).not.toThrow();
    expect(() =>
      assertCronRequest(env, { authorization: `Bearer ${SECRET}` }),
    ).not.toThrow();
  });
});

describe('cron controllers use the fail-closed check (H4)', () => {
  const originalSecret = process.env.CRON_SECRET;
  afterEach(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  it('activity-logs cleanup refuses the old default secret when unset', async () => {
    delete process.env.CRON_SECRET;
    const service = { cleanupOldLogs: jest.fn() };
    const controller = new ActivityLogsController(
      service as unknown as ActivityLogsService,
    );
    await expect(
      controller.cleanupOldLogs(undefined, 'irvite-cron-default-secret'),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(service.cleanupOldLogs).not.toHaveBeenCalled();
  });

  it('orders expire-events refuses the old default secret when unset', async () => {
    delete process.env.CRON_SECRET;
    const service = { expireEventsCron: jest.fn() };
    const controller = new OrdersController(service as unknown as OrdersService);
    await expect(
      controller.runExpiryCron(undefined, 'irvite-cron-default-secret'),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(service.expireEventsCron).not.toHaveBeenCalled();
  });

  it('runs the job with a valid secret', async () => {
    process.env.CRON_SECRET = SECRET;
    const service = { expireEventsCron: jest.fn().mockResolvedValue({ ok: 1 }) };
    const controller = new OrdersController(service as unknown as OrdersService);
    await expect(controller.runExpiryCron(`Bearer ${SECRET}`)).resolves.toEqual({
      ok: 1,
    });
  });
});
