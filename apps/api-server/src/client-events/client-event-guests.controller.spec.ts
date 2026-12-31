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
import { AttendanceService } from '../attendance/attendance.service';
import { ClientAuthService } from '../client-auth/client-auth.service';
import { ClientPortalService } from '../client-portal/client-portal.service';
import { CLIENT_ACTOR } from '../events/event-access';
import { GuestsImportService } from '../guests/guests-import.service';
import { GuestsService } from '../guests/guests.service';
import { ClientEventGuestsController } from './client-event-guests.controller';

const EVENT = '11111111-1111-4111-8111-111111111111';
const GUEST = '22222222-2222-4222-8222-222222222222';
const WISH = '33333333-3333-4333-8333-333333333333';

describe('client/events guest & wish routes', () => {
  let app: INestApplication;
  const client = { id: 'client-1', name: 'Ratna' };
  const record = jest.fn();
  const portalService = {
    getPortalData: jest
      .fn()
      .mockResolvedValue({ event: { id: EVENT }, guests: [], wishes: [] }),
    addGuest: jest.fn().mockResolvedValue({ id: GUEST, name: 'Budi' }),
    updateGuest: jest
      .fn()
      .mockResolvedValue({ id: GUEST, name: 'Budi Santoso' }),
    deleteGuest: jest.fn().mockResolvedValue({ success: true, id: GUEST }),
    setGuestWaStatus: jest
      .fn()
      .mockResolvedValue({ success: true, guestId: GUEST, isWaSent: true }),
    deleteWish: jest.fn().mockResolvedValue({ success: true }),
    updateMealOptions: jest
      .fn()
      .mockResolvedValue({ mealOptions: ['Paket Ayam', 'Vegetarian'] }),
    listGiftNotes: jest.fn().mockResolvedValue({
      items: [],
      summary: {
        totalNotes: 0,
        transferAmount: 0,
        cashAmount: 0,
        totalAmount: 0,
        itemCount: 0,
        thankedCount: 0,
      },
    }),
    createGiftNote: jest.fn().mockResolvedValue({
      id: '44444444-4444-4444-8444-444444444444',
      senderName: 'Budi',
      kind: 'TRANSFER',
      amount: 500_000,
      itemName: null,
      notes: null,
      thankedAt: null,
      createdAt: '2026-12-31T00:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z',
    }),
    updateGiftNote: jest.fn().mockResolvedValue({
      id: '44444444-4444-4444-8444-444444444444',
      senderName: 'Budi',
      kind: 'TRANSFER',
      amount: 500_000,
      itemName: null,
      notes: 'Terima kasih',
      thankedAt: '2026-12-31T01:00:00.000Z',
      createdAt: '2026-12-31T00:00:00.000Z',
      updatedAt: '2026-12-31T01:00:00.000Z',
    }),
    deleteGiftNote: jest.fn().mockResolvedValue({
      success: true,
      id: '44444444-4444-4444-8444-444444444444',
    }),
    setWishVisibility: jest.fn().mockResolvedValue({
      id: WISH,
      hidden: true,
      hiddenAt: '2026-12-31T02:00:00.000Z',
    }),
    updateGuestMessageTemplate: jest.fn().mockResolvedValue({
      guestMessageTemplate: 'Halo {nama}',
    }),
    deleteGroupMember: jest.fn().mockResolvedValue({
      success: true,
      id: '55555555-5555-4555-8555-555555555555',
    }),
  };
  const guestsImportService = {
    previewFile: jest
      .fn()
      .mockResolvedValue({ totalRows: 1, validRows: 1, rows: [] }),
    confirmImport: jest
      .fn()
      .mockResolvedValue({ importedCount: 1, failedCount: 0, results: [] }),
    assertEventAccessible: jest.fn().mockResolvedValue({ id: EVENT }),
    getTemplateBuffer: jest
      .fn()
      .mockResolvedValue(Buffer.from('xlsx-template')),
  };
  const guestsService = {
    exportGuests: jest.fn().mockResolvedValue({
      buffer: Buffer.from('xlsx-export'),
      filename: 'data_tamu.xlsx',
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  };
  const attendanceService = {
    getClientLiveAttendance: jest.fn().mockResolvedValue({
      event: { id: EVENT },
      summary: { totalGuests: 2, checkedInGuests: 1 },
      categories: [],
      recentCheckIns: [],
      guests: [],
    }),
    resolveForClient: jest.fn().mockResolvedValue({ result: 'READY' }),
    checkInForClient: jest.fn().mockResolvedValue({ result: 'CHECKED_IN' }),
    walkInCheckInForClient: jest
      .fn()
      .mockResolvedValue({ result: 'CHECKED_IN' }),
    undoCheckInForClient: jest.fn().mockResolvedValue({ result: 'UNDONE' }),
    getOfflineSnapshotForClient: jest
      .fn()
      .mockResolvedValue({ eventId: EVENT, guests: [] }),
    syncAttendanceForClient: jest
      .fn()
      .mockResolvedValue({ eventId: EVENT, appliedCount: 1 }),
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
        provide(GuestsImportService, guestsImportService),
        provide(GuestsService, guestsService),
        provide(AttendanceService, attendanceService),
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

  it.each(clientRoutesOf(ClientEventGuestsController))(
    '$method $path returns 404 when the event belongs to another client',
    async ({ method, path }) => {
      const notFound = new NotFoundException('Event tidak ditemukan');
      const mocks = [
        portalService.getPortalData,
        portalService.addGuest,
        portalService.updateGuest,
        portalService.deleteGuest,
        portalService.setGuestWaStatus,
        portalService.deleteWish,
        portalService.updateMealOptions,
        portalService.listGiftNotes,
        portalService.createGiftNote,
        portalService.updateGiftNote,
        portalService.deleteGiftNote,
        portalService.setWishVisibility,
        portalService.updateGuestMessageTemplate,
        portalService.deleteGroupMember,
        guestsImportService.previewFile,
        guestsImportService.confirmImport,
        guestsImportService.assertEventAccessible,
        guestsService.exportGuests,
        attendanceService.getClientLiveAttendance,
        attendanceService.resolveForClient,
        attendanceService.checkInForClient,
        attendanceService.walkInCheckInForClient,
        attendanceService.undoCheckInForClient,
        attendanceService.getOfflineSnapshotForClient,
        attendanceService.syncAttendanceForClient,
      ];
      mocks.forEach((m) => m.mockRejectedValueOnce(notFound));

      try {
        const req = request(app.getHttpServer() as App)
          [method.toLowerCase() as 'get'](path)
          .set('Authorization', 'Bearer good');

        if (method === 'POST' && path.endsWith('/guests')) {
          await req.send({ name: 'Budi' }).expect(404);
        } else if (method === 'PATCH' && path.includes('/guests/')) {
          await req.send({ name: 'Budi' }).expect(404);
        } else if (method === 'POST' && path.endsWith('/wa-status')) {
          await req.send({ isSent: true }).expect(404);
        } else if (method === 'POST' && path.endsWith('/import/file/preview')) {
          await req
            .attach('file', Buffer.from('Nama Tamu\nBudi'), 'tamu.csv')
            .expect(404);
        } else if (method === 'POST' && path.endsWith('/import/confirm')) {
          await req
            .send({ rows: [{ sourceRow: 2, name: 'Budi' }] })
            .expect(404);
        } else if (method === 'POST' && path.endsWith('/attendance/resolve')) {
          await req.send({ code: 'ABCDEFGHIJKLMNOPQRSTUV' }).expect(404);
        } else if (method === 'POST' && path.endsWith('/attendance/check-in')) {
          await req
            .send({ code: 'ABCDEFGHIJKLMNOPQRSTUV', pax: 1 })
            .expect(404);
        } else if (method === 'POST' && path.endsWith('/attendance/walk-in')) {
          await req.send({ name: 'Tamu Dadakan', pax: 1 }).expect(404);
        } else if (method === 'POST' && path.endsWith('/attendance/undo')) {
          await req.send({ code: 'ABCDEFGHIJKLMNOPQRSTUV' }).expect(404);
        } else if (method === 'PATCH' && path.endsWith('/meal-options')) {
          await req.send({ mealOptions: ['Paket Ayam'] }).expect(404);
        } else if (method === 'POST' && path.endsWith('/gift-notes')) {
          await req
            .send({ senderName: 'Budi', kind: 'TRANSFER', amount: 100000 })
            .expect(404);
        } else if (method === 'PATCH' && path.includes('/gift-notes/')) {
          await req.send({ thanked: true }).expect(404);
        } else if (method === 'PATCH' && path.endsWith('/visibility')) {
          await req.send({ hidden: true }).expect(404);
        } else if (method === 'PATCH' && path.endsWith('/message-template')) {
          await req.send({ template: 'Halo {nama}' }).expect(404);
        } else if (method === 'POST' && path.endsWith('/attendance/sync')) {
          await req.send({ operations: [] }).expect(404);
        } else {
          await req.expect(404);
        }
      } finally {
        // Restore default implementations by clearing queued once rejections.
        portalService.getPortalData.mockReset().mockResolvedValue({
          event: { id: EVENT },
          guests: [],
          wishes: [],
        });
        portalService.addGuest
          .mockReset()
          .mockResolvedValue({ id: GUEST, name: 'Budi' });
        portalService.updateGuest
          .mockReset()
          .mockResolvedValue({ id: GUEST, name: 'Budi Santoso' });
        portalService.deleteGuest
          .mockReset()
          .mockResolvedValue({ success: true, id: GUEST });
        portalService.setGuestWaStatus.mockReset().mockResolvedValue({
          success: true,
          guestId: GUEST,
          isWaSent: true,
        });
        portalService.deleteWish
          .mockReset()
          .mockResolvedValue({ success: true });
        portalService.updateMealOptions
          .mockReset()
          .mockResolvedValue({ mealOptions: ['Paket Ayam', 'Vegetarian'] });
        portalService.listGiftNotes.mockReset().mockResolvedValue({
          items: [],
          summary: {
            totalNotes: 0,
            transferAmount: 0,
            cashAmount: 0,
            totalAmount: 0,
            itemCount: 0,
            thankedCount: 0,
          },
        });
        portalService.createGiftNote.mockReset().mockResolvedValue({
          id: '44444444-4444-4444-8444-444444444444',
          senderName: 'Budi',
          kind: 'TRANSFER',
          amount: 500_000,
          itemName: null,
          notes: null,
          thankedAt: null,
          createdAt: '2026-12-31T00:00:00.000Z',
          updatedAt: '2026-12-31T00:00:00.000Z',
        });
        portalService.updateGiftNote.mockReset().mockResolvedValue({
          id: '44444444-4444-4444-8444-444444444444',
          senderName: 'Budi',
          kind: 'TRANSFER',
          amount: 500_000,
          itemName: null,
          notes: 'Terima kasih',
          thankedAt: '2026-12-31T01:00:00.000Z',
          createdAt: '2026-12-31T00:00:00.000Z',
          updatedAt: '2026-12-31T01:00:00.000Z',
        });
        portalService.deleteGiftNote.mockReset().mockResolvedValue({
          success: true,
          id: '44444444-4444-4444-8444-444444444444',
        });
        portalService.setWishVisibility.mockReset().mockResolvedValue({
          id: WISH,
          hidden: true,
          hiddenAt: '2026-12-31T02:00:00.000Z',
        });
        portalService.updateGuestMessageTemplate.mockReset().mockResolvedValue({
          guestMessageTemplate: 'Halo {nama}',
        });
        portalService.deleteGroupMember.mockReset().mockResolvedValue({
          success: true,
          id: '55555555-5555-4555-8555-555555555555',
        });
        guestsImportService.previewFile
          .mockReset()
          .mockResolvedValue({ totalRows: 1, validRows: 1, rows: [] });
        guestsImportService.confirmImport.mockReset().mockResolvedValue({
          importedCount: 1,
          failedCount: 0,
          results: [],
        });
        guestsImportService.assertEventAccessible
          .mockReset()
          .mockResolvedValue({ id: EVENT });
        guestsService.exportGuests.mockReset().mockResolvedValue({
          buffer: Buffer.from('xlsx-export'),
          filename: 'data_tamu.xlsx',
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        attendanceService.getClientLiveAttendance
          .mockReset()
          .mockResolvedValue({
            event: { id: EVENT },
            summary: { totalGuests: 2, checkedInGuests: 1 },
            categories: [],
            recentCheckIns: [],
            guests: [],
          });
        attendanceService.resolveForClient
          .mockReset()
          .mockResolvedValue({ result: 'READY' });
        attendanceService.checkInForClient
          .mockReset()
          .mockResolvedValue({ result: 'CHECKED_IN' });
        attendanceService.walkInCheckInForClient
          .mockReset()
          .mockResolvedValue({ result: 'CHECKED_IN' });
        attendanceService.undoCheckInForClient
          .mockReset()
          .mockResolvedValue({ result: 'UNDONE' });
        attendanceService.getOfflineSnapshotForClient
          .mockReset()
          .mockResolvedValue({ eventId: EVENT, guests: [] });
        attendanceService.syncAttendanceForClient
          .mockReset()
          .mockResolvedValue({ eventId: EVENT, appliedCount: 1 });
      }
    },
  );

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

  it('previews an imported guest file for the signed-in owner', async () => {
    await send('post', `/${EVENT}/guests/import/file/preview`).expect(400);

    await send('post', `/${EVENT}/guests/import/file/preview`)
      .attach('file', Buffer.from('Nama Tamu\nBudi'), 'tamu.csv')
      .expect(201);
    expect(guestsImportService.previewFile).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      CLIENT_ACTOR,
      expect.any(Buffer),
      'tamu.csv',
    );
  });

  it('confirms a guest import and records activity', async () => {
    await send('post', `/${EVENT}/guests/import/confirm`)
      .send({ rows: [{ sourceRow: 2, name: 'Budi' }] })
      .expect(201);
    expect(guestsImportService.confirmImport).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      CLIENT_ACTOR,
      { rows: [{ sourceRow: 2, name: 'Budi' }] },
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_GUESTS_IMPORTED',
        eventId: EVENT,
      }),
    );
  });

  it('downloads the XLSX import template with binary headers and no-store', async () => {
    const res = await send('get', `/${EVENT}/guests/import/template`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect(
        'Content-Type',
        /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
      )
      .expect('Content-Disposition', /template_data_tamu\.xlsx/)
      .expect('Cache-Control', 'no-store');
    expect(guestsImportService.assertEventAccessible).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      CLIENT_ACTOR,
    );
    expect((res.body as Buffer).toString()).toBe('xlsx-template');
  });

  it('exports guests as XLSX with binary headers and no-store', async () => {
    const res = await send('get', `/${EVENT}/guests/export?format=xlsx`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect(
        'Content-Type',
        /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
      )
      .expect('Content-Disposition', /data_tamu\.xlsx/)
      .expect('Cache-Control', 'no-store');
    expect(guestsService.exportGuests).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      CLIENT_ACTOR,
      expect.objectContaining({ format: 'xlsx' }),
    );
    expect((res.body as Buffer).toString()).toBe('xlsx-export');
  });

  it('returns live attendance for the signed-in owner with no-store', async () => {
    await send('get', `/${EVENT}/attendance`)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.getClientLiveAttendance).toHaveBeenCalledWith(
      EVENT,
      'client-1',
    );
  });

  it('forwards family scanner routes for the signed-in owner with no-store', async () => {
    await send('post', `/${EVENT}/attendance/resolve`)
      .send({ code: 'ABCDEFGHIJKLMNOPQRSTUV' })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.resolveForClient).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      'ABCDEFGHIJKLMNOPQRSTUV',
    );

    await send('post', `/${EVENT}/attendance/check-in`)
      .send({ code: 'ABCDEFGHIJKLMNOPQRSTUV', pax: 2 })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.checkInForClient).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      'ABCDEFGHIJKLMNOPQRSTUV',
      2,
    );

    await send('post', `/${EVENT}/attendance/walk-in`)
      .send({ name: 'Tamu Dadakan', pax: 1 })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.walkInCheckInForClient).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      expect.objectContaining({ name: 'Tamu Dadakan', pax: 1 }),
    );

    await send('post', `/${EVENT}/attendance/undo`)
      .send({ code: 'ABCDEFGHIJKLMNOPQRSTUV' })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.undoCheckInForClient).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      'ABCDEFGHIJKLMNOPQRSTUV',
      undefined,
      undefined,
    );

    await send('get', `/${EVENT}/attendance/offline-snapshot`)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.getOfflineSnapshotForClient).toHaveBeenCalledWith(
      EVENT,
      'client-1',
    );

    await send('post', `/${EVENT}/attendance/sync`)
      .send({ operations: [] })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(attendanceService.syncAttendanceForClient).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      expect.objectContaining({ operations: [] }),
    );
  });

  describe('meal options route (Tahap 5.2)', () => {
    it('updates meal options for the signed-in owner and logs activity', async () => {
      await send('patch', `/${EVENT}/meal-options`)
        .send({ mealOptions: ['Paket Ayam', 'Vegetarian'] })
        .expect(200)
        .expect('Cache-Control', 'no-store');

      expect(portalService.updateMealOptions).toHaveBeenCalledWith(
        EVENT,
        { kind: 'client', clientId: 'client-1' },
        ['Paket Ayam', 'Vegetarian'],
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_MEAL_OPTIONS_UPDATED',
          eventId: EVENT,
          metadata: {
            actorType: 'CLIENT',
            clientAccountId: 'client-1',
            clientName: 'Ratna',
            count: 2,
          },
        }),
      );
    });

    it('rejects non-array or more than 20 meal options with 400', async () => {
      await send('patch', `/${EVENT}/meal-options`)
        .send({ mealOptions: 'Paket Ayam' })
        .expect(400);

      await send('patch', `/${EVENT}/meal-options`)
        .send({
          mealOptions: Array.from({ length: 21 }, (_, i) => `Menu ${i}`),
        })
        .expect(400);
    });

    it('propagates 404 when the event belongs to another client', async () => {
      portalService.updateMealOptions.mockRejectedValueOnce(
        new NotFoundException('Event tidak ditemukan'),
      );
      await send('patch', `/${EVENT}/meal-options`)
        .send({ mealOptions: ['Ayam'] })
        .expect(404);
    });
  });

  describe('gift notes routes (Tahap 5.3)', () => {
    const GIFT_ID = '44444444-4444-4444-8444-444444444444';

    it('lists, creates, updates, and deletes gift notes with activity logging', async () => {
      await send('get', `/${EVENT}/gift-notes`)
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(portalService.listGiftNotes).toHaveBeenCalledWith(EVENT, {
        kind: 'client',
        clientId: 'client-1',
      });

      await send('post', `/${EVENT}/gift-notes`)
        .send({ senderName: 'Budi', kind: 'TRANSFER', amount: 500_000 })
        .expect(201)
        .expect('Cache-Control', 'no-store');
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_GIFT_NOTE_CREATED',
          eventId: EVENT,
          metadata: {
            actorType: 'CLIENT',
            clientAccountId: 'client-1',
            clientName: 'Ratna',
            giftNoteId: GIFT_ID,
            kind: 'TRANSFER',
          },
        }),
      );

      await send('patch', `/${EVENT}/gift-notes/${GIFT_ID}`)
        .send({ thanked: true })
        .expect(200);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_GIFT_NOTE_UPDATED',
          eventId: EVENT,
        }),
      );

      await send('delete', `/${EVENT}/gift-notes/${GIFT_ID}`).expect(200);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_GIFT_NOTE_DELETED',
          eventId: EVENT,
        }),
      );
    });

    it('rejects invalid gift kind or negative amount with 400', async () => {
      await send('post', `/${EVENT}/gift-notes`)
        .send({ senderName: 'Budi', kind: 'INVALID' })
        .expect(400);

      await send('post', `/${EVENT}/gift-notes`)
        .send({ senderName: 'Budi', kind: 'CASH', amount: -5000 })
        .expect(400);
    });
  });

  describe('wish visibility and WA message template routes (Tahap 5.4)', () => {
    it('toggles wish visibility and logs activity', async () => {
      await send('patch', `/${EVENT}/wishes/${WISH}/visibility`)
        .send({ hidden: true })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(portalService.setWishVisibility).toHaveBeenCalledWith(
        EVENT,
        WISH,
        { kind: 'client', clientId: 'client-1' },
        true,
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_WISH_VISIBILITY_UPDATED',
          eventId: EVENT,
        }),
      );

      await send('patch', `/${EVENT}/wishes/${WISH}/visibility`)
        .send({ hidden: 'yes' })
        .expect(400);
    });

    it('updates guest WA message template and rejects >1000 chars', async () => {
      await send('patch', `/${EVENT}/message-template`)
        .send({ template: 'Halo {nama}, yuk hadir di {acara}: {link}' })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(portalService.updateGuestMessageTemplate).toHaveBeenCalledWith(
        EVENT,
        { kind: 'client', clientId: 'client-1' },
        'Halo {nama}, yuk hadir di {acara}: {link}',
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_WA_TEMPLATE_UPDATED',
          eventId: EVENT,
        }),
      );

      await send('patch', `/${EVENT}/message-template`)
        .send({ template: 'a'.repeat(1001) })
        .expect(400);
    });
  });

  describe('group guest member delete route (Tahap 5.5)', () => {
    const MEMBER = '55555555-5555-4555-8555-555555555555';

    it('deletes a group member RSVP and logs activity', async () => {
      await send('delete', `/${EVENT}/guests/${GUEST}/members/${MEMBER}`)
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(portalService.deleteGroupMember).toHaveBeenCalledWith(
        EVENT,
        GUEST,
        MEMBER,
        { kind: 'client', clientId: 'client-1' },
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_GROUP_MEMBER_DELETED',
          eventId: EVENT,
        }),
      );
    });
  });
});
