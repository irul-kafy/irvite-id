import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'crypto';
import { Role } from 'database';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

const DAY = 86_400_000;

/** Calls the routes the way Vercel Cron does: GET with a bearer secret. */
describe('Scheduled jobs (disposable database)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let userId: string;
  const previousSecret = process.env.CRON_SECRET;
  const secret = randomBytes(32).toString('hex');
  const EXPIRE = '/orders/cron/expire-events';
  const CLEANUP = '/activity-logs/cron/cleanup';
  const run = (path: string, token = secret) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${token}`);
  const addEvent = (status: string, eventDate: Date, activeUntil?: Date) =>
    prisma.event.create({
      data: {
        userId,
        title: 'Cron',
        slug: `cron-${randomUUID()}`,
        status,
        eventDate,
        activeUntil,
      },
    });
  const statusOf = async (id: string) =>
    (await prisma.event.findUniqueOrThrow({ where: { id } })).status;

  beforeAll(async () => {
    process.env.CRON_SECRET = secret;
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    const user = await prisma.user.create({
      data: {
        email: `cron-${randomUUID()}@e2e.test`,
        passwordHash: 'disabled-test-login',
        role: Role.ADMIN,
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.activityLog.deleteMany({ where: { action: 'E2E_OLD_LOG' } });
    await prisma.event.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
    await app.close();
    if (previousSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
  });

  it.each([EXPIRE, CLEANUP])(
    '%s refuses a wrong or missing secret',
    async (path) => {
      await run(path, 'wrong').expect(401);
      await request(app.getHttpServer()).get(path).expect(401);
    },
  );

  it('archives expired events only', async () => {
    const now = Date.now();
    const at = (days: number) => new Date(now + days * DAY);
    const expired = await addEvent('PUBLISHED', at(-60), at(-1));
    const expiredNoPeriod = await addEvent('PUBLISHED', at(-31));
    const extended = await addEvent('PUBLISHED', at(-60), at(5));
    const recent = await addEvent('PUBLISHED', at(-29));
    const draft = await addEvent('DRAFT', at(-60), at(-1));

    const res = await run(EXPIRE).expect(200);
    expect(res.body).toMatchObject({ archivedCount: 2 });
    expect(await statusOf(expired.id)).toBe('ARCHIVED');
    expect(await statusOf(expiredNoPeriod.id)).toBe('ARCHIVED');
    expect(await statusOf(extended.id)).toBe('PUBLISHED');
    expect(await statusOf(recent.id)).toBe('PUBLISHED');
    expect(await statusOf(draft.id)).toBe('DRAFT');

    const again = await run(EXPIRE).expect(200);
    expect(again.body).toMatchObject({ archivedCount: 0 });
  });

  it('deletes logs older than 180 days across several batches', async () => {
    const add = (count: number, ageDays: number) =>
      prisma.activityLog.createMany({
        data: Array.from({ length: count }, () => ({
          action: 'E2E_OLD_LOG',
          entityType: 'Test',
          entityId: 'cron',
          createdAt: new Date(Date.now() - ageDays * DAY),
        })),
      });
    await add(2100, 181);
    await add(3, 179);

    const res = await run(CLEANUP).expect(200);
    expect(res.body).toMatchObject({ deletedCount: 2100, done: true });
    expect(
      await prisma.activityLog.count({ where: { action: 'E2E_OLD_LOG' } }),
    ).toBe(3);
  });
});
