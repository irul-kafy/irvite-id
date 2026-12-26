import {
  INestApplication,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { clientRoutesOf } from '../../test/client-routes';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { ClientAuthService } from '../client-auth/client-auth.service';
import { ClientPortalService } from '../client-portal/client-portal.service';
import { ClientEventGuestsController } from './client-event-guests.controller';

const EVENT = '11111111-1111-4111-8111-111111111111';
const GUEST = '22222222-2222-4222-8222-222222222222';
const WISH = '33333333-3333-4333-8333-333333333333';

describe('client/events guest & wish routes', () => {
  let app: INestApplication;
  const client = { id: 'client-1', name: 'Ratna' };
  const record = jest.fn();
  const portalService = {
    getPortalData: jest.fn().mockResolvedValue({ event: { id: EVENT }, guests: [], wishes: [] }),
    addGuest: jest.fn().mockResolvedValue({ id: GUEST, name: 'Budi' }),
    updateGuest: jest.fn().mockResolvedValue({ id: GUEST, name: 'Budi Santoso' }),
    deleteGuest: jest.fn().mockResolvedValue({ success: true, id: GUEST }),
    setGuestWaStatus: jest.fn().mockResolvedValue({ success: true, guestId: GUEST, isWaSent: true }),
    deleteWish: jest.fn().mockResolvedValue({ success: true }),
  };

  const resolveSession = (token?: string) =>
    token === 'good'
      ? Promise.resolve(client)
      : Promise.reject(new UnauthorizedException('Sesi tidak valid'));

  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token = 'good',
  ) =>
    request(app.getHttpServer() as App)
      [method](`/api/v1/client/events${path}`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    const provide = (token: unknown, useValue: unknown) => ({
      provide: token as string,
      useValue,
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientEventGuestsController],
      providers: [
        provide(ClientPortalService, portalService),
        provide(ActivityLogsService, { record }),
        provide(ClientAuthService, { resolveSession }),
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(clientRoutesOf(ClientEventGuestsController))(
    '$method $path needs a client session',
    async ({ method, path }) => {
      await request(app.getHttpServer() as App)
        [method.toLowerCase() as 'get'](path)
        .expect(401);
    },
  );

  it.each(clientRoutesOf(ClientEventGuestsController))(
    '$method $path rejects an admin token',
    async ({ method, path }) => {
      await request(app.getHttpServer() as App)
        [method.toLowerCase() as 'get'](path)
        .set('Authorization', 'Bearer admin-jwt')
        .expect(401);
    },
  );

  it('lists guests for the signed-in owner with no-store', async () => {
    await send('get', `/${EVENT}/guests`)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(portalService.getPortalData).toHaveBeenCalledWith(EVENT, {
      kind: 'client',
      clientId: 'client-1',
    });
  });

  it('creates a guest and records activity', async () => {
    await send('post', `/${EVENT}/guests`)
      .send({ name: 'Budi', maxPax: 2 })
      .expect(201);
    expect(portalService.addGuest).toHaveBeenCalledWith(
      EVENT,
      { kind: 'client', clientId: 'client-1' },
      { name: 'Budi', maxPax: 2 },
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_GUEST_CREATED',
        eventId: EVENT,
      }),
    );
  });

  it('updates a guest and records activity', async () => {
    await send('patch', `/${EVENT}/guests/${GUEST}`)
      .send({ name: 'Budi Santoso' })
      .expect(200);
    expect(portalService.updateGuest).toHaveBeenCalledWith(
      EVENT,
      GUEST,
      { kind: 'client', clientId: 'client-1' },
      { name: 'Budi Santoso' },
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_GUEST_UPDATED',
        eventId: EVENT,
      }),
    );
  });

  it('deletes a guest and records activity', async () => {
    await send('delete', `/${EVENT}/guests/${GUEST}`).expect(200);
    expect(portalService.deleteGuest).toHaveBeenCalledWith(EVENT, GUEST, {
      kind: 'client',
      clientId: 'client-1',
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_GUEST_DELETED',
        eventId: EVENT,
      }),
    );
  });

  it('sets WA status and records activity', async () => {
    await send('post', `/${EVENT}/guests/${GUEST}/wa-status`)
      .send({ isSent: true })
      .expect(201);
    expect(portalService.setGuestWaStatus).toHaveBeenCalledWith(
      EVENT,
      GUEST,
      { kind: 'client', clientId: 'client-1' },
      true,
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_GUEST_WA_STATUS',
        eventId: EVENT,
      }),
    );
  });

  it('deletes a wish and records activity', async () => {
    await send('delete', `/${EVENT}/wishes/${WISH}`).expect(200);
    expect(portalService.deleteWish).toHaveBeenCalledWith(EVENT, WISH, {
      kind: 'client',
      clientId: 'client-1',
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_WISH_DELETED',
        eventId: EVENT,
      }),
    );
  });

  it('returns 404 when the event belongs to another client', async () => {
    portalService.getPortalData.mockRejectedValueOnce(
      new NotFoundException('Event tidak ditemukan'),
    );
    await send('get', `/${EVENT}/guests`).expect(404);
  });

  it('rejects non-UUID ids with 400', async () => {
    await send('get', '/not-a-uuid/guests').expect(400);
    await send('patch', `/${EVENT}/guests/not-a-uuid`)
      .send({ name: 'Budi' })
      .expect(400);
    await send('delete', `/${EVENT}/wishes/not-a-uuid`).expect(400);
  });

  it('rejects non-whitelisted body fields with 400', async () => {
    await send('post', `/${EVENT}/guests`)
      .send({ name: 'Budi', eventId: 'other-event' })
      .expect(400);
    await send('patch', `/${EVENT}/guests/${GUEST}`)
      .send({ name: 'Budi', status: 'PUBLISHED' })
      .expect(400);
  });
});
