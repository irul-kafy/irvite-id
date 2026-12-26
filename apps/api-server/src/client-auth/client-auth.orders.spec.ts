import { ClientAuthService } from './client-auth.service';
import { readClientTokenCookie } from './client-token-cookie';

describe('client token cookie', () => {
  it('reads the client token among other cookies', () => {
    expect(
      readClientTokenCookie(
        'a=1; irvite_client_token=aaa.bbb-c_d.eee; other=2',
      ),
    ).toBe('aaa.bbb-c_d.eee');
  });

  it.each([
    undefined,
    '',
    'a=1',
    'xirvite_client_token=zzz',
    'irvite_client_token=',
  ])('returns nothing for %p', (header) => {
    expect(readClientTokenCookie(header)).toBeUndefined();
  });
});

describe("a client's own orders", () => {
  const findMany = jest.fn();
  const service = new ClientAuthService(
    { order: { findMany } } as never,
    {} as never,
    {} as never,
  );
  const createdAt = new Date('2026-12-24T03:00:00Z');
  const row = {
    referenceCode: 'IRV-AAAAAA',
    packageCode: 'SIGNATURE',
    priceAmount: 499000,
    status: 'DRAFT',
    createdAt,
    event: { title: 'Pernikahan Dimas & Laras (Draf Klien #IRV-AAAAAA)' },
  };

  beforeEach(() => jest.clearAllMocks());

  it('asks only for that client, newest first, without private fields', async () => {
    findMany.mockResolvedValue([]);

    await service.listOrders('client-1');

    expect(findMany).toHaveBeenCalledWith({
      where: { clientAccountId: 'client-1' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        referenceCode: true,
        packageCode: true,
        priceAmount: true,
        status: true,
        createdAt: true,
        event: { select: { title: true } },
      },
    });
  });

  it('shows the event title without the internal draft note', async () => {
    findMany.mockResolvedValue([row]);

    await expect(service.listOrders('client-1')).resolves.toEqual([
      {
        referenceCode: 'IRV-AAAAAA',
        title: 'Pernikahan Dimas & Laras',
        packageCode: 'SIGNATURE',
        priceAmount: 499000,
        status: 'DRAFT',
        createdAt,
      },
    ]);
  });

  it('keeps an order whose event is gone', async () => {
    findMany.mockResolvedValue([{ ...row, event: null }]);

    const [order] = await service.listOrders('client-1');

    expect(order.title).toBeNull();
  });
});
