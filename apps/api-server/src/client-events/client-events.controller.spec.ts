import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { clientRoutesOf } from '../../test/client-routes';
import { ClientAuthService } from '../client-auth/client-auth.service';
import { ClientEventsController } from './client-events.controller';
import { ClientEventsService } from './client-events.service';

describe('client/events routes', () => {
  let app: INestApplication;
  const list = jest.fn().mockResolvedValue({ events: [], orphanOrders: [] });
  const resolveSession = (token?: string) =>
    token === 'good'
      ? Promise.resolve({ id: 'client-1', name: 'Ratna' })
      : Promise.reject(new UnauthorizedException());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientEventsController],
      providers: [
        { provide: ClientEventsService, useValue: { list } },
        { provide: ClientAuthService, useValue: { resolveSession } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(clientRoutesOf(ClientEventsController))(
    '$method $path needs a session',
    async ({ method, path }) => {
      await request(app.getHttpServer() as App)
        [method.toLowerCase() as 'get'](path)
        .expect(401);
    },
  );

  it('lists the invitations of the signed-in client', async () => {
    await request(app.getHttpServer() as App)
      .get('/api/v1/client/events?clientAccountId=somebody-else')
      .set('Authorization', 'Bearer good')
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect({ events: [], orphanOrders: [] });
    expect(list).toHaveBeenCalledWith('client-1');
  });
});
