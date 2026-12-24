import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ClientAuthService } from '../client-auth/client-auth.service';
import { EventsService } from './events.service';
import { PublicEventsController } from './public-events.controller';

// The order form posts through the website's proxy, which passes the client's
// sign-in cookie along. That cookie is the only thing that may name the account.
describe('POST events/public/draft', () => {
  let app: INestApplication;
  const createPublicDraft = jest.fn().mockResolvedValue({ id: 'ev-1' });
  const findActiveClientId = jest.fn((token?: string) =>
    Promise.resolve(token === 'good' ? 'client-1' : null),
  );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PublicEventsController],
      providers: [
        { provide: EventsService, useValue: { createPublicDraft } },
        { provide: ClientAuthService, useValue: { findActiveClientId } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it.each(['/api/v1/events/public/draft', '/events/public/draft'])(
    'passes the signed-in client to %s',
    async (path) => {
      await request(app.getHttpServer() as App)
        .post(path)
        .set('Cookie', 'theme=dark; irvite_client_token=good')
        .send({ themeCode: 'IVORY_GARDEN' })
        .expect(201);

      expect(createPublicDraft).toHaveBeenCalledWith(
        { themeCode: 'IVORY_GARDEN' },
        'client-1',
      );
    },
  );

  it('takes the order without an account when nobody is signed in', async () => {
    await request(app.getHttpServer() as App)
      .post('/events/public/draft')
      .send({ themeCode: 'IVORY_GARDEN', clientAccountId: 'somebody-else' })
      .expect(201);

    expect(createPublicDraft).toHaveBeenCalledWith(expect.anything(), null);
  });
});
