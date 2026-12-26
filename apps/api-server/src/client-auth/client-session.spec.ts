import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { clientRoutesOf } from '../../test/client-routes';
import { EventsService } from '../events/events.service';
import { PublicEventsController } from '../events/public-events.controller';
import { ClientAuthController } from './client-auth.controller';
import { ClientAuthService } from './client-auth.service';
import { ClientPasswordsService } from './client-passwords.service';

const jwt = new JwtService({ secret: 'only-for-this-test' });
const sign = (payload: object) => jwt.sign(payload);
const client = { sub: 'client-1', type: 'CLIENT', name: 'Ratna' };

describe('a client session', () => {
  const findUnique = jest.fn();
  const service = new ClientAuthService(
    { clientAccount: { findUnique } } as never,
    jwt,
    {} as never,
  );
  const account = {
    id: 'client-1',
    name: 'Ratna',
    isActive: true,
    sessionVersion: 0,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue(account);
  });

  it('belongs to the account in the token', async () => {
    await expect(
      service.resolveSession(sign({ ...client, ver: 0 })),
    ).resolves.toEqual({ id: 'client-1', name: 'Ratna' });
  });

  // Clients who were signed in before this version was added stay signed in.
  it('reads a token without a version as the first version', async () => {
    await expect(service.resolveSession(sign(client))).resolves.toMatchObject({
      id: 'client-1',
    });

    findUnique.mockResolvedValue({ ...account, sessionVersion: 1 });
    await expect(service.resolveSession(sign(client))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it.each([
    ['another version', { ...account, sessionVersion: 2 }],
    ['an account that is switched off', { ...account, isActive: false }],
    ['an account that is gone', null],
  ])('ends with %s', async (_, found) => {
    findUnique.mockResolvedValue(found);
    await expect(
      service.resolveSession(sign({ ...client, ver: 1 })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it.each([
    ['no token', undefined],
    ['a broken token', 'aaa.bbb.ccc'],
    ['a staff token', sign({ sub: 'client-1', role: 'SUPER_ADMIN' })],
    ['a token without an owner', sign({ type: 'CLIENT' })],
  ])('does not start with %s', async (_, token) => {
    await expect(service.resolveSession(token)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(findUnique).not.toHaveBeenCalled();
  });

  // A database problem must not look like being signed out.
  it('does not hide a database problem', async () => {
    findUnique.mockRejectedValue(new Error('database down'));
    await expect(service.resolveSession(sign(client))).rejects.toThrow(
      'database down',
    );
  });
});

describe('client routes', () => {
  let app: INestApplication;
  const resolveSession = jest.fn((token?: string) =>
    token === 'good'
      ? Promise.resolve({ id: 'client-1', name: 'Ratna' })
      : Promise.reject(new UnauthorizedException()),
  );
  const answer = jest.fn().mockResolvedValue({});
  const service = {
    resolveSession,
    getProfile: answer,
    listOrders: answer,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientAuthController, PublicEventsController],
      providers: [
        { provide: ClientAuthService, useValue: service },
        { provide: ClientPasswordsService, useValue: {} },
        { provide: EventsService, useValue: {} },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const open = [
    'POST /api/v1/client-auth/register',
    'POST /api/v1/client-auth/login',
    'POST /api/v1/client-auth/google',
    'POST /api/v1/client-auth/password-reset',
  ];
  // Every route of the controller, so a new one cannot be forgotten.
  const guarded = clientRoutesOf(ClientAuthController).filter(
    ({ method, path }) => !open.includes(`${method} ${path}`),
  );

  it('finds the routes to check', () => {
    expect(guarded.length).toBeGreaterThanOrEqual(7);
  });

  it.each([...guarded, { method: 'POST', path: '/events/public/draft' }])(
    '$method $path needs a session',
    async ({ method, path }) => {
      const send = () =>
        request(app.getHttpServer() as App)[
          method.toLowerCase() as 'get' | 'post' | 'delete'
        ](path);
      await send().expect(401);
      await send().set('Authorization', 'Bearer other').expect(401);
      await send().set('Cookie', 'irvite_client_token=other').expect(401);
    },
  );

  it('takes the session from the header, or from the cookie the website passes on', async () => {
    const get = () =>
      request(app.getHttpServer() as App).get('/api/v1/client-auth/orders');
    await get().set('Authorization', 'Bearer good').expect(200);
    await get().set('Cookie', 'a=1; irvite_client_token=good').expect(200);
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenCalledWith('client-1');
  });
});
