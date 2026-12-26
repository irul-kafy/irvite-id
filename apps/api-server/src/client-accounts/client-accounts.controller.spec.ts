import {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { clientRoutesOf } from '../../test/client-routes';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ClientPasswordsService } from '../client-auth/client-passwords.service';
import { ClientAccountsController } from './client-accounts.controller';
import { ClientAccountsService } from './client-accounts.service';

class FakeStaffLogin implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string>;
      user?: object;
    }>();
    req.user = { id: 'user-1', role: req.headers['x-role'] };
    return true;
  }
}

describe('client-accounts routes', () => {
  let app: INestApplication;
  const answer = jest.fn().mockResolvedValue({});
  const service = {
    findAll: answer,
    findOne: answer,
    staleDrafts: answer,
    setActive: answer,
    linkEvent: answer,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientAccountsController],
      providers: [
        { provide: ClientAccountsService, useValue: service },
        { provide: ClientPasswordsService, useValue: { createReset: answer } },
        { provide: APP_GUARD, useClass: FakeStaffLogin },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const routes = clientRoutesOf(ClientAccountsController);

  it('has the six routes and none is public', () => {
    expect(routes).toHaveLength(6);
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, ClientAccountsController),
    ).toBeUndefined();
  });

  it.each(routes)(
    '$method $path is only for the super admin',
    async ({ method, path }) => {
      const send = (role: string) =>
        request(app.getHttpServer() as App)
          [method.toLowerCase() as 'get' | 'post' | 'patch' | 'put'](path)
          .set('x-role', role)
          .send({ isActive: true, clientAccountId: null });
      for (const role of ['ADMIN', 'STAFF', 'TEMPLATE_EDITOR']) {
        await send(role).expect(403);
      }
      expect(answer).not.toHaveBeenCalled();
      const { status } = await send('SUPER_ADMIN');
      expect([200, 201]).toContain(status);
      answer.mockClear();
    },
  );
});
