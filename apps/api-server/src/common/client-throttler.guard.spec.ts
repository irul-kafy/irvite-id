import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  INestApplication,
  Injectable,
  Param,
  Post,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerModule, seconds } from '@nestjs/throttler';
import type { Server } from 'http';
import request from 'supertest';
import {
  ClientThrottlerGuard,
  THROTTLERS,
  ThrottleAccount,
  ThrottleClientSession,
  clientAddress,
} from './client-throttler.guard';

@Injectable()
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: { id: string };
    }>();
    const id = req.headers['x-test-user'];
    if (id) req.user = { id };
    return true;
  }
}

@Controller('t')
class LimitedController {
  @Throttle({ default: { limit: 2, ttl: seconds(60) } })
  @ThrottleAccount('email')
  @Post('login')
  login(@Body() body: unknown) {
    return { body };
  }

  @Throttle({ default: { limit: 2, ttl: seconds(60) } })
  @Get('invitation/:uniqueCode')
  invitation(@Param('uniqueCode') code: string) {
    return { code };
  }

  @Throttle({ default: { limit: 2, ttl: seconds(60) } })
  @Get('staff')
  staff() {
    return {};
  }

  @Throttle({ default: { limit: 2, ttl: seconds(60) } })
  @ThrottleClientSession()
  @Get('client')
  client() {
    return {};
  }

  @Throttle({ default: { limit: 2, ttl: seconds(60) } })
  @Get('plain')
  plain() {
    return {};
  }
}

describe('clientAddress', () => {
  const headers = {
    'x-vercel-forwarded-for': '203.0.113.7, 10.0.0.1',
    'x-real-ip': '203.0.113.8',
  };
  it('reads the platform header on Vercel', () => {
    expect(clientAddress({ ip: '127.0.0.1', headers }, { VERCEL: '1' })).toBe(
      '203.0.113.7',
    );
    expect(
      clientAddress(
        { ip: '127.0.0.1', headers: { 'x-real-ip': '203.0.113.8' } },
        { VERCEL: '1' },
      ),
    ).toBe('203.0.113.8');
  });
  it('ignores forgeable headers elsewhere', () => {
    expect(clientAddress({ ip: '127.0.0.1', headers }, {})).toBe('127.0.0.1');
  });
  it('falls back to the socket address', () => {
    expect(
      clientAddress({ ip: '127.0.0.1', headers: {} }, { VERCEL: '1' }),
    ).toBe('127.0.0.1');
  });
});

describe('ClientThrottlerGuard', () => {
  let app: INestApplication;
  let server: Server;
  const vercel = process.env.VERCEL;

  beforeEach(async () => {
    process.env.VERCEL = '1';
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(THROTTLERS)],
      controllers: [LimitedController],
      providers: [
        { provide: APP_GUARD, useClass: FakeAuthGuard },
        { provide: APP_GUARD, useClass: ClientThrottlerGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterEach(async () => {
    await app.close();
    if (vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = vercel;
  });

  const login = (body: object, ip = '203.0.113.1') =>
    request(server)
      .post('/t/login')
      .set('x-vercel-forwarded-for', ip)
      .send(body);
  const get = (path: string, headers: Record<string, string> = {}) =>
    request(server).get(path).set(headers);

  it('one locked account does not lock the others', async () => {
    await login({ email: 'a@x.id' }).expect(201);
    await login({ email: ' A@X.id ' }).expect(201);
    await login({ email: 'a@x.id' }).expect(429);
    await login({ email: 'b@x.id' }).expect(201);
  });

  it('tells the visitor in Indonesian to wait, without framework names', async () => {
    await login({ email: 'a@x.id' }).expect(201);
    await login({ email: 'a@x.id' }).expect(201);
    const blocked = await login({ email: 'a@x.id' }).expect(429);
    expect((blocked.body as { message: string }).message).toBe(
      'Terlalu banyak percobaan. Tunggu 1 menit, lalu coba lagi.',
    );
  });

  it('survives a missing or non-string account field', async () => {
    await login({}).expect(201);
    await login({ email: { $gt: '' } }).expect(201);
    await login({ email: ['a'] }).expect(429);
  });

  it('still caps one address trying many accounts', async () => {
    for (let i = 0; i < 60; i += 1) {
      await login({ email: `user${i}@x.id` }).expect(201);
    }
    await login({ email: 'user61@x.id' }).expect(429);
    await login({ email: 'user62@x.id' }, '203.0.113.2').expect(201);
  });

  it('guests of one invitation do not use up another', async () => {
    await get('/t/invitation/AAA').expect(200);
    await get('/t/invitation/AAA').expect(200);
    await get('/t/invitation/AAA').expect(429);
    await get('/t/invitation/BBB').expect(200);
  });

  it('counts signed-in staff per user, not per shared address', async () => {
    const asUser = (id: string) => get('/t/staff', { 'x-test-user': id });
    await asUser('u1').expect(200);
    await asUser('u1').expect(200);
    await asUser('u1').expect(429);
    await asUser('u2').expect(200);
  });

  // Every client request comes from the website's server address.
  it('counts clients per session, from the header or the cookie', async () => {
    const asClient = (token: string) =>
      get('/t/client', { authorization: `Bearer ${token}` });
    await asClient('one').expect(200);
    await asClient('one').expect(200);
    await asClient('one').expect(429);
    await get('/t/client', { cookie: 'irvite_client_token=one' }).expect(429);
    await asClient('two').expect(200);
  });

  it('counts a client route without a session per address', async () => {
    await get('/t/client').expect(200);
    await get('/t/client').expect(200);
    await get('/t/client').expect(429);
  });

  it('counts anonymous callers per real address', async () => {
    const from = (ip: string) => get('/t/plain', { 'x-real-ip': ip });
    await from('203.0.113.1').expect(200);
    await from('203.0.113.1').expect(200);
    await from('203.0.113.1').expect(429);
    await from('203.0.113.2').expect(200);
  });
});
