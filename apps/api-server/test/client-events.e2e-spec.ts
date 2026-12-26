import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ClientAuthService } from '../src/client-auth/client-auth.service';
import { ClientEventMediaController } from '../src/client-events/client-event-media.controller';
import { ClientEventsController } from '../src/client-events/client-events.controller';
import { PrismaService } from '../src/database/prisma.service';
import { clientRoutesOf } from './client-routes';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const BASE = '/api/v1/client/events';
const day = 86_400_000;

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
interface Example {
  /** What an own invitation answers. */
  status: number;
  body?: Record<string, unknown>;
  file?: boolean;
  query?: string;
  group?: string;
  /** Not about one invitation, so there is nothing of somebody else to refuse. */
  general?: boolean;
}

/** A new route without an example here fails the first test. */
const EXAMPLES: Record<string, Example> = {
  [`GET ${BASE}`]: { status: 200, general: true },
  [`POST ${BASE}`]: {
    status: 201,
    general: true,
    body: {
      themeCode: 'AETHERIA',
      partnerOneName: 'Rina',
      partnerTwoName: 'Bagas',
      eventDate: new Date(Date.now() + 200 * day).toISOString(),
    },
  },
  [`GET ${BASE}/:eventId`]: { status: 200 },
  [`GET ${BASE}/:eventId/preview`]: { status: 200 },
  [`PATCH ${BASE}/:eventId/content/:group`]: {
    status: 204,
    group: 'teks',
    body: { values: { prayer: 'Semoga berkah' } },
  },
  [`PATCH ${BASE}/:eventId/slug`]: {
    status: 200,
    body: { slug: `e2e-klien-${Date.now()}` },
  },
  [`GET ${BASE}/:eventId/template-change`]: {
    status: 200,
    query: '?themeCode=SEKAR_KEDATON',
  },
  [`PUT ${BASE}/:eventId/template`]: {
    status: 204,
    body: { themeCode: 'SEKAR_KEDATON' },
  },
  [`POST ${BASE}/:eventId/media`]: { status: 201, file: true },
  [`POST ${BASE}/:eventId/media/upload-ticket`]: {
    status: 200,
    body: {
      type: 'AUDIO',
      slot: 'bg-music',
      contentType: 'audio/mpeg',
      size: 1000,
    },
  },
  // A made-up ticket: the owner gets past the door and is then refused.
  [`POST ${BASE}/:eventId/media/register`]: {
    status: 400,
    body: { ticket: 'a.b' },
  },
  [`PATCH ${BASE}/:eventId/media/order`]: { status: 204, body: {} },
  [`GET ${BASE}/:eventId/media/:mediaId/file`]: { status: 200 },
  [`DELETE ${BASE}/:eventId/media/:mediaId`]: { status: 204 },
  [`POST ${BASE}/:eventId/activation`]: {
    status: 200,
    body: { packageCode: 'SIGNATURE', clientWhatsapp: '081234567890' },
  },
};

