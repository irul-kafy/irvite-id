import {
  BadRequestException,
  ConflictException,
  INestApplication,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from 'database';
import request from 'supertest';
import type { App } from 'supertest/types';
import { clientRoutesOf } from '../../test/client-routes';
import { ClientAuthService } from '../client-auth/client-auth.service';
import { assertDesignConfigValid } from '../templates/utils/assert-design-config';
import {
  assertClientTrialDesignAssets,
  assertDesignEditable,
  designLock,
  type DesignEvent,
} from '../event-designs/design-access';
import { EventDesignDraftsService } from '../event-designs/event-design-drafts.service';
import { EventDesignPublishService } from '../event-designs/event-design-publish.service';
import { EventDesignUploadsService } from '../event-designs/event-design-uploads.service';
import { EventDesignsService } from '../event-designs/event-designs.service';
import { CLIENT_DRAFT_NOTE } from '../events/event-access';
import { ClientEventDesignController } from './client-event-design.controller';

const EVENT = '11111111-1111-4111-8111-111111111111';
const ASSET = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-27T00:00:00Z');
const VALID_CONFIG = {
  version: 1,
  theme: {
    primaryColor: '#1d3e33',
    secondaryColor: '#c59a58',
    backgroundColor: '#f8f4ee',
    textColor: '#211c18',
  },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
  sections: ['hero', 'eventDetails', 'rsvp', 'closing'].map((id, order) => ({
    id,
    enabled: true,
    order,
    variant: 'default',
  })),
};

function makeEvent(overrides: Partial<DesignEvent> = {}): DesignEvent {
  return {
    id: EVENT,
    status: 'DRAFT',
    eventDate: new Date('2027-06-20T00:00:00Z'),
    activeUntil: null,
    description: CLIENT_DRAFT_NOTE,
    clientAccountId: 'client-1',
    templateId: null,
    templateVersionId: null,
    template: null,
    order: null,
    ...overrides,
  };
}

describe('client/events/:eventId/design routes', () => {
  let app: INestApplication;
  const client = { id: 'client-1', name: 'Ratna', phone: '081234567890' };
  const actor = { kind: 'client' as const, id: 'client-1', name: 'Ratna' };
  const designs = {
    getDesign: jest.fn().mockResolvedValue({ eventStatus: 'DRAFT' }),
    getDefinition: jest.fn().mockResolvedValue({ themeCode: 'GENERIC' }),
    listVersions: jest.fn().mockResolvedValue([]),
    openAsset: jest.fn().mockRejectedValue(new NotFoundException('not found')),
  };
  const drafts = {
    createDraft: jest.fn().mockResolvedValue({ id: 'd1' }),
    saveDraft: jest.fn().mockResolvedValue({ id: 'd1' }),
  };
  const publishing = {
    publish: jest.fn().mockResolvedValue({ id: 'd1', eventStatus: 'DRAFT' }),
  };
  const uploads = {
    issueTickets: jest.fn().mockResolvedValue({ mode: 'direct' }),
    registerStaged: jest.fn().mockResolvedValue({ assets: [] }),
    registerFiles: jest.fn().mockResolvedValue({ assets: [] }),
  };
  const resolveSession = (token?: string) =>
    token === 'good'
      ? Promise.resolve(client)
      : Promise.reject(new UnauthorizedException());

  const req = (method: 'get' | 'post' | 'patch', suffix = '', token = 'good') =>
    request(app.getHttpServer() as App)
      [method](`/api/v1/client/events/${EVENT}/design${suffix}`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    const provide = (token: unknown, useValue: unknown) => ({
      provide: token as string,
      useValue,
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [ClientEventDesignController],
      providers: [
        provide(EventDesignsService, designs),
        provide(EventDesignDraftsService, drafts),
        provide(EventDesignPublishService, publishing),
        provide(EventDesignUploadsService, uploads),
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

  it.each(clientRoutesOf(ClientEventDesignController))(
    '$method $path rejects unauthenticated requests with 401',
    async ({ method, path }) => {
      await request(app.getHttpServer() as App)
        [method.toLowerCase() as 'get'](
          path.replace(':eventId', EVENT).replace(':assetId', ASSET),
        )
        .expect(401);
    },
  );

  it('forwards the client actor to read, draft, publish, and upload services', async () => {
    await req('get').expect(200).expect('Cache-Control', 'no-store');
    expect(designs.getDesign).toHaveBeenCalledWith(EVENT, actor);

    await req('get', '/definition').expect(200);
    expect(designs.getDefinition).toHaveBeenCalledWith(EVENT, actor);

    await req('get', '/versions').expect(200);
    expect(designs.listVersions).toHaveBeenCalledWith(EVENT, actor);

    await req('post', '/draft').send({ from: 'current' }).expect(201);
    expect(drafts.createDraft).toHaveBeenCalledWith(
      EVENT,
      { from: 'current' },
      actor,
    );

    await req('patch', '/draft')
      .send({
        config: VALID_CONFIG,
        assets: [],
        expectedUpdatedAt: NOW.toISOString(),
      })
      .expect(200);
    expect(drafts.saveDraft).toHaveBeenCalledWith(
      EVENT,
      expect.objectContaining({ assets: [] }),
      actor,
    );

    await req('post', '/draft/publish')
      .send({ expectedUpdatedAt: NOW.toISOString() })
      .expect(201);
    expect(publishing.publish).toHaveBeenCalledWith(
      EVENT,
      { expectedUpdatedAt: NOW.toISOString() },
      actor,
    );

    const sampleFile = {
      slot: 'image',
      order: 0,
      contentType: 'image/webp',
      size: 1024,
    };
    await req('post', '/uploads/tickets')
      .send({ files: [sampleFile] })
      .expect(201);
    expect(uploads.issueTickets).toHaveBeenCalledWith(
      EVENT,
      { files: [sampleFile] },
      actor,
    );

    await req('post', '/assets')
      .set('Content-Type', 'application/json')
      .send({ assets: '[]' })
      .expect(201);
    expect(uploads.registerStaged).toHaveBeenCalledWith(EVENT, '[]', actor);
  });

  it('returns 404 on every route when another client does not own the event', async () => {
    designs.getDesign.mockRejectedValueOnce(new NotFoundException());
    designs.getDefinition.mockRejectedValueOnce(new NotFoundException());
    designs.listVersions.mockRejectedValueOnce(new NotFoundException());
    drafts.createDraft.mockRejectedValueOnce(new NotFoundException());
    drafts.saveDraft.mockRejectedValueOnce(new NotFoundException());
    publishing.publish.mockRejectedValueOnce(new NotFoundException());
    uploads.issueTickets.mockRejectedValueOnce(new NotFoundException());
    uploads.registerStaged.mockRejectedValueOnce(new NotFoundException());

    await req('get').expect(404);
    await req('get', '/definition').expect(404);
    await req('get', '/versions').expect(404);
    await req('post', '/draft').send({ from: 'current' }).expect(404);
    await req('patch', '/draft')
      .send({
        config: VALID_CONFIG,
        assets: [],
        expectedUpdatedAt: NOW.toISOString(),
      })
      .expect(404);
    await req('post', '/draft/publish')
      .send({ expectedUpdatedAt: NOW.toISOString() })
      .expect(404);
    await req('post', '/uploads/tickets')
      .send({
        files: [
          { slot: 'image', order: 0, contentType: 'image/webp', size: 1024 },
        ],
      })
      .expect(404);
    await req('post', '/assets')
      .set('Content-Type', 'application/json')
      .send({ assets: '[]' })
      .expect(404);
    await req('get', `/assets/${ASSET}/file`).expect(404);
  });

  it('rejects malformed or unknown config fields via ValidationPipe', async () => {
    await req('patch', '/draft')
      .send({
        config: { ...VALID_CONFIG, hackedHtml: '<script>alert(1)</script>' },
        assets: [],
        expectedUpdatedAt: NOW.toISOString(),
      })
      .expect(400);
  });
});

describe('design-access client locks & trial limits', () => {
  const client = { kind: 'client' as const, id: 'client-1', name: 'Ratna' };
  const staff = { kind: 'staff' as const, id: 'admin-1', role: Role.ADMIN };

  it('locks ARCHIVED, CODED_TEMPLATE, and expired published events for clients', () => {
    expect(designLock(makeEvent({ status: 'ARCHIVED' }), client)).toBe(
      'ARCHIVED',
    );
    expect(
      designLock(
        makeEvent({
          template: {
            name: 'Sekar Kedaton',
            themeCode: 'SEKAR_KEDATON',
            renderer: 'SEKAR_KEDATON',
          },
        }),
        client,
      ),
    ).toBe('CODED_TEMPLATE');
    expect(
      designLock(
        makeEvent({
          status: 'PUBLISHED',
          eventDate: new Date('2020-01-01T00:00:00Z'),
          activeUntil: new Date('2020-02-01T00:00:00Z'),
        }),
        client,
      ),
    ).toBe('EXPIRED');
    expect(
      designLock(
        makeEvent({
          status: 'DRAFT',
          eventDate: new Date('2020-01-01T00:00:00Z'),
        }),
        client,
      ),
    ).toBeNull();
    expect(() =>
      assertDesignEditable(makeEvent({ status: 'ARCHIVED' }), client),
    ).toThrow(ConflictException);
  });

  it('enforces 30 photo / 1 video / 1 audio trial limits only on unactivated client events', () => {
    const trialEvent = makeEvent();
    const okAssets = [
      ...Array.from({ length: 30 }, () => ({ slot: 'image' })),
      { slot: 'video' },
      { slot: 'music' },
    ];
    expect(() =>
      assertClientTrialDesignAssets(trialEvent, client, okAssets),
    ).not.toThrow();

    expect(() =>
      assertClientTrialDesignAssets(trialEvent, client, [
        ...Array.from({ length: 31 }, () => ({ slot: 'image' })),
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      assertClientTrialDesignAssets(trialEvent, client, [
        { slot: 'video' },
        { slot: 'video' },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      assertClientTrialDesignAssets(trialEvent, client, [
        { slot: 'music' },
        { slot: 'music' },
      ]),
    ).toThrow(BadRequestException);

    // Staff and activated client events are not trial-limited.
    const overAssets = Array.from({ length: 35 }, () => ({ slot: 'image' }));
    expect(() =>
      assertClientTrialDesignAssets(trialEvent, staff, overAssets),
    ).not.toThrow();
    expect(() =>
      assertClientTrialDesignAssets(
        makeEvent({ order: { status: 'PAID' } }),
        client,
        overAssets,
      ),
    ).not.toThrow();
  });

  it('allows client blocks configs without TEMPLATE_STUDIO_V2 while still validating contents', () => {
    const previousFlag = process.env.TEMPLATE_STUDIO_V2;
    delete process.env.TEMPLATE_STUDIO_V2;
    const blankBlocksConfig = {
      ...VALID_CONFIG,
      layoutMode: 'blocks',
      renderRevision: 2,
      blocks: [
        {
          id: 'blk_cover',
          kind: 'cover',
          label: 'Sampul',
          height: { mode: 'screen' },
          elements: [],
        },
      ],
    };
    const maliciousBlocksConfig = {
      ...blankBlocksConfig,
      blocks: [
        {
          id: 'blk_cover',
          kind: 'cover',
          label: 'Sampul',
          height: { mode: 'screen' },
          elements: [
            {
              id: 'el_bad',
              kind: 'text',
              label: 'Bad',
              scope: 'page',
              positionMode: 'free',
              x: 0,
              y: 0,
              width: 100,
              zIndex: 1,
              opacity: 1,
              interaction: { action: 'openUrl', url: 'javascript:alert(1)' },
            },
          ],
        },
      ],
    };
    try {
      expect(() => assertDesignConfigValid(blankBlocksConfig)).toThrow(
        BadRequestException,
      );
      expect(() =>
        assertDesignConfigValid(blankBlocksConfig, { allowBlocks: true }),
      ).not.toThrow();
      expect(() =>
        assertDesignConfigValid(maliciousBlocksConfig, { allowBlocks: true }),
      ).toThrow(BadRequestException);
    } finally {
      if (previousFlag === undefined) delete process.env.TEMPLATE_STUDIO_V2;
      else process.env.TEMPLATE_STUDIO_V2 = previousFlag;
    }
  });
});
