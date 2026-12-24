import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  isTicketingEnabled,
  TicketingEnabledGuard,
} from './ticketing-enabled.guard';
import { TicketingController } from './ticketing.controller';
import { TicketingService } from './ticketing.service';

describe('isTicketingEnabled', () => {
  it('is off on hosted deployments by default', () => {
    expect(isTicketingEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(isTicketingEnabled({ VERCEL: '1' })).toBe(false);
    expect(
      isTicketingEnabled({ NODE_ENV: 'production', ENABLE_TICKETING: '  ' }),
    ).toBe(false);
  });

  it('is on in local development by default', () => {
    expect(isTicketingEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isTicketingEnabled({})).toBe(true);
  });

  it.each(['true', '1', 'yes', ' TRUE '])('honours %p', (value) => {
    expect(
      isTicketingEnabled({ NODE_ENV: 'production', ENABLE_TICKETING: value }),
    ).toBe(true);
  });

  it.each(['false', '0', 'no', 'on?'])('treats %p as off', (value) => {
    expect(isTicketingEnabled({ ENABLE_TICKETING: value })).toBe(false);
  });
});

describe('TicketingController behind the guard', () => {
  let app: INestApplication;
  const original = process.env.ENABLE_TICKETING;
  const service = {
    listPublicEvents: jest.fn(() => ({ items: [] })),
    getPublicEventBySlug: jest.fn(() => ({})),
    checkoutTicket: jest.fn(() => ({})),
    getTicketOrOrderByCode: jest.fn(() => ({})),
    correctTypoEmail: jest.fn(() => ({})),
    getTicketingSummary: jest.fn(() => ({ recentOrders: [] })),
    createTicketingEvent: jest.fn(() => ({})),
    checkInTicket: jest.fn(() => ({})),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TicketingController],
      providers: [
        TicketingEnabledGuard,
        { provide: TicketingService, useValue: service },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    if (original === undefined) delete process.env.ENABLE_TICKETING;
    else process.env.ENABLE_TICKETING = original;
  });

  beforeEach(() => jest.clearAllMocks());

  const routes: Array<['get' | 'post', string]> = [
    ['get', '/ticketing/summary'],
    ['get', '/api/v1/ticketing/summary'],
    ['get', '/ticketing/events'],
    ['get', '/ticketing/public/events'],
    ['get', '/ticketing/events/some-slug'],
    ['get', '/ticketing/orders/ABC'],
    ['get', '/ticketing/public/tickets/ABC'],
    ['post', '/ticketing/orders/checkout'],
    ['post', '/ticketing/public/checkout'],
    ['post', '/ticketing/cs/correct-email'],
    ['post', '/ticketing/public/cs/correct-email'],
    ['post', '/ticketing/events'],
    ['post', '/ticketing/check-in'],
  ];

  it.each(routes)('%s %s is 404 while off', async (method, path) => {
    process.env.ENABLE_TICKETING = 'false';
    await request(app.getHttpServer())[method](path).expect(404);
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled();
  });

  it('still works when switched on', async () => {
    process.env.ENABLE_TICKETING = 'true';
    await request(app.getHttpServer()).get('/ticketing/summary').expect(200);
    expect(service.getTicketingSummary).toHaveBeenCalledTimes(1);
  });
});