describe('Client events (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const tokens: Record<string, string> = {};
  const accounts: Record<string, string> = {};
  const routes = [
    ...clientRoutesOf(ClientEventsController),
    ...clientRoutesOf(ClientEventMediaController),
  ];

  /** An invitation with one photo, as the client would have made it. */
  const invite = async (who = 'owner') => {
    const { body } = <{ body: unknown }>(
      await request(app.getHttpServer())
        .post(BASE)
        .set('Authorization', `Bearer ${tokens[who]}`)
        .send(EXAMPLES[`POST ${BASE}`].body)
        .expect(201)
    );
    const eventId = (body as { id: string }).id;
    const media = await upload(eventId, 'gallery', who).expect(201);
    return { eventId, mediaId: (media.body as { id: string }).id };
  };
  const upload = (eventId: string, slot: string, who = 'owner') =>
    request(app.getHttpServer())
      .post(`${BASE}/${eventId}/media`)
      .set('Authorization', `Bearer ${tokens[who]}`)
      .field('type', 'PHOTO')
      .field('slot', slot)
      .attach('file', PNG, 'foto.png');
  const send = (
    method: Method,
    path: string,
    body?: Record<string, unknown>,
    who = 'owner',
  ) => {
    const call = request(app.getHttpServer())[method](`${BASE}${path}`);
    if (tokens[who]) void call.set('Authorization', `Bearer ${tokens[who]}`);
    return body ? call.send(body) : call;
  };
  const run = (
    route: { name: string; method: string },
    ids: { eventId: string; mediaId: string },
    who: string,
  ) => {
    const example = EXAMPLES[route.name];
    const path = route.name
      .slice(route.name.indexOf(' ') + 1 + BASE.length)
      .replace(':eventId', ids.eventId)
      .replace(':mediaId', ids.mediaId)
      .replace(':group', example.group ?? '');
    if (example.file) return upload(ids.eventId, 'hero', who);
    const body = route.name.endsWith('/media/order')
      ? { mediaIds: [ids.mediaId] }
      : example.body;
    return send(
      route.method.toLowerCase() as Method,
      path + (example.query ?? ''),
      body,
      who,
    );
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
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
    prisma = app.get(PrismaService);
    const clientAuth = app.get(ClientAuthService);

    const admin = await prisma.user.create({
      data: {
        email: 'client-events@e2e.test',
        passwordHash: 'x',
        role: 'SUPER_ADMIN',
      },
    });
    tokens.staff = app
      .get(JwtService, { strict: false })
      .sign({ sub: admin.id, email: admin.email, role: admin.role });
    for (const who of ['owner', 'other', 'inactive', 'busy', 'trial']) {
      const account = await prisma.clientAccount.create({
        data: { name: `E2E ${who}`, email: `${who}-klien@e2e.test` },
      });
      accounts[who] = account.id;
      tokens[who] = clientAuth.signToken(account);
    }
    await prisma.clientAccount.update({
      where: { id: accounts.inactive },
      data: { isActive: false },
    });
    for (const themeCode of ['AETHERIA', 'SEKAR_KEDATON']) {
      await prisma.template.create({
        data: {
          name: `E2E Klien ${themeCode}`,
          themeCode,
          renderer: themeCode,
          status: 'AVAILABLE',
        },
      });
    }
  });

  afterAll(async () => {
    const clientAccountId = { in: Object.values(accounts) };
    const events = await prisma.event.findMany({
      where: { clientAccountId },
      select: { id: true },
    });
    const eventId = { in: events.map((event) => event.id) };
    await prisma.activityLog.deleteMany({ where: { eventId } });
    await prisma.order.deleteMany({ where: { eventId } });
    await prisma.event.deleteMany({ where: { id: eventId } });
    await prisma.clientAccount.deleteMany({ where: { id: clientAccountId } });
    await prisma.template.deleteMany({
      where: { name: { startsWith: 'E2E Klien ' } },
    });
    await prisma.user.deleteMany({
      where: { email: 'client-events@e2e.test' },
    });
    await app.close();
  });

  it('has an example for every route', () => {
    expect(routes.map((route) => route.name).sort()).toEqual(
      Object.keys(EXAMPLES).sort(),
    );
  });

  it('every route: 401 without a session, for staff, and when switched off', async () => {
    const ids = await invite();
    for (const route of routes) {
      for (const who of ['nobody', 'staff', 'inactive']) {
        const { status } = await run(route, ids, who);
        expect([route.name, who, status]).toEqual([route.name, who, 401]);
      }
    }
  });

  it('every route: 404 for somebody else, and nothing changes', async () => {
    const ids = await invite();
    const before = await prisma.event.findUnique({
      where: { id: ids.eventId },
      include: { medias: true, order: true },
    });
    for (const route of routes.filter(({ name }) => !EXAMPLES[name].general)) {
      const { status } = await run(route, ids, 'other');
      expect([route.name, status]).toEqual([route.name, 404]);
    }
    expect(
      await prisma.event.findUnique({
        where: { id: ids.eventId },
        include: { medias: true, order: true },
      }),
    ).toEqual(before);
    const { body } = <{ body: unknown }>(
      await send('get', '', undefined, 'other').expect(200)
    );
    expect((body as { events: unknown[] }).events).toEqual([]);
  });

  it('every route: works for the owner', async () => {
    const ids = await invite('busy');
    // The file is needed until the end.
    const isDelete = ({ method }: { method: string }) => method === 'DELETE';
    const inOrder = [
      ...routes.filter((route) => !isDelete(route)),
      ...routes.filter(isDelete),
    ];
    for (const route of inOrder) {
      const { status } = await run(route, ids, 'busy');
      expect([route.name, status]).toEqual([
        route.name,
        EXAMPLES[route.name].status,
      ]);
    }
  });

  it('two activations at once make one order', async () => {
    const { eventId } = await invite();
    const wish = EXAMPLES[`POST ${BASE}/:eventId/activation`].body;
    const answers = await Promise.all(
      [wish, { ...wish, packageCode: 'MAJESTIC' }, wish].map((body) =>
        send('post', `/${eventId}/activation`, body),
      ),
    );
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
    expect(await prisma.order.count({ where: { eventId } })).toBe(1);
  });

  it('two groups saved at once are both kept', async () => {
    const { eventId } = await invite();
    const save = (group: string, values: Record<string, unknown>) =>
      send('patch', `/${eventId}/content/${group}`, { values }).expect(204);
    const account = {
      bankName: 'BCA',
      accountNumber: '123',
      accountHolder: 'Sari',
    };
    await Promise.all([
      save('teks', { prayer: 'Doa kami' }),
      save('mempelai', { partnerOneName: 'Sari', partnerTwoName: 'Bagas' }),
      save('hadiah', { giftAccounts: [account] }),
    ]);
    const { body } = <{ body: unknown }>(
      await send('get', `/${eventId}`).expect(200)
    );
    expect(body).toMatchObject({
      title: 'Pernikahan Sari & Bagas',
      content: {
        prayer: 'Doa kami',
        partnerOneName: 'Sari',
        giftAccounts: [account],
      },
    });
  });

  it('one link name goes to one invitation', async () => {
    await prisma.event.deleteMany({
      where: { clientAccountId: accounts.owner, order: null },
    });
    const [first, second] = [await invite(), await invite()];
    const slug = `e2e-rebutan-${Date.now()}`;
    const answers = await Promise.all(
      [first, second].map(({ eventId }) =>
        send('patch', `/${eventId}/slug`, { slug }),
      ),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('two photos at once in a place for one leave one', async () => {
    const { eventId } = await invite('trial');
    const answers = await Promise.all(
      [1, 2, 3].map(() => upload(eventId, 'hero', 'trial')),
    );
    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect(await prisma.media.count({ where: { eventId, slot: 'hero' } })).toBe(
      1,
    );
  });

  it('the 31st photo waits until the invitation is active', async () => {
    const { eventId } = await invite('trial');
    await prisma.media.createMany({
      data: Array.from({ length: 28 }, (_, i) => ({
        eventId,
        slot: 'general',
        type: 'PHOTO' as const,
        url: `media/e2e-${i}.png`,
      })),
    });
    const answers = await Promise.all([
      upload(eventId, 'gallery', 'trial'),
      upload(eventId, 'gallery', 'trial'),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 400]);
    await prisma.event.update({
      where: { id: eventId },
      data: { status: 'PUBLISHED' },
    });
    await upload(eventId, 'gallery', 'trial').expect(201);
  });

  it('the preview is what guests see once it is published', async () => {
    const { eventId } = await invite('trial');
    const preview = await send(
      'get',
      `/${eventId}/preview`,
      undefined,
      'trial',
    ).expect(200);
    const { slug } = await prisma.event.update({
      where: { id: eventId },
      data: { status: 'PUBLISHED' },
      select: { slug: true },
    });
    const { body } = <{ body: unknown }>(
      await request(app.getHttpServer())
        .get(`/api/v1/events/public/${slug}`)
        .expect(200)
    );
    const withoutAddresses = (page: unknown) =>
      JSON.parse(
        JSON.stringify(page, (key, value: unknown) =>
          key === 'src' ? undefined : value,
        ),
      ) as unknown;
    expect(withoutAddresses(preview.body)).toEqual(withoutAddresses(body));
  });
});
