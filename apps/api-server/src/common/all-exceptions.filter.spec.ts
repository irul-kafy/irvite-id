import {
  ArgumentsHost,
  BadRequestException,
  Controller,
  Get,
  INestApplication,
  Logger,
  MiddlewareConsumer,
  Module,
  NestModule,
  NotFoundException,
  RequestMethod,
  ServiceUnavailableException,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { RequestIdMiddleware } from './request-id.middleware';

function buildHost(reqOverrides: Record<string, unknown> = {}) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const res = {
    status,
    headersSent: false,
    getHeader: jest.fn().mockReturnValue('req-123'),
  };
  const req = {
    method: 'POST',
    originalUrl: '/api/orders/abc?token=SECRET&x=1',
    baseUrl: '',
    route: { path: '/api/orders/:id' },
    requestStartedAt: Date.now() - 25,
    body: { password: 'hunter2' },
    ...reqOverrides,
  };
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return { host, res, req, status, json };
}

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('hides internals of unhandled errors and returns a generic 500', () => {
    const { host, status, json } = buildHost();
    const err = new Error(
      'Invalid `prisma.user.findMany()` invocation: connect ECONNREFUSED db.internal:3306',
    );
    filter.catch(err, host);

    expect(status).toHaveBeenCalledWith(500);
    const body = JSON.stringify(json.mock.calls[0][0]);
    expect(body).not.toContain('prisma');
    expect(body).not.toContain('ECONNREFUSED');
    expect(body).not.toContain('stack');
    expect(json.mock.calls[0][0]).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
  });

  it('keeps HttpException status and object body untouched', () => {
    const { host, status, json } = buildHost();
    filter.catch(
      new BadRequestException({
        message: ['email must be an email'],
        error: 'Bad Request',
        statusCode: 400,
      }),
      host,
    );
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      message: ['email must be an email'],
      error: 'Bad Request',
      statusCode: 400,
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('wraps a string HttpException response like Nest does', () => {
    const { host, status, json } = buildHost();
    filter.catch(new NotFoundException('Order missing'), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json.mock.calls[0][0]).toMatchObject({ message: 'Order missing' });
  });

  it('logs exactly one structured JSON line for a 5xx', () => {
    const { host } = buildHost();
    filter.catch(new Error('boom password=hunter2'), host);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const line = String(errorSpy.mock.calls[0][0]);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      event: 'http_error',
      requestId: 'req-123',
      method: 'POST',
      route: '/api/orders/:id',
      status: 500,
    });
    expect(typeof parsed.durationMs).toBe('number');
    expect(parsed.durationMs as number).toBeGreaterThanOrEqual(0);
    expect(line).not.toContain('SECRET');
    expect(line).not.toContain('hunter2');
    expect(line).not.toContain('?');
  });

  it('logs HttpException 5xx too and keeps its body', () => {
    const { host, status, json } = buildHost();
    filter.catch(
      new ServiceUnavailableException({ status: 'error', message: 'down' }),
      host,
    );
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({ status: 'error', message: 'down' });
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back to the path without query string when no route is matched', () => {
    const { host } = buildHost({ route: undefined });
    filter.catch(new Error('x'), host);
    const parsed = JSON.parse(String(errorSpy.mock.calls[0][0])) as {
      route: string;
    };
    expect(parsed.route).toBe('/api/orders/abc');
  });

  it('does not write a response when headers were already sent', () => {
    const { host, res, status } = buildHost();
    res.headersSent = true;
    filter.catch(new Error('late'), host);
    expect(status).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});

describe('AllExceptionsFilter wired as APP_FILTER with RequestIdMiddleware', () => {
  @Controller('boom')
  class BoomController {
    @Get()
    boom() {
      throw new Error(
        'Invalid `prisma.order.create()` invocation at db.internal',
      );
    }

    @Get('bad')
    bad() {
      throw new BadRequestException('nope');
    }
  }

  @Module({
    controllers: [BoomController],
    providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
  })
  class BoomModule implements NestModule {
    configure(consumer: MiddlewareConsumer) {
      consumer
        .apply(RequestIdMiddleware)
        .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
    }
  }

  let app: INestApplication;
  let errorSpy: jest.SpyInstance;

  beforeAll(async () => {
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [BoomModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  it('returns a generic 500 with the request id and logs the same id', async () => {
    const res = await request(app.getHttpServer())
      .get('/boom?token=SECRET')
      .set('x-request-id', 'trace-42');
    expect(res.status).toBe(500);
    expect(res.headers['x-request-id']).toBe('trace-42');
    expect(res.body).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
    const parsed = JSON.parse(String(errorSpy.mock.calls[0][0])) as Record<
      string,
      unknown
    >;
    expect(parsed).toMatchObject({
      requestId: 'trace-42',
      method: 'GET',
      route: '/boom',
      status: 500,
    });
  });

  it('keeps the standard Nest body for HttpException', async () => {
    const res = await request(app.getHttpServer()).get('/boom/bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      message: 'nope',
      error: 'Bad Request',
      statusCode: 400,
    });
  });
});
