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

describe('the account an order belongs to', () => {
  const findUnique = jest.fn();
  const verifyAsync = jest.fn();
  const service = new ClientAuthService(
    { clientAccount: { findUnique } } as never,
    { verifyAsync } as never,
    {} as never,
  );
  const account = {
    id: 'client-1',
    name: 'Ratna',
    phone: '6280000000000',
    email: null,
    avatarUrl: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isActive: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    verifyAsync.mockResolvedValue({ sub: 'client-1', type: 'CLIENT' });
    findUnique.mockResolvedValue(account);
  });

  it('is the signed-in client', async () => {
    await expect(service.findActiveClientId('token')).resolves.toBe('client-1');
  });

  it('is nobody without a token', async () => {
    await expect(service.findActiveClientId(undefined)).resolves.toBeNull();
    expect(verifyAsync).not.toHaveBeenCalled();
  });

  it('is nobody when the token is broken or expired', async () => {
    verifyAsync.mockRejectedValue(new Error('jwt expired'));
    await expect(service.findActiveClientId('token')).resolves.toBeNull();
  });

  it('is nobody for a staff token', async () => {
    verifyAsync.mockResolvedValue({ sub: 'user-1', role: 'ADMIN' });
    await expect(service.findActiveClientId('token')).resolves.toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('is nobody when the account is switched off', async () => {
    findUnique.mockResolvedValue({ ...account, isActive: false });
    await expect(service.findActiveClientId('token')).resolves.toBeNull();
  });

  // Ordering must keep working even when the account lookup itself breaks.
  it('is nobody when the account cannot be read', async () => {
    findUnique.mockRejectedValue(new Error('database down'));
    await expect(service.findActiveClientId('token')).resolves.toBeNull();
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
