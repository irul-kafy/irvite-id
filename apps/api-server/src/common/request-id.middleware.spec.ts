import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  REQUEST_ID_HEADER,
  RequestIdMiddleware,
  resolveRequestId,
} from './request-id.middleware';
import { MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';

describe('resolveRequestId', () => {
  it('keeps a sane incoming id', () => {
    expect(resolveRequestId('abc-123_DEF.9')).toBe('abc-123_DEF.9');
  });

  it('accepts exactly 64 characters', () => {
    const id = 'a'.repeat(64);
    expect(resolveRequestId(id)).toBe(id);
  });

  it.each([
    ['too long', 'a'.repeat(65)],
    ['spaces', 'abc def'],
    ['CRLF injection', 'abc\r\nSet-Cookie: x=1'],
    ['unicode', 'abc\u00e9'],
    ['empty', ''],
    ['undefined', undefined],
    ['array', ['a', 'b']],
  ])('replaces an unsafe id (%s) with a generated UUID', (_label, value) => {
    const id = resolveRequestId(value as string | string[] | undefined);
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});

@Controller()
class ProbeController {
  @Get()
  root() {
    return 'ok';
  }

  @Get('probe')
  probe() {
    return 'ok';
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}

describe('RequestIdMiddleware (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ProbeModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('echoes a sane incoming x-request-id', async () => {
    const res = await request(app.getHttpServer())
      .get('/probe')
      .set(REQUEST_ID_HEADER, 'client-id-1');
    expect(res.headers[REQUEST_ID_HEADER]).toBe('client-id-1');
  });

  it('generates a UUID when none is sent, including on the root route', async () => {
    const res = await request(app.getHttpServer()).get('/');
    expect(res.headers[REQUEST_ID_HEADER]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('replaces an unsafe incoming id', async () => {
    const res = await request(app.getHttpServer())
      .get('/probe')
      .set(REQUEST_ID_HEADER, 'x'.repeat(100));
    expect(res.headers[REQUEST_ID_HEADER]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
