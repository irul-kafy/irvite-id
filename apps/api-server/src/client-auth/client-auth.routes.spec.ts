import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ClientAuthController } from './client-auth.controller';
import { ClientAuthService } from './client-auth.service';
import { ClientPasswordsService } from './client-passwords.service';

// The website calls every client account route under /api/v1, like the other
// controllers. Without that prefix sign-up and sign-in answer 404.
describe('client-auth routes', () => {
  let app: INestApplication;

  const service = {
    register: jest.fn().mockResolvedValue({}),
    login: jest.fn().mockResolvedValue({}),
    loginWithGoogle: jest.fn().mockResolvedValue({}),
    resolveSession: jest.fn().mockResolvedValue({ id: 'client-1' }),
    getProfile: jest.fn().mockResolvedValue({}),
    listDrafts: jest.fn().mockResolvedValue([]),
    saveDraft: jest.fn().mockResolvedValue({}),
    getDraft: jest.fn().mockResolvedValue({}),
    deleteDraft: jest.fn().mockResolvedValue({ deleted: true }),
    listOrders: jest.fn().mockResolvedValue([]),
  };
  const passwords = {
    change: jest.fn().mockResolvedValue({}),
    reset: jest.fn().mockResolvedValue({}),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientAuthController],
      providers: [
        { provide: ClientAuthService, useValue: service },
        { provide: ClientPasswordsService, useValue: passwords },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const routes = [
    ['post', 'register', 201],
    ['post', 'login', 201],
    ['post', 'google', 201],
    ['get', 'me', 200],
    ['get', 'drafts', 200],
    ['post', 'drafts', 201],
    ['get', 'drafts/draft-1', 200],
    ['delete', 'drafts/draft-1', 200],
    ['get', 'orders', 200],
    ['post', 'password', 200],
    ['post', 'password-reset', 200],
  ] as const;

  describe.each(['/api/v1/client-auth', '/client-auth'])('under %s', (base) => {
    it.each(routes)('serves %s %s', async (method, path, status) => {
      await request(app.getHttpServer())
        [method](`${base}/${path}`)
        .send({})
        .expect(status);
    });
  });
});
