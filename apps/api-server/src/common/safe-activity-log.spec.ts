import { Logger } from '@nestjs/common';
import { recordActivitySafely } from './safe-activity-log';

const params = {
  action: 'ORDER_CREATE',
  entityType: 'Order',
  entityId: 'o1',
};

describe('recordActivitySafely', () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('awaits the record call before resolving', async () => {
    let finished = false;
    const service = {
      record: jest.fn().mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        finished = true;
      }),
    };
    await recordActivitySafely(service as never, params);
    expect(finished).toBe(true);
    expect(service.record).toHaveBeenCalledWith(params);
  });

  it('swallows a rejection and warns without leaking the payload', async () => {
    const service = {
      record: jest.fn().mockRejectedValue(new Error('db down')),
    };
    await expect(
      recordActivitySafely(service as never, params),
    ).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0][0])).toContain('ORDER_CREATE');
  });

  it('swallows a synchronous throw', async () => {
    const service = {
      record: jest.fn().mockImplementation(() => {
        throw new Error('sync boom');
      }),
    };
    await expect(
      recordActivitySafely(service as never, params),
    ).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when the service is not provided', async () => {
    await expect(
      recordActivitySafely(undefined, params),
    ).resolves.toBeUndefined();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
