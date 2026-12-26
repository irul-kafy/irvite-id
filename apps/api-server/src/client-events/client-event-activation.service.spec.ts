import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { createDefaultMasterPricingConfig } from 'pricing';
import * as packages from '../orders/packages';
import { ClientEventActivationService } from './client-event-activation.service';

type Data = Record<string, unknown>;

describe('a client asking to activate an invitation', () => {
  const client = { id: 'client-1', name: 'Rina' };
  let event: Data;
  let order: Data | null;
  const create = jest.fn();
  const update = jest.fn();
  const eventUpdate = jest.fn();
  const record = jest.fn();
  const db = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    order: { create, update },
    event: { update: eventUpdate },
    eventDesignVersion: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const service = new ClientEventActivationService(
    db as never,
    { record } as never,
  );
  const ask = (over: Data = {}) =>
    service.activate(client, 'ev-1', {
      packageCode: 'SIGNATURE',
      clientWhatsapp: '0812-3456-7890',
      ...over,
    });
  const expected = packages.buildOrderPricingSnapshot(
    'SIGNATURE',
    undefined,
    null,
    createDefaultMasterPricingConfig(),
  );

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(packages, 'loadMasterPricingConfigFromPrisma')
      .mockResolvedValue(createDefaultMasterPricingConfig());
    order = null;
    event = {
      id: 'ev-1',
      title: 'Pernikahan Rina & Bagas',
      status: 'DRAFT',
      description: '[PENGAJUAN KLIEN]',
      template_id: 't1',
      event_date: new Date(Date.now() + 1e9),
      active_until: null,
      content: '{"partnerOneName":"Rina","partnerTwoName":"Bagas"}',
    };
    db.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
      run(db),
    );
    db.$queryRaw.mockImplementation((sql: TemplateStringsArray) =>
      Promise.resolve(
        sql.join('').includes('FROM events') ? [event] : order ? [order] : [],
      ),
    );
    const store = ({ data }: { data: Data }) => {
      order = {
        ...order,
        id: 'o-1',
        status: data.status,
        reference_code: data.referenceCode ?? order?.reference_code,
        package_code: data.packageCode,
        price_amount: data.priceAmount,
      };
      return Promise.resolve({
        referenceCode: order.reference_code,
        packageCode: data.packageCode,
        priceAmount: data.priceAmount,
        status: data.status,
      });
    };
    create.mockImplementation(store);
    update.mockImplementation(store);
  });

  it('gets an order at the price the server calculates', async () => {
    await expect(ask({ priceAmount: 1 })).resolves.toEqual({
      referenceCode: expect.stringMatching(/^IRV-[0-9A-F]{6}$/) as string,
      packageCode: 'SIGNATURE',
      priceAmount: expected.priceAmount,
      status: 'AWAITING_PAYMENT',
    });
    expect(expected.priceAmount).toBeGreaterThan(0);
    expect((create.mock.calls[0] as [{ data: Data }])[0].data).toMatchObject({
      eventId: 'ev-1',
      clientAccountId: 'client-1',
      clientName: 'Rina',
      clientWhatsapp: '6281234567890',
      options: expected.options,
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CLIENT_EVENT_ACTIVATION' }),
    );
  });

  it('pressed twice stays one order', async () => {
    const first = await ask();
    await expect(ask({ packageCode: 'MAJESTIC' })).resolves.toEqual(first);
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledTimes(1);
  });

  it.each(['DRAFT', 'AWAITING_PAYMENT', 'PAID', 'LIVE'])(
    'keeps the price the admin set on a %s order',
    async (status) => {
      order = {
        id: 'o-1',
        status,
        reference_code: 'IRV-AAAAAA',
        package_code: 'SIGNATURE',
        price_amount: 1000,
      };
      await expect(ask({ packageCode: 'MAJESTIC' })).resolves.toEqual({
        referenceCode: 'IRV-AAAAAA',
        packageCode: 'SIGNATURE',
        priceAmount: 1000,
        status,
      });
      expect(update).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['CANCELLED', 'MAJESTIC'],
    ['DRAFT', 'UNSELECTED'],
  ])('uses a %s %s order again', async (status, packageCode) => {
    order = {
      id: 'o-1',
      status,
      reference_code: 'IRV-AAAAAA',
      package_code: packageCode,
      price_amount: 1000,
    };
    await expect(ask()).resolves.toMatchObject({
      referenceCode: 'IRV-AAAAAA',
      priceAmount: expected.priceAmount,
      status: 'AWAITING_PAYMENT',
    });
    expect((update.mock.calls[0] as [{ data: Data }])[0].data).toMatchObject({
      paidAt: null,
    });
    // The period of the old package must not carry over to the new one.
    expect(eventUpdate).toHaveBeenCalledWith({
      where: { id: 'ev-1' },
      data: { activeUntil: null },
    });
    expect(create).not.toHaveBeenCalled();
  });

  const refusal = async (over: Data = {}) => {
    const error = (await ask(over).catch((e: unknown) => e)) as HttpException;
    expect(create).not.toHaveBeenCalled();
    return [
      error.getStatus(),
      (error.getResponse() as { code?: string }).code,
    ] as const;
  };

  it('has to be ready first', async () => {
    event.event_date = new Date(Date.now() - 2 * 86_400_000);
    expect(await refusal()).toEqual([409, 'NOT_READY']);
    event.event_date = new Date(Date.now() + 1e9);
    event.template_id = null;
    expect(await refusal()).toEqual([409, 'NOT_READY']);
  });

  it('needs a phone number that can be called', async () => {
    expect((await refusal({ clientWhatsapp: 'abc' }))[0]).toBe(400);
  });

  it('is only for the owner', async () => {
    db.$queryRaw.mockResolvedValue([]);
    expect((await refusal())[0]).toBe(404);
  });

  it('waits when the price list cannot be read', async () => {
    jest
      .spyOn(packages, 'loadMasterPricingConfigFromPrisma')
      .mockRejectedValue(new Error('db'));
    await expect(ask()).rejects.toThrow(ServiceUnavailableException);
  });
});
