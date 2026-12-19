import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../database/prisma.service';
import { ClientAuthService } from './client-auth.service';

const CLIENT_ID = 'irvite-web.apps.googleusercontent.com';
const ID_TOKEN = 'x'.repeat(40);

type TokenInfo = Record<string, string | undefined>;

const validInfo = (over: TokenInfo = {}): TokenInfo => ({
  sub: 'google-sub-1',
  email: 'Raras@Example.com',
  email_verified: 'true',
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  name: 'Raras',
  ...over,
});

const account = (over: Record<string, unknown> = {}) => ({
  id: 'acc-1',
  name: 'Raras',
  phone: null,
  email: 'raras@example.com',
  googleSub: 'google-sub-1',
  avatarUrl: 'https://lh3.googleusercontent.com/a',
  isActive: true,
  passwordHash: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('ClientAuthService.loginWithGoogle (M1)', () => {
  let prisma: {
    clientAccount: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };
  let config: { get: jest.Mock };
  let service: ClientAuthService;
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  const mockTokenInfo = (info: TokenInfo, ok = true) =>
    fetchMock.mockResolvedValue({ ok, json: () => Promise.resolve(info) });

  beforeEach(() => {
    prisma = {
      clientAccount: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve(account({ id: 'acc-new', ...data })),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve(account(data)),
        ),
      },
    };
    config = {
      get: jest.fn((key: string) =>
        key === 'GOOGLE_CLIENT_ID' ? CLIENT_ID : undefined,
      ),
    };
    const jwt = { sign: jest.fn().mockReturnValue('jwt-token') };
    service = new ClientAuthService(
      prisma as unknown as PrismaService,
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    fetchMock.mockReset();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('fails closed when GOOGLE_CLIENT_ID is not configured', async () => {
    config.get.mockReturnValue(undefined);
    mockTokenInfo(validInfo({ aud: 'any-other-app' }));
    await expect(service.loginWithGoogle({ idToken: ID_TOKEN })).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a token minted for another app (audience mismatch)', async () => {
    mockTokenInfo(validInfo({ aud: 'evil-app.apps.googleusercontent.com' }));
    await expect(service.loginWithGoogle({ idToken: ID_TOKEN })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prisma.clientAccount.create).not.toHaveBeenCalled();
  });

  it('rejects a token from an unexpected issuer', async () => {
    mockTokenInfo(validInfo({ iss: 'https://evil.example.com' }));
    await expect(service.loginWithGoogle({ idToken: ID_TOKEN })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an unverified Google email and never links by email', async () => {
    mockTokenInfo(validInfo({ email_verified: 'false' }));
    prisma.clientAccount.findFirst.mockResolvedValue(
      account({ googleSub: null }),
    );
    await expect(service.loginWithGoogle({ idToken: ID_TOKEN })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prisma.clientAccount.update).not.toHaveBeenCalled();
  });

  it('does not take over an account already bound to a different Google sub', async () => {
    mockTokenInfo(validInfo({ sub: 'attacker-sub' }));
    prisma.clientAccount.findFirst.mockImplementation(
      ({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          where.email === 'raras@example.com'
            ? account({ googleSub: 'google-sub-1' })
            : null,
        ),
    );
    await expect(service.loginWithGoogle({ idToken: ID_TOKEN })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('links an existing password account by verified email', async () => {
    mockTokenInfo(validInfo());
    prisma.clientAccount.findFirst.mockImplementation(
      ({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          where.email === 'raras@example.com'
            ? account({ googleSub: null, avatarUrl: null })
            : null,
        ),
    );
    const res = await service.loginWithGoogle({ idToken: ID_TOKEN });
    expect(res.accessToken).toBe('jwt-token');
    expect(prisma.clientAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ googleSub: 'google-sub-1' }),
      }),
    );
  });

  it('creates a new account for a verified first-time Google user', async () => {
    mockTokenInfo(validInfo({ iss: 'accounts.google.com' }));
    const res = await service.loginWithGoogle({ idToken: ID_TOKEN });
    expect(res.accessToken).toBe('jwt-token');
    expect(prisma.clientAccount.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'raras@example.com',
          googleSub: 'google-sub-1',
        }),
      }),
    );
  });
});
