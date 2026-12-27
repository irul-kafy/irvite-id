import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Readable } from 'stream';
import request from 'supertest';
import type { App } from 'supertest/types';
import { clientRoutesOf } from '../../test/client-routes';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { ClientAuthService } from '../client-auth/client-auth.service';
import { CLIENT_ACTOR } from '../events/event-access';
import { EventsService } from '../events/events.service';
import { MediaService } from '../media/media.service';
import { ClientEventActivationService } from './client-event-activation.service';
import { ClientEventEditorService } from './client-event-editor.service';
import { ClientEventMediaController } from './client-event-media.controller';
import { ClientEventPortalService } from './client-event-portal.service';
import { ClientEventsController } from './client-events.controller';
import { ClientEventsService } from './client-events.service';

const EVENT = '11111111-1111-4111-8111-111111111111';
const MEDIA = '22222222-2222-4222-8222-222222222222';

describe('client/events routes', () => {
  let app: INestApplication;
  const client = { id: 'client-1', name: 'Ratna' };
  const list = jest.fn().mockResolvedValue({ events: [], orphanOrders: [] });
  const createClientInvitation = jest.fn().mockResolvedValue({ id: EVENT });
  const record = jest.fn();
  const saveContent = jest.fn();
  const previewTemplateChange = jest.fn().mockResolvedValue({});
  const changeTemplate = jest.fn().mockResolvedValue(undefined);
  const resolveOwnerPreview = jest.fn().mockResolvedValue({});
  const activate = jest.fn().mockResolvedValue({});
  const media = {
    create: jest.fn().mockResolvedValue({ id: MEDIA }),
    reorder: jest.fn(),
    openFile: jest.fn(),
  };
  const resolveSession = (token?: string) =>
    token === 'good'
      ? Promise.resolve(client)
      : Promise.reject(new UnauthorizedException());
  const send = (method: 'get' | 'post' | 'patch', path: string) =>
    request(app.getHttpServer() as App)
      [method](`/api/v1/client/events${path}`)
      .set('Authorization', 'Bearer good');

  beforeAll(async () => {
    const provide = (token: unknown, useValue: unknown) => ({
      provide: token as string,
      useValue,
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientEventsController, ClientEventMediaController],
      providers: [
        provide(ClientEventsService, { list }),
        provide(EventsService, { createClientInvitation, resolveOwnerPreview }),
        provide(ClientEventPortalService, {}),
        provide(ClientEventEditorService, {
          saveContent,
          previewTemplateChange,
          changeTemplate,
        }),
        provide(ClientEventActivationService, { activate }),
        provide(MediaService, media),
        provide(ActivityLogsService, { record }),
        provide(ClientAuthService, { resolveSession }),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    // As in main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ...clientRoutesOf(ClientEventsController),
    ...clientRoutesOf(ClientEventMediaController),
  ])('$method $path needs a session', async ({ method, path }) => {
    await request(app.getHttpServer() as App)
      [method.toLowerCase() as 'get'](path)
      .expect(401);
  });

  it('lists the invitations of the signed-in client', async () => {
    await send('get', '?clientAccountId=somebody-else')
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect({ events: [], orphanOrders: [] });
    expect(list).toHaveBeenCalledWith('client-1');
  });

  it('makes an invitation for the signed-in client, and writes it down', async () => {
    await send('post', '').send({ themeCode: 'AETHERIA' }).expect(201);
    expect(createClientInvitation).toHaveBeenCalledWith(
      { themeCode: 'AETHERIA' },
      'client-1',
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_EVENT_CREATED',
        eventId: EVENT,
      }),
    );
  });

  it.each([
    { themeCode: 'AETHERIA', status: 'PUBLISHED' },
    { themeCode: 'AETHERIA', activeUntil: '2030-01-01' },
    { themeCode: 'AETHERIA', clientAccountId: 'client-2' },
  ])('refuses what a client may not set: %j', async (body) => {
    await send('post', '').send(body).expect(400);
  });

  it('refuses a price with the activation', async () => {
    const wish = { packageCode: 'SIGNATURE', clientWhatsapp: '0812' };
    await send('post', `/${EVENT}/activation`)
      .send({ ...wish, priceAmount: 1 })
      .expect(400);
    expect(activate).not.toHaveBeenCalled();
    await send('post', `/${EVENT}/activation`).send(wish).expect(200);
    expect(activate).toHaveBeenCalledWith(client, EVENT, wish);
  });

  it('saves one group', async () => {
    await send('patch', `/${EVENT}/content/teks`)
      .send({ values: { prayer: 'x' } })
      .expect(204);
    expect(saveContent).toHaveBeenCalledWith(client, EVENT, 'teks', {
      values: { prayer: 'x' },
    });
  });

  it('asks which design to compare with', async () => {
    await send('get', `/${EVENT}/template-change`).expect(400);
    await send('get', `/${EVENT}/template-change?themeCode=AETHERIA`).expect(
      200,
    );
  });

  it('stores a photo and says where to see it', async () => {
    await send('post', `/${EVENT}/media`).field('type', 'PHOTO').expect(400);
    const { body } = await send('post', `/${EVENT}/media`)
      .field('type', 'PHOTO')
      .field('slot', 'hero')
      .attach('file', Buffer.from('x'), 'a.jpg')
      .expect(201);
    expect(body).toEqual({
      id: MEDIA,
      src: `/client/events/${EVENT}/media/${MEDIA}/file`,
    });
    expect(media.create).toHaveBeenCalledWith(
      EVENT,
      { type: 'PHOTO', slot: 'hero' },
      expect.anything(),
      'client-1',
      CLIENT_ACTOR,
    );
  });

  it('plays music from the middle', async () => {
    media.openFile.mockResolvedValue({
      storageKey: 'a.mp3',
      size: 10,
      mimeType: 'audio/mpeg',
      createStream: ({ start, end }: { start: number; end: number }) =>
        Readable.from([Buffer.from('0123456789').subarray(start, end + 1)]),
    });
    await send('get', `/${EVENT}/media/${MEDIA}/file`)
      .set('Range', 'bytes=4-6')
      .expect(206)
      .expect('Content-Range', 'bytes 4-6/10')
      .expect('Cache-Control', /^private/);
  });

  it('takes a new order of real ids only', async () => {
    await send('patch', `/${EVENT}/media/order`)
      .send({ mediaIds: ['x'] })
      .expect(400);
    await send('patch', `/${EVENT}/media/order`)
      .send({ mediaIds: [MEDIA] })
      .expect(204);
    expect(media.reorder).toHaveBeenCalledWith(EVENT, [MEDIA], 'client-1');
  });

  it('creates a blank Studio invitation without themeCode', async () => {
    createClientInvitation.mockClear();
    record.mockClear();
    await send('post', '')
      .send({
        startMode: 'blank',
        partnerOneName: 'Siti',
        partnerTwoName: 'Budi',
        eventDate: '2027-07-07',
      })
      .expect(201);
    expect(createClientInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        startMode: 'blank',
        partnerOneName: 'Siti',
        partnerTwoName: 'Budi',
        eventDate: '2027-07-07',
      }),
      'client-1',
    );
  });

  it('rejects catalog creation when themeCode is omitted', async () => {
    await send('post', '')
      .send({
        startMode: 'catalog',
        partnerOneName: 'Siti',
        partnerTwoName: 'Budi',
        eventDate: '2027-07-07',
      })
      .expect(400);
  });

  it('accepts templateId for creating, comparing, switching, and previewing Studio templates', async () => {
    const STUDIO_TPL = '33333333-3333-4333-8333-333333333333';
    createClientInvitation.mockClear();
    previewTemplateChange.mockClear();
    changeTemplate.mockClear();
    resolveOwnerPreview.mockClear();

    await send('post', '')
      .send({
        templateId: STUDIO_TPL,
        partnerOneName: 'Siti',
        partnerTwoName: 'Budi',
        eventDate: '2027-07-07',
      })
      .expect(201);
    expect(createClientInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: STUDIO_TPL }),
      'client-1',
    );

    await send(
      'get',
      `/${EVENT}/template-change?templateId=${STUDIO_TPL}`,
    ).expect(200);
    expect(previewTemplateChange).toHaveBeenCalledWith(client, EVENT, {
      themeCode: undefined,
      templateId: STUDIO_TPL,
    });

    await request(app.getHttpServer() as App)
      .put(`/api/v1/client/events/${EVENT}/template`)
      .set('Authorization', 'Bearer good')
      .send({ templateId: STUDIO_TPL })
      .expect(204);
    expect(changeTemplate).toHaveBeenCalledWith(client, EVENT, {
      themeCode: undefined,
      templateId: STUDIO_TPL,
    });

    await send('get', `/${EVENT}/preview?templateId=${STUDIO_TPL}`).expect(200);
    expect(resolveOwnerPreview).toHaveBeenCalledWith(
      EVENT,
      'client-1',
      STUDIO_TPL,
    );
    await send('get', `/${EVENT}/preview?templateId=not-a-uuid`).expect(400);
  });
});
