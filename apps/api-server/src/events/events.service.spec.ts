/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { EventsService } from './events.service';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import { runMediaFallbackMigration } from '../../scripts/migrate-media-fallback';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Role, Prisma } from 'database';

describe('EventsService', () => {
  let service: EventsService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: MediaStorageService,
          useValue: {
            deleteFile: jest.fn(),
            writeFile: jest.fn().mockResolvedValue(undefined),
          },
        },
        EventsService,
        {
          provide: PrismaService,
          useValue: {
            event: {
              create: jest.fn(),
              findMany: jest.fn(),
              count: jest.fn(),
              findFirst: jest.fn(),
              findUnique: jest.fn(),
              update: jest.fn(),
            },
            template: {
              findUnique: jest.fn(),
              findFirst: jest.fn(),
            },
            templateVersion: {
              findFirst: jest.fn().mockResolvedValue(null),
              findMany: jest.fn().mockResolvedValue([]),
            },
            templateAsset: { findMany: jest.fn().mockResolvedValue([]) },
            eventDesignVersion: {
              findFirst: jest.fn().mockResolvedValue(null),
              create: jest.fn().mockResolvedValue({}),
              deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
            eventDesignAsset: {
              createMany: jest.fn().mockResolvedValue({}),
              findMany: jest.fn().mockResolvedValue([]),
              deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
            $queryRaw: jest.fn().mockResolvedValue([]),
            user: {
              findFirst: jest.fn(),
            },
            order: {
              create: jest.fn(),
              findUnique: jest.fn(),
            },
            media: {
              findMany: jest.fn(),
              count: jest.fn(),
              create: jest.fn(),
            },
            wish: {
              create: jest.fn(),
              findMany: jest.fn().mockResolvedValue([]),
              count: jest.fn().mockResolvedValue(0),
              findFirst: jest.fn(),
              delete: jest.fn(),
            },
            masterPricingConfig: {
              findFirst: jest.fn().mockResolvedValue(null),
              create: jest.fn().mockResolvedValue({ id: 'mpc-1', version: 1 }),
            },
            activityLog: {
              findFirst: jest.fn().mockResolvedValue(null),
              create: jest.fn().mockResolvedValue({ id: 'log-1' }),
            },
            $transaction: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
    prisma = module.get<PrismaService>(PrismaService);
    (prisma.$transaction as jest.Mock).mockImplementation(
      (cb: (tx: PrismaService) => unknown) => cb(prisma),
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create an event with userId forced from context', async () => {
      (prisma.event.create as jest.Mock).mockResolvedValue({ id: 'event-1' });

      const dto = {
        title: 'Test Event',
        slug: 'test',
        eventDate: '2026-10-10',
      };
      const res = await service.create('user-1', dto);

      expect(prisma.event.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            title: 'Test Event',
          }),
        }),
      );
      expect(res.id).toBe('event-1');
    });

    it('ignores client-supplied clientKey in create and generates a fresh server key', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-1',
        themeCode: 'IVORY_GARDEN',
        status: 'AVAILABLE',
      });
      (prisma.event.create as jest.Mock).mockImplementation(
        (params: { data: { content?: Record<string, unknown> } }) => ({
          id: 'event-1',
          content: params.data.content,
        }),
      );

      await service.create('user-1', {
        title: 'Test Event',
        slug: 'test',
        eventDate: '2026-10-10',
        templateId: 'tpl-1',
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          clientKey: 'attacker-injected-key-1234',
        },
      });

      const createCall = (prisma.event.create as jest.Mock).mock
        .calls[0][0] as {
        data: { content: { clientKey?: string } };
      };
      expect(createCall.data.content.clientKey).toBeDefined();
      expect(createCall.data.content.clientKey).not.toBe(
        'attacker-injected-key-1234',
      );
      expect(createCall.data.content.clientKey).toMatch(/^[a-f0-9]{24}$/);
    });

    it('should throw ConflictException on duplicate slug', async () => {
      const p2002 = new Prisma.PrismaClientKnownRequestError('Error', {
        code: 'P2002',
        clientVersion: '5',
      });
      (prisma.event.create as jest.Mock).mockRejectedValue(p2002);

      await expect(
        service.create('user-1', {
          title: 'Test',
          slug: 'test',
          eventDate: '2026',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException if template does not exist', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.create('user-1', {
          title: 'Test',
          slug: 'test',
          eventDate: '2026',
          templateId: 'temp-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOne', () => {
    it('shows which client account owns the event', async () => {
      const owner = { id: 'c-1', name: 'Ratna', phone: '62812', email: null };
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        content: { clientKey: 'kunci' },
        clientAccount: owner,
      });
      await expect(
        service.findOne('event-1', 'admin-1', Role.SUPER_ADMIN),
      ).resolves.toMatchObject({ clientAccount: owner });
      const [{ select }] = (prisma.event.findFirst as jest.Mock).mock.calls.at(
        -1,
      ) as [{ select: { clientAccount?: { select: object } } }];
      expect(select.clientAccount?.select).toEqual({
        id: true,
        name: true,
        phone: true,
        email: true,
      });
    });

    it('keeps the contact details of the client from other admins', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        content: { clientKey: 'kunci' },
      });
      await service.findOne('event-1', 'admin-1', Role.ADMIN);
      const [{ select }] = (prisma.event.findFirst as jest.Mock).mock.calls.at(
        -1,
      ) as [{ select: object }];
      expect(select).not.toHaveProperty('clientAccount');
    });

    it('should scope query to userId for ADMIN (tenant isolation)', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
      });

      await service.findOne('event-1', 'admin-1', Role.ADMIN);

      expect(prisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'event-1', userId: 'admin-1' },
        }),
      );
    });

    it('should NOT scope query for SUPER_ADMIN', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
      });

      await service.findOne('event-1', 'admin-1', Role.SUPER_ADMIN);

      expect(prisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'event-1' },
        }),
      );
    });

    it('does not swallow error or return unsaved clientKey when backfill update fails', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        content: {},
      });
      (prisma.event.update as jest.Mock).mockRejectedValueOnce(
        new Error('Database write failed while persisting clientKey'),
      );

      await expect(
        service.findOne('event-1', 'admin-1', Role.ADMIN),
      ).rejects.toThrow('Database write failed while persisting clientKey');
    });
  });

  describe('summary', () => {
    it('excludes walk-in guests (isWalkIn: true) from RSVP invitation counts', async () => {
      (prisma.event.count as jest.Mock).mockResolvedValue(1);
      (prisma.event.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.template as any).count = jest.fn().mockResolvedValue(2);
      (prisma.template as any).findMany = jest.fn().mockResolvedValue([]);
      (prisma as any).guest = { count: jest.fn().mockResolvedValue(5) };
      const invitationCountMock = jest
        .fn()
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1);
      (prisma as any).invitation = { count: invitationCountMock };

      const res = await service.summary('admin-1', Role.ADMIN);

      expect(res.rsvp).toEqual({
        totalInvitations: 4,
        attending: 2,
        declined: 1,
        pending: 1,
      });
      expect(invitationCountMock).toHaveBeenNthCalledWith(1, {
        where: {
          event: { userId: 'admin-1' },
          guest: { isWalkIn: false },
        },
      });
      expect(invitationCountMock).toHaveBeenNthCalledWith(2, {
        where: {
          event: { userId: 'admin-1' },
          status: 'RSVP_YES',
          guest: { isWalkIn: false },
        },
      });
      expect(invitationCountMock).toHaveBeenNthCalledWith(3, {
        where: {
          event: { userId: 'admin-1' },
          status: 'RSVP_NO',
          guest: { isWalkIn: false },
        },
      });
    });
  });

  describe('update - template switching', () => {
    it('allows changing template on DRAFT event with empty content and no template-specific media', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-old',
        content: null,
      });
      (prisma.media.count as jest.Mock).mockResolvedValue(0); // no template-specific media
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-new',
        themeCode: 'IVORY_GARDEN',
        status: 'AVAILABLE',
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        templateId: 'tpl-new',
      });

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        templateId: 'tpl-new',
      });

      expect(res.templateId).toBe('tpl-new');
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            templateId: 'tpl-new',
          }),
        }),
      );
    });

    it('allows changing template when general legacy media exists (does not corrupt change logic)', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-old',
        content: null,
      });
      // Slot != 'general' count is 0, even if general media exists
      (prisma.media.count as jest.Mock).mockResolvedValue(0);
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-new',
        themeCode: 'IVORY_GARDEN',
        status: 'AVAILABLE',
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        templateId: 'tpl-new',
      });

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        templateId: 'tpl-new',
      });

      expect(res.templateId).toBe('tpl-new');
    });

    it('rejects changing template on PUBLISHED event with 409 Conflict', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        templateId: 'tpl-old',
        content: null,
      });

      await expect(
        service.update('event-1', 'admin-1', Role.ADMIN, {
          templateId: 'tpl-new',
        }),
      ).rejects.toThrow('Cannot change template on a published event');
    });

    it('rejects changing template on DRAFT event with non-empty content with 409 Conflict', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-old',
        content: { partnerOneName: 'Aditya' },
      });

      await expect(
        service.update('event-1', 'admin-1', Role.ADMIN, {
          templateId: 'tpl-new',
        }),
      ).rejects.toThrow('Clear event content before changing template');
    });

    it('rejects changing template on DRAFT event with template-specific media with 409 Conflict', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-old',
        content: null,
      });
      // slot: { not: 'general' } count is > 0
      (prisma.media.count as jest.Mock).mockResolvedValue(2);

      await expect(
        service.update('event-1', 'admin-1', Role.ADMIN, {
          templateId: 'tpl-new',
        }),
      ).rejects.toThrow(
        'Remove template-specific media before changing template',
      );
    });

    it('updates clientPortalEnabled inside content without passing it to root prisma data', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        templateId: 'tpl-1',
        content: { title: 'Test Event' },
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        content: { title: 'Test Event', clientPortalEnabled: false },
      });

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        clientPortalEnabled: false,
      });

      expect(res.clientPortalEnabled).toBe(false);
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'event-1' },
          data: {
            content: { title: 'Test Event', clientPortalEnabled: false },
          },
        }),
      );
      const calls1 = (prisma.event.update as jest.Mock).mock.calls as Array<
        [{ where: { id: string }; data: Record<string, unknown> }]
      >;
      const matched1 = calls1.find((c) => c[0].where.id === 'event-1');
      expect(matched1?.[0].data.clientPortalEnabled).toBeUndefined();
    });

    it('regenerates clientKey inside content without passing regenerateClientKey to root prisma data', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        templateId: 'tpl-1',
        content: { title: 'Test Event' },
      });
      (prisma.event.update as jest.Mock).mockImplementation(
        (params: { data: { content?: Record<string, unknown> } }) => ({
          id: 'event-1',
          createdAt: new Date('2026-01-01T00:00:00Z'),
          content: params.data.content,
        }),
      );

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        regenerateClientKey: true,
      });

      expect(typeof res.clientKey).toBe('string');
      expect(res.clientKey?.length).toBe(24);
      const calls2 = (prisma.event.update as jest.Mock).mock.calls as Array<
        [{ where: { id: string }; data: Record<string, unknown> }]
      >;
      const matched2 = calls2.find((c) => c[0].where.id === 'event-1');
      expect(matched2?.[0].data.regenerateClientKey).toBeUndefined();
    });

    it('ignores client-supplied clientKey in update content and preserves existing stored clientKey unless regenerateClientKey is true', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        templateId: 'tpl-1',
        template: { themeCode: 'IVORY_GARDEN' },
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          clientKey: 'a1b2c3d4e5f60718293a4b5c',
        },
      });
      (prisma.event.update as jest.Mock).mockImplementation(
        (params: { data: { content?: Record<string, unknown> } }) => ({
          id: 'event-1',
          createdAt: new Date('2026-01-01T00:00:00Z'),
          content: params.data.content,
        }),
      );

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        content: {
          partnerOneName: 'Sarah Updated',
          partnerTwoName: 'Michael',
          clientKey: 'attacker-supplied-key-9999',
        },
      });

      expect(res.clientKey).toBe('a1b2c3d4e5f60718293a4b5c');
    });

    it('does NOT preserve _mediaFallback in Event.content during update(), does NOT run migration on startup, and one-shot script migrates event-by-event with file verification & prod Blob check', async () => {
      expect(
        (service as unknown as { onModuleInit?: unknown }).onModuleInit,
      ).toBeUndefined();

      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-1',
        template: { themeCode: 'IVORY_GARDEN' },
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          clientKey: 'a1b2c3d4e5f60718293a4b5c',
          _mediaFallback: {
            'media/legacy-hero.jpg':
              Buffer.from('legacy-jpg-data').toString('base64'),
          },
        },
      });
      (prisma.event.update as jest.Mock).mockImplementation(
        (params: { data: { content?: Record<string, unknown> } }) => ({
          id: 'event-1',
          createdAt: new Date('2026-01-01T00:00:00Z'),
          content: params.data.content,
        }),
      );

      await service.update('event-1', 'admin-1', Role.ADMIN, {
        content: {
          partnerOneName: 'Sarah Clean',
          partnerTwoName: 'Michael',
        },
      });

      const updateArg = (prisma.event.update as jest.Mock).mock.calls[0][0] as {
        data: { content: Record<string, unknown> };
      };
      expect(updateArg.data.content._mediaFallback).toBeUndefined();

      // 1. Aborts immediately in production if BLOB_READ_WRITE_TOKEN is missing
      await expect(
        runMediaFallbackMigration({
          prisma: prisma,
          mediaStorageService: {
            writeFile: jest.fn(),
            ensureFileLocal: jest.fn(),
            isBlob: () => false,
          },
          env: { NODE_ENV: 'production' },
        }),
      ).rejects.toThrow(/BLOB_READ_WRITE_TOKEN is required/);

      // 2. Processes events one by one (findMany selects only id, then findUnique per event) and verifies file before removing key
      const tmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'irvite-fallback-mig-'),
      );
      const writtenFilePath = path.join(tmpDir, 'legacy-hero.jpg');
      const payloadBuf = Buffer.from('legacy-jpg-data');

      const writeFileMock = jest.fn().mockImplementation(async () => {
        await fs.promises.writeFile(writtenFilePath, payloadBuf);
      });
      const ensureFileLocalMock = jest
        .fn()
        .mockImplementation((key: string) => {
          if (key === 'media/legacy-hero.jpg') {
            return Promise.resolve(writtenFilePath);
          }
          return Promise.resolve(path.join(tmpDir, 'missing.jpg'));
        });

      (prisma.event.findMany as jest.Mock).mockResolvedValueOnce([
        { id: 'event-legacy-1' },
      ]);
      (prisma.event.findUnique as jest.Mock).mockResolvedValueOnce({
        id: 'event-legacy-1',
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          clientKey: 'a1b2c3d4e5f60718293a4b5c',
          _mediaFallback: {
            'media/legacy-hero.jpg': payloadBuf.toString('base64'),
          },
        },
      });

      try {
        const migrationRes = await runMediaFallbackMigration({
          prisma: prisma,
          mediaStorageService: {
            writeFile: writeFileMock,
            ensureFileLocal: ensureFileLocalMock,
            isBlob: () => false,
          },
          env: { NODE_ENV: 'development' },
          logger: {
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
          },
        });

        expect(prisma.event.findMany).toHaveBeenCalledWith({
          select: { id: true },
          orderBy: { createdAt: 'asc' },
        });
        expect(prisma.event.findUnique).toHaveBeenCalledWith({
          where: { id: 'event-legacy-1' },
          select: { id: true, content: true },
        });
        expect(writeFileMock).toHaveBeenCalledWith(
          'media/legacy-hero.jpg',
          payloadBuf,
        );
        expect(ensureFileLocalMock).toHaveBeenCalledWith(
          'media/legacy-hero.jpg',
        );
        expect(migrationRes).toMatchObject({
          scannedEvents: 1,
          migratedEvents: 1,
          migratedFiles: 1,
          failedFiles: 0,
        });
        expect(prisma.event.update).toHaveBeenLastCalledWith({
          where: { id: 'event-legacy-1' },
          data: {
            content: {
              partnerOneName: 'Sarah',
              partnerTwoName: 'Michael',
              clientKey: 'a1b2c3d4e5f60718293a4b5c',
            },
          },
        });

        // 3. Keeps key in _mediaFallback when file verification fails
        (prisma.event.findMany as jest.Mock).mockResolvedValueOnce([
          { id: 'event-unverified-1' },
        ]);
        (prisma.event.findUnique as jest.Mock).mockResolvedValueOnce({
          id: 'event-unverified-1',
          content: {
            partnerOneName: 'Sarah',
            _mediaFallback: {
              'media/unverified.jpg': payloadBuf.toString('base64'),
            },
          },
        });
        const updateCallCountBefore = (prisma.event.update as jest.Mock).mock
          .calls.length;

        const failedRes = await runMediaFallbackMigration({
          prisma: prisma,
          mediaStorageService: {
            writeFile: jest.fn().mockResolvedValue(undefined),
            ensureFileLocal: ensureFileLocalMock,
            isBlob: () => false,
          },
          env: { NODE_ENV: 'development' },
          logger: {
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
          },
        });

        expect(failedRes.failedFiles).toBe(1);
        expect(failedRes.migratedFiles).toBe(0);
        expect((prisma.event.update as jest.Mock).mock.calls.length).toBe(
          updateCallCountBefore,
        );
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('resolvePublic', () => {
    it('should throw NotFoundException for empty or blank slug', async () => {
      await expect(service.resolvePublic('')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if event not found', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.resolvePublic('unknown-slug')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if event is DRAFT', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Draft Event',
        status: 'DRAFT',
        eventDate: new Date(),
      });

      await expect(service.resolvePublic('draft-slug')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if event is expired (>30 days)', async () => {
      const expiredDate = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Expired Event',
        status: 'PUBLISHED',
        eventDate: expiredDate,
      });

      await expect(service.resolvePublic('expired-slug')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return sanitized event, content, template, and slot-aware medias', async () => {
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Sarah & Michael',
        description: 'Wedding celebration',
        eventDate: futureDate,
        locationDetails: 'Grand Ballroom',
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          _schemaVersion: 1,
        },
        slug: 'sarah-michael-2026',
        status: 'PUBLISHED',
        template: {
          themeCode: 'IVORY_GARDEN',
          config: { version: 1 },
        },
      });

      (prisma.media.findMany as jest.Mock).mockResolvedValue([
        { id: 'media-1', type: 'PHOTO', slot: 'hero', order: 0 },
        { id: 'media-2', type: 'PHOTO', slot: 'gallery', order: 0 },
      ]);

      const res = await service.resolvePublic('sarah-michael-2026');

      expect(res.event.title).toBe('Sarah & Michael');
      expect(res.event.slug).toBe('sarah-michael-2026');
      expect(res.event.content).toEqual(
        expect.objectContaining({
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          _schemaVersion: 1,
        }),
      );
      expect(res.template?.themeCode).toBe('IVORY_GARDEN');
      expect(res.media).toHaveLength(2);
      expect(res.media[0]).toEqual({
        id: 'media-1',
        type: 'PHOTO',
        slot: 'hero',
        order: 0,
        src: '/events/public/sarah-michael-2026/media/media-1',
      });
      expect(res.mediaBySlot).toBeDefined();
      expect(res.mediaBySlot.hero).toHaveLength(1);
      expect(res.mediaBySlot.gallery).toHaveLength(1);
    });

    it.each([
      [
        'an order note with the client contact',
        '[PENGAJUAN KLIEN #IRV-ABC123]\nPemesan: Ratih\nWhatsApp: 081200000001\nCatatan Klien: tolong cepat',
        null,
      ],
      ['a normal description', 'Wedding celebration', 'Wedding celebration'],
    ])('sends guests %s as expected', async (_label, description, expected) => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Sarah & Michael',
        description,
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
        content: null,
        slug: 'sarah-michael-2026',
        status: 'PUBLISHED',
        template: { themeCode: 'IVORY_GARDEN', config: { version: 1 } },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);

      const res = await service.resolvePublic('sarah-michael-2026');

      expect(res.event.description).toBe(expected);
      expect(JSON.stringify(res)).not.toContain('081200000001');
    });

    it('should fail closed (content null) when persisted content is malformed', async () => {
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Corrupted Event',
        status: 'PUBLISHED',
        eventDate: futureDate,
        slug: 'corrupted-event',
        content: {
          malformedUndeclaredField: 'danger',
          __proto__: { bad: true },
        },
        template: { themeCode: 'IVORY_GARDEN', config: {} },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);

      const res = await service.resolvePublic('corrupted-event');
      expect(res.event.content).toBeNull();
    });

    it('should project giftAccounts with string account numbers preserving leading zeros', async () => {
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Sarah & Michael',
        status: 'PUBLISHED',
        eventDate: futureDate,
        slug: 'sarah-michael-2026',
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          giftAccounts: [
            {
              bankName: 'BCA',
              accountNumber: '001234567890',
              accountHolderName: 'Sarah Jenkins',
            },
          ],
          _schemaVersion: 1,
        },
        template: { themeCode: 'IVORY_GARDEN', config: {} },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);

      const res = await service.resolvePublic('sarah-michael-2026');
      expect(res.event.content).toBeDefined();
      const accounts = (
        res.event.content as { giftAccounts: Array<{ accountNumber: string }> }
      ).giftAccounts;
      expect(accounts[0].accountNumber).toBe('001234567890');
      expect(typeof accounts[0].accountNumber).toBe('string');
    });
  });
  describe('template lifecycle selection enforcement', () => {
    it('allows creating an event with an AVAILABLE template', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-avail',
        themeCode: 'IVORY_GARDEN',
        status: 'AVAILABLE',
      });
      (prisma.event.create as jest.Mock).mockResolvedValue({ id: 'event-1' });

      const res = await service.create('user-1', {
        title: 'Test Event',
        slug: 'test-event',
        eventDate: '2026-10-10',
        templateId: 'tpl-avail',
      });

      expect(res.id).toBe('event-1');
    });

    it('ignores client-supplied clientKey in create and generates a fresh server key', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-1',
        themeCode: 'IVORY_GARDEN',
        status: 'AVAILABLE',
      });
      (prisma.event.create as jest.Mock).mockImplementation(
        (params: { data: { content?: Record<string, unknown> } }) => ({
          id: 'event-1',
          content: params.data.content,
        }),
      );

      await service.create('user-1', {
        title: 'Test Event',
        slug: 'test',
        eventDate: '2026-10-10',
        templateId: 'tpl-1',
        content: {
          partnerOneName: 'Sarah',
          partnerTwoName: 'Michael',
          clientKey: 'attacker-injected-key-1234',
        },
      });

      const createCall = (prisma.event.create as jest.Mock).mock
        .calls[0][0] as {
        data: { content: { clientKey?: string } };
      };
      expect(createCall.data.content.clientKey).toBeDefined();
      expect(createCall.data.content.clientKey).not.toBe(
        'attacker-injected-key-1234',
      );
      expect(createCall.data.content.clientKey).toMatch(/^[a-f0-9]{24}$/);
    });

    it('rejects creating an event with a HIDDEN template with BadRequestException', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-hidden',
        themeCode: 'VELVET_LETTER',
        status: 'HIDDEN',
      });

      await expect(
        service.create('user-1', {
          title: 'Test Event',
          slug: 'test-event-hidden',
          eventDate: '2026-10-10',
          templateId: 'tpl-hidden',
        }),
      ).rejects.toThrow(
        'Template is not available for new usage (status: HIDDEN)',
      );
    });

    it('rejects creating an event with an ARCHIVED template with BadRequestException', async () => {
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-archived',
        themeCode: 'CLASSIC_LETTER',
        status: 'ARCHIVED',
      });

      await expect(
        service.create('user-1', {
          title: 'Test Event',
          slug: 'test-event-archived',
          eventDate: '2026-10-10',
          templateId: 'tpl-archived',
        }),
      ).rejects.toThrow(
        'Template is not available for new usage (status: ARCHIVED)',
      );
    });

    it('allows editing an event retaining its current HIDDEN template', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-hidden',
        content: null,
        template: { themeCode: 'VELVET_LETTER' },
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Updated Title',
        templateId: 'tpl-hidden',
      });

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        title: 'Updated Title',
        templateId: 'tpl-hidden', // unchanged
      });

      expect(res.title).toBe('Updated Title');
      expect(prisma.template.findUnique).not.toHaveBeenCalled();
    });

    it('allows editing an event retaining its current ARCHIVED template', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-archived',
        content: null,
        template: { themeCode: 'CLASSIC_LETTER' },
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Updated Title',
        templateId: 'tpl-archived',
      });

      const res = await service.update('event-1', 'admin-1', Role.ADMIN, {
        title: 'Updated Title',
        templateId: 'tpl-archived', // unchanged
      });

      expect(res.title).toBe('Updated Title');
      expect(prisma.template.findUnique).not.toHaveBeenCalled();
    });

    it('rejects switching template to a HIDDEN template with BadRequestException', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-old',
        content: null,
      });
      (prisma.media.count as jest.Mock).mockResolvedValue(0);
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-hidden',
        themeCode: 'VELVET_LETTER',
        status: 'HIDDEN',
      });

      await expect(
        service.update('event-1', 'admin-1', Role.ADMIN, {
          templateId: 'tpl-hidden',
        }),
      ).rejects.toThrow(
        'Template is not available for new usage (status: HIDDEN)',
      );
    });

    it('rejects switching template to an ARCHIVED template with BadRequestException', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-old',
        content: null,
      });
      (prisma.media.count as jest.Mock).mockResolvedValue(0);
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        id: 'tpl-archived',
        themeCode: 'CLASSIC_LETTER',
        status: 'ARCHIVED',
      });

      await expect(
        service.update('event-1', 'admin-1', Role.ADMIN, {
          templateId: 'tpl-archived',
        }),
      ).rejects.toThrow(
        'Template is not available for new usage (status: ARCHIVED)',
      );
    });
  });

  describe('event lifecycle & restore state machine', () => {
    it('rejects generic PATCH on an ARCHIVED event with 409 Conflict', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-archived-1',
        status: 'ARCHIVED',
        templateId: 'tpl-1',
      });

      await expect(
        service.update('event-archived-1', 'admin-1', Role.ADMIN, {
          title: 'Should Fail',
        }),
      ).rejects.toThrow(
        'Archived events cannot be modified. Restore the event first.',
      );
    });

    it('rejects generic PATCH trying to set status to ARCHIVED directly', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
        templateId: 'tpl-1',
      });

      await expect(
        service.update('event-1', 'admin-1', Role.ADMIN, {
          status: 'ARCHIVED',
        }),
      ).rejects.toThrow('Archiving must be performed via archive action');
    });

    it('restores ARCHIVED event strictly to DRAFT preserving child identity', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'ARCHIVED',
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
      });

      const res = await service.restore('event-1', 'admin-1', Role.ADMIN);

      expect(res.success).toBe(true);
      expect(res.data.status).toBe('DRAFT');
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'event-1' },
          data: { status: 'DRAFT', familyScannerEnabled: false },
        }),
      );
    });

    it('rejects restoring an event that is already DRAFT with 409 Conflict', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
      });

      await expect(
        service.restore('event-1', 'admin-1', Role.ADMIN),
      ).rejects.toThrow(
        'Only archived events can be restored. Current status is DRAFT.',
      );
    });

    it('rejects restoring an event that is already PUBLISHED with 409 Conflict', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
      });

      await expect(
        service.restore('event-1', 'admin-1', Role.ADMIN),
      ).rejects.toThrow(
        'Only archived events can be restored. Current status is PUBLISHED.',
      );
    });

    it('returns opaque 404 NotFound when non-owner ADMIN attempts restore', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.restore('event-other-tenant', 'admin-1', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
    });

    it('allows SUPER_ADMIN to restore an event regardless of owner', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'ARCHIVED',
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'DRAFT',
      });

      const res = await service.restore(
        'event-1',
        'super-admin-1',
        Role.SUPER_ADMIN,
      );

      expect(res.success).toBe(true);
      expect(prisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'event-1' }, // not scoped to userId
        }),
      );
    });

    it('renders existing PUBLISHED event even if bound template is HIDDEN in DB', async () => {
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-hidden-tpl',
        title: 'Event With Hidden Template',
        status: 'PUBLISHED',
        eventDate: futureDate,
        slug: 'hidden-tpl-event',
        content: null,
        template: {
          themeCode: 'VELVET_LETTER',
          config: null,
        },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);

      const res = await service.resolvePublic('hidden-tpl-event');

      expect(res).toBeDefined();
      expect(res.template?.themeCode).toBe('VELVET_LETTER');
    });

    it('renders existing PUBLISHED event even if bound template is ARCHIVED in DB', async () => {
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-archived-tpl',
        title: 'Event With Archived Template',
        status: 'PUBLISHED',
        eventDate: futureDate,
        slug: 'archived-tpl-event',
        content: null,
        template: {
          themeCode: 'CLASSIC_LETTER',
          config: null,
        },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);

      const res = await service.resolvePublic('archived-tpl-event');

      expect(res).toBeDefined();
      expect(res.template?.themeCode).toBe('CLASSIC_LETTER');
    });

    it('preserves couple names and strips _mediaFallback (>64 KiB) and (Draf Klien #...) tag in resolvePublic', async () => {
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      const largeBase64 = 'A'.repeat(90 * 1024); // > 64 KiB
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-amila-raiswa',
        title: 'Pernikahan Amila & Raiswa (Draf Klien #IRV-59DA78)',
        description: 'Undangan Pernikahan',
        status: 'PUBLISHED',
        eventDate: futureDate,
        locationDetails: 'Bandung',
        slug: 'amila-raiswa-59da78',
        content: {
          partnerOneName: 'Amila',
          partnerTwoName: 'Raiswa',
          timeZone: 'Asia/Jakarta',
          _mediaFallback: {
            'events/event-amila-raiswa/hero.jpg': largeBase64,
          },
        },
        template: {
          themeCode: 'OPALINE_NOCTURNE',
          config: null,
        },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([
        { id: 'media-hero', type: 'PHOTO', slot: 'hero', order: 0 },
      ]);

      const res = await service.resolvePublic('amila-raiswa-59da78');

      expect(res.event.title).toBe('Pernikahan Amila & Raiswa');
      expect(res.event.content).not.toBeNull();
      expect(res.event.content).toEqual(
        expect.objectContaining({
          partnerOneName: 'Amila',
          partnerTwoName: 'Raiswa',
          timeZone: 'Asia/Jakarta',
        }),
      );
      expect(
        (res.event.content as Record<string, unknown>)._mediaFallback,
      ).toBeUndefined();
    });
  });

  describe('public wishes (Fitur Ucapan & Doa)', () => {
    const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

    it('creates a wish successfully when event is published', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        eventDate: futureDate,
      });

      const now = new Date();
      (prisma.wish.create as jest.Mock).mockResolvedValue({
        id: 'wish-1',
        name: 'Budi Santoso',
        message: 'Barakallahu lakuma, selamat berbahagia!',
        createdAt: now,
      });

      const res = await service.createPublicWish('test-slug', {
        name: '  <b>Budi Santoso</b>  ',
        message: '  Barakallahu lakuma, selamat berbahagia!  ',
      });

      expect(prisma.wish.create).toHaveBeenCalledWith({
        data: {
          eventId: 'event-1',
          name: 'Budi Santoso',
          message: 'Barakallahu lakuma, selamat berbahagia!',
        },
        select: {
          id: true,
          name: true,
          message: true,
          createdAt: true,
        },
      });

      expect(res.name).toBe('Budi Santoso');
      expect(res.message).toBe('Barakallahu lakuma, selamat berbahagia!');
    });

    it('rejects wish submission if name or message is empty after sanitization', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        eventDate: futureDate,
      });

      let thrown: any = null;
      try {
        await service.createPublicWish('test-slug', {
          name: '<script></script>',
          message: 'Selamat!',
        });
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(BadRequestException);
    });

    it('retrieves public wishes list and total count', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        eventDate: futureDate,
      });

      const now = new Date();
      (prisma.wish.count as jest.Mock).mockResolvedValue(1);
      (prisma.wish.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'wish-1',
          name: 'Siti',
          message: 'Happy wedding!',
          createdAt: now,
        },
      ]);

      const res = await service.getPublicWishes('test-slug', 10);
      expect(res.total).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(res.items[0].name).toBe('Siti');
    });

    it('retrieves admin wishes with search and pagination', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
        title: 'Wedding Event',
      });

      const now = new Date();
      (prisma.wish.count as jest.Mock).mockResolvedValue(1);
      (prisma.wish.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'wish-1',
          name: 'Budi Santoso',
          message: 'Selamat menempuh hidup baru!',
          createdAt: now,
        },
      ]);

      const res = await service.getAdminWishes(
        'event-1',
        'user-1',
        Role.ADMIN,
        { search: 'Budi', page: 1, limit: 10 },
      );

      expect(res.total).toBe(1);
      expect(res.items[0].name).toBe('Budi Santoso');
      expect(res.items[0].message).toBe('Selamat menempuh hidup baru!');
    });

    it('deletes a wish successfully', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
      });
      (prisma.wish.findFirst as jest.Mock).mockResolvedValue({
        id: 'wish-1',
        name: 'Spammer',
      });
      (prisma.wish.delete as jest.Mock).mockResolvedValue({
        id: 'wish-1',
      });

      const res = await service.deleteWish(
        'event-1',
        'wish-1',
        'user-1',
        Role.ADMIN,
      );

      expect(res.success).toBe(true);
      expect(prisma.wish.delete).toHaveBeenCalledWith({
        where: { id: 'wish-1' },
      });
    });

    it('throws NotFoundException when deleting non-existent wish', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'event-1',
      });
      (prisma.wish.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.deleteWish('event-1', 'nonexistent', 'user-1', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('createPublicDraft package pricing & options snapshot', () => {
    beforeEach(() => {
      (
        prisma.template as unknown as { findFirst: jest.Mock }
      ).findFirst.mockResolvedValue({
        id: 'tpl-1',
        name: 'Ivory Garden',
        themeCode: 'IVORY_GARDEN',
        status: 'AVAILABLE',
      });
      (
        prisma.user as unknown as { findFirst: jest.Mock }
      ).findFirst.mockResolvedValue({
        id: 'super-admin-1',
      });
      (prisma.event.create as jest.Mock).mockResolvedValue({
        id: 'ev-draft-1',
        slug: 'romeo-juliet-123456',
        title: 'Pernikahan Romeo & Juliet',
        status: 'DRAFT',
      });
      (
        prisma.order as unknown as { create: jest.Mock }
      ).create.mockResolvedValue({
        id: 'ord-draft-1',
      });
    });

    it('defaults to UNSELECTED with priceAmount 0 when packageCode is omitted', async () => {
      await service.createPublicDraft({
        themeCode: 'IVORY_GARDEN',
        clientName: 'Romeo',
        clientWhatsapp: '081234567890',
        content: {
          partnerOneName: 'Romeo',
          partnerTwoName: 'Juliet',
        },
      }, 'client-1');

      const orderCreateMock = (prisma.order as unknown as { create: jest.Mock })
        .create;
      expect(orderCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            packageCode: 'UNSELECTED',
            priceAmount: 0,
            pricingVersion: 1,
            options: expect.objectContaining({
              computedTotal: 0,
              entitlements: expect.objectContaining({
                maxGuests: 50,
              }),
            }),
          }),
        }),
      );
    });

    it('gives the invitation and its order to the signed-in client', async () => {
      await service.createPublicDraft(
        {
          themeCode: 'IVORY_GARDEN',
          clientName: 'Romeo',
          clientWhatsapp: '081234567890',
          content: {},
          clientAccountId: 'somebody-else',
        } as never,
        'client-1',
      );

      for (const create of [prisma.event.create, prisma.order.create]) {
        expect(create as jest.Mock).toHaveBeenLastCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ clientAccountId: 'client-1' }),
          }),
        );
      }
    });

    it('stores nothing when the client has too many inactive invitations', async () => {
      (prisma.$queryRaw as jest.Mock).mockImplementation(
        (sql: TemplateStringsArray) =>
          Promise.resolve(
            sql.join('?').includes('FROM events')
              ? [1, 2, 3, 4, 5].map((id) => ({ id }))
              : [],
          ),
      );
      const refused = await service
        .createPublicDraft(
          {
            themeCode: 'IVORY_GARDEN',
            clientName: 'Romeo',
            clientWhatsapp: '081234567890',
            content: {},
          },
          'client-1',
        )
        .catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(BadRequestException);
      expect((refused as BadRequestException).getResponse()).toMatchObject({
        code: 'DRAFT_LIMIT',
      });
      expect(prisma.event.create).not.toHaveBeenCalled();
    });

    it('computes server-side price and snapshot for preset packages and CUSTOM options, ignoring any client price tamper', async () => {
      const tamperedDto = {
        themeCode: 'IVORY_GARDEN',
        clientName: 'Romeo',
        clientWhatsapp: '081234567890',
        packageCode: 'SIGNATURE' as const,
        priceAmount: 1000,
        total: 1000,
        options: {
          extraPetugas: 1,
          extraHoursPerPetugas: 2,
          capacityTier: 600 as const,
        },
        content: {
          partnerOneName: 'Romeo',
          partnerTwoName: 'Juliet',
        },
      };

      await service.createPublicDraft(tamperedDto, 'client-1');

      // SIGNATURE (499_000) + capacity upgrade 300->600 (449_000 - 299_000 = 150_000)
      // + 1 extra petugas (80_000) + (2+1=3 petugas * 2 extra hours * 15_000 = 90_000) = 819_000
      const orderCreateMock = (prisma.order as unknown as { create: jest.Mock })
        .create;
      expect(orderCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            packageCode: 'SIGNATURE',
            priceAmount: 819_000,
            pricingVersion: 1,
            options: expect.objectContaining({
              computedTotal: 819_000,
              entitlements: expect.objectContaining({
                maxGuests: 600,
                petugasCount: 3,
                extraHoursPerPetugas: 2,
                akrilikQris: true,
                gladiH1: true,
                googleSheetLive: true,
              }),
            }),
          }),
        }),
      );
    });

    it('rolls back event creation and throws clear BadRequestException when order creation fails in transaction', async () => {
      const persistedEvents: unknown[] = [];
      (prisma.$transaction as jest.Mock).mockImplementationOnce(
        async (cb: (tx: PrismaService) => Promise<unknown>) => {
          const stagedEvents: unknown[] = [];
          const txMock = {
            ...prisma,
            event: {
              ...prisma.event,
              create: jest.fn().mockImplementation((args: unknown) => {
                const created = {
                  id: 'ev-rolled-back',
                  slug: 'romeo-juliet-rollback',
                  title: 'Pernikahan Romeo & Juliet',
                  status: 'DRAFT',
                  args,
                };
                stagedEvents.push(created);
                return Promise.resolve(created);
              }),
            },
            order: {
              create: jest
                .fn()
                .mockRejectedValue(new Error('Unique constraint on order')),
            },
          } as unknown as PrismaService;

          const res = await cb(txMock);
          persistedEvents.push(...stagedEvents);
          return res;
        },
      );

      await expect(
        service.createPublicDraft({
          themeCode: 'IVORY_GARDEN',
          clientName: 'Romeo',
          clientWhatsapp: '081234567890',
          packageCode: 'SACRED',
          content: {
            partnerOneName: 'Romeo',
            partnerTwoName: 'Juliet',
          },
        }, 'client-1'),
      ).rejects.toThrow(/Gagal menyimpan draf dan pesanan ke server/);

      // Because the transaction threw when order.create failed, no event was committed
      expect(persistedEvents).toHaveLength(0);
    });

    it('fails with ServiceUnavailableException (503) when master pricing configuration cannot be read', async () => {
      (
        prisma as unknown as {
          masterPricingConfig: { findFirst: jest.Mock };
          activityLog: { findFirst: jest.Mock };
        }
      ).masterPricingConfig = {
        findFirst: jest
          .fn()
          .mockRejectedValue(new Error('Master pricing unreachable')),
      };
      (
        prisma as unknown as {
          activityLog: { findFirst: jest.Mock };
        }
      ).activityLog = {
        findFirst: jest
          .fn()
          .mockRejectedValue(new Error('Activity log unreachable')),
      };

      let caughtError: unknown;
      try {
        await service.createPublicDraft({
          themeCode: 'IVORY_GARDEN',
          clientName: 'Romeo',
          clientWhatsapp: '081234567890',
          packageCode: 'SACRED',
          content: {
            partnerOneName: 'Romeo',
            partnerTwoName: 'Juliet',
          },
        }, 'client-1');
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).toBeDefined();
      expect((caughtError as { status?: number }).status).toBe(503);
      expect((caughtError as Error).message).toMatch(
        /konfigurasi harga master tidak dapat dibaca \(Gagal membaca konfigurasi harga master dari database: Master pricing unreachable\)/,
      );
    });

    it('accepts special qris photo slot on any template and returns honest savedPhotosCount and droppedPhotosCount when invalid photos are dropped', async () => {
      const validPngBase64 =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const validDataUrl = `data:image/png;base64,${validPngBase64}`;

      const mediaStorage = (
        service as unknown as {
          mediaStorageService: {
            generateKey: jest.Mock;
            writeFile: jest.Mock;
          };
        }
      ).mediaStorageService;
      mediaStorage.generateKey = jest
        .fn()
        .mockReturnValue('events/ev-draft-1/qris.png');
      (
        prisma.media as unknown as { create: jest.Mock }
      ).create.mockResolvedValue({
        id: 'media-qris-1',
      });

      const res = await service.createPublicDraft({
        themeCode: 'IVORY_GARDEN',
        clientName: 'Romeo',
        clientWhatsapp: '081234567890',
        packageCode: 'SACRED',
        content: {
          partnerOneName: 'Romeo',
          partnerTwoName: 'Juliet',
        },
        photos: [
          { slot: 'qris', dataUrl: validDataUrl, order: 0 },
          { slot: 'unknown-slot', dataUrl: validDataUrl, order: 0 },
          { slot: 'hero', dataUrl: 'data:image/png;base64,NOT_A_REAL_PNG', order: 0 },
        ],
      }, 'client-1');

      expect(res.savedPhotosCount).toBe(1);
      expect(res.droppedPhotosCount).toBe(2);
      expect(
        (prisma.media as unknown as { create: jest.Mock }).create,
      ).toHaveBeenCalledTimes(1);
      expect(
        (prisma.media as unknown as { create: jest.Mock }).create,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            slot: 'qris',
          }),
        }),
      );
    });
  });

  describe('orders from a studio template', () => {
    it('keeps the couple names, the gift account and the photos', async () => {
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const dataUrl = `data:image/png;base64,${png}`;
      (prisma.template.findFirst as jest.Mock).mockResolvedValue({
        id: 'tpl-studio',
        name: 'Senja Danau',
        themeCode: 'SENJA_DANAU',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
      });
      (prisma.template.findUnique as jest.Mock).mockResolvedValue({
        renderer: 'GENERIC',
        config: { version: 1 },
      });
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'admin-1' });
      (prisma.event.create as jest.Mock).mockResolvedValue({
        id: 'ev-studio',
        slug: 'amira-reza-abc123',
        title: 'Pernikahan Amira & Reza',
        status: 'DRAFT',
      });
      (prisma.order.create as jest.Mock).mockResolvedValue({ id: 'ord-1' });
      const storage = (
        service as unknown as {
          mediaStorageService: { generateKey: jest.Mock };
        }
      ).mediaStorageService;
      storage.generateKey = jest.fn().mockReturnValue('media/foto.png');
      (prisma.media.create as jest.Mock).mockResolvedValue({ id: 'media-1' });

      const res = await service.createPublicDraft({
        themeCode: 'SENJA_DANAU',
        clientName: 'Amira',
        clientWhatsapp: '081234567890',
        content: {
          partnerOneName: 'Amira',
          partnerTwoName: 'Reza',
          giftAccounts: [
            { bankName: 'BCA', accountNumber: '123', accountHolder: 'Amira' },
          ],
        },
        photos: [
          { slot: 'hero', dataUrl, order: 0 },
          { slot: 'gallery', dataUrl, order: 0 },
          { slot: 'bride', dataUrl, order: 0 },
        ],
      }, 'client-1');

      const data = (prisma.event.create as jest.Mock).mock.calls[0][0].data;
      expect(data.content).toMatchObject({
        partnerOneName: 'Amira',
        partnerTwoName: 'Reza',
        giftAccounts: [
          { bankName: 'BCA', accountNumber: '123', accountHolder: 'Amira' },
        ],
      });
      expect(data.slug).toMatch(/^amira-reza-/);
      expect(data.title).toContain('Amira & Reza');
      expect(
        (prisma.media.create as jest.Mock).mock.calls.map(
          ([arg]: [{ data: { slot: string } }]) => arg.data.slot,
        ),
      ).toEqual(['hero', 'gallery']);
      expect(res.savedPhotosCount).toBe(2);
    });

    it('lets an admin save the couple data on a studio event', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'ev-studio',
        title: 'Pernikahan',
        status: 'DRAFT',
        templateId: 'tpl-studio',
        content: null,
        template: { themeCode: 'SENJA_DANAU', renderer: 'GENERIC' },
      });
      (prisma.event.update as jest.Mock).mockResolvedValue({
        id: 'ev-studio',
        content: {},
      });
      await service.update('ev-studio', 'admin-1', Role.SUPER_ADMIN, {
        content: { partnerOneName: 'Amira', partnerTwoName: 'Reza' },
      });
      expect(
        (prisma.event.update as jest.Mock).mock.calls[0][0].data.content,
      ).toMatchObject({ partnerOneName: 'Amira', partnerTwoName: 'Reza' });
    });

    it('shows the couple data on the public page', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue({
        id: 'ev-studio',
        title: 'Pernikahan',
        status: 'PUBLISHED',
        eventDate: new Date(Date.now() + 864000000),
        slug: 'amira-reza',
        content: { partnerOneName: 'Amira', partnerTwoName: 'Reza' },
        template: {
          themeCode: 'SENJA_DANAU',
          renderer: 'GENERIC',
          config: null,
        },
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);
      const res = await service.resolvePublic('amira-reza');
      expect(res.event.content).toMatchObject({ partnerOneName: 'Amira' });
    });
  });

  describe('design copy of studio events', () => {
    const studio = {
      id: 'tpl-studio',
      name: 'Senja Danau',
      themeCode: 'SENJA_DANAU',
      renderer: 'GENERIC',
      status: 'AVAILABLE',
      config: { version: 1 },
    };
    const coded = {
      id: 'tpl-coded',
      name: 'Aetheria',
      themeCode: 'AETHERIA',
      renderer: 'CODED',
      status: 'AVAILABLE',
      config: null,
    };
    let steps: string[];
    let deleteFile: jest.Mock;

    beforeEach(() => {
      steps = [];
      deleteFile = jest.fn().mockResolvedValue(undefined);
      (
        service as unknown as {
          mediaStorageService: { deleteFile: jest.Mock };
        }
      ).mediaStorageService.deleteFile = deleteFile;
      const byId = ({ where }: { where: { id: string } }) =>
        Promise.resolve([studio, coded].find((t) => t.id === where.id) ?? null);
      (prisma.template.findUnique as jest.Mock).mockImplementation(byId);
      (prisma.$queryRaw as jest.Mock).mockImplementation(
        (strings: TemplateStringsArray, id: string) => {
          const sql = strings.join('?');
          if (sql.includes('FROM templates')) steps.push(`lock ${id}`);
          return Promise.resolve(
            sql.includes('FROM event_design_assets')
              ? [{ storage_key: 'media/lama.png' }]
              : [],
          );
        },
      );
      const step = (name: string, result: unknown) => () => {
        steps.push(name);
        return Promise.resolve(result);
      };
      const event = { id: 'ev-1', slug: 's', title: 'T', status: 'DRAFT' };
      (prisma.event.create as jest.Mock).mockImplementation(
        step('event', event),
      );
      (prisma.event.update as jest.Mock).mockImplementation(
        step('event', { ...event, content: null }),
      );
      (prisma.order.create as jest.Mock).mockImplementation(
        step('order', { id: 'ord-1' }),
      );
      (prisma.eventDesignVersion.create as jest.Mock).mockImplementation(
        step('copy', {}),
      );
      (prisma.eventDesignVersion.deleteMany as jest.Mock).mockImplementation(
        step('remove design', { count: 1 }),
      );
    });

    const dto = { title: 'T', slug: 's', eventDate: '2027-01-01' };

    it('create locks the template, then creates the event and its copy together', async () => {
      await service.create('admin-1', { ...dto, templateId: studio.id });
      expect(steps).toEqual(['lock tpl-studio', 'event', 'copy']);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(
        (prisma.eventDesignVersion.create as jest.Mock).mock.calls[0][0].data,
      ).toMatchObject({ eventId: 'ev-1', createdBy: 'admin-1' });
    });

    it('create keeps the old path for a coded template', async () => {
      await service.create('admin-1', { ...dto, templateId: coded.id });
      expect(steps).toEqual(['event']);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    const order = {
      themeCode: 'SENJA_DANAU',
      clientName: 'Amira',
      clientWhatsapp: '081234567890',
      content: { partnerOneName: 'Amira', partnerTwoName: 'Reza' },
    };

    it('an order copies the design inside its own transaction', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue(studio);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'a' });
      await service.createPublicDraft(order, 'client-1');
      expect(steps).toEqual(['lock tpl-studio', 'event', 'order', 'copy']);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('an order fails as a whole when the copy fails', async () => {
      (prisma.template.findFirst as jest.Mock).mockResolvedValue(studio);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'a' });
      let committed = false;
      (prisma.$transaction as jest.Mock).mockImplementation(
        async (run: (tx: PrismaService) => Promise<unknown>) => {
          const result = await run(prisma);
          committed = true;
          return result;
        },
      );
      (prisma.eventDesignVersion.create as jest.Mock).mockRejectedValue(
        new Error('copy failed'),
      );
      await expect(service.createPublicDraft(order, 'client-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(committed).toBe(false);
    });

    const changeTemplate = (from: typeof coded, to: string | null) => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({
        id: 'ev-1',
        title: 'T',
        status: 'DRAFT',
        templateId: from.id,
        content: null,
        template: { themeCode: from.themeCode, renderer: from.renderer },
      });
      (prisma.media.count as jest.Mock).mockResolvedValue(0);
      return service.update('ev-1', 'admin-1', Role.SUPER_ADMIN, {
        templateId: to,
      } as Parameters<typeof service.update>[3]);
    };

    it('changing to another studio template replaces the design and frees its files', async () => {
      const other = { ...studio, id: 'tpl-lain' };
      await changeTemplate(other as unknown as typeof coded, studio.id);
      expect(steps).toEqual([
        'lock tpl-studio',
        'event',
        'remove design',
        'copy',
      ]);
      expect(deleteFile.mock.calls).toEqual([['media/lama.png']]);
    });

    it('changing to a coded template only removes the design', async () => {
      await changeTemplate(studio as unknown as typeof coded, coded.id);
      expect(steps).toEqual(['event', 'remove design']);
    });

    it('keeps a file that another invitation shares', async () => {
      (prisma.eventDesignAsset.findMany as jest.Mock).mockResolvedValue([
        { storageKey: 'media/lama.png' },
      ]);
      await changeTemplate(studio as unknown as typeof coded, coded.id);
      expect(deleteFile).not.toHaveBeenCalled();
    });

    describe('without a template', () => {
      const event = {
        id: 'ev-1',
        title: 'T',
        slug: 's',
        status: 'DRAFT',
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
        templateId: null,
        content: null,
        template: null,
      };
      const content = { partnerOneName: 'Amira', partnerTwoName: 'Reza' };
      const designs = (...statuses: string[]) =>
        (prisma.eventDesignVersion.findFirst as jest.Mock).mockImplementation(
          ({ where }: { where: { status?: string } }) =>
            Promise.resolve(
              statuses.some((s) => !where.status || s === where.status)
                ? {
                    id: 'v1',
                    config: { version: 1 },
                    assets: [],
                    event: { designAssets: [] },
                  }
                : null,
            ),
        );
      const update = (dto: object) => {
        (prisma.event.findFirst as jest.Mock).mockResolvedValue(event);
        (prisma.media.count as jest.Mock).mockResolvedValue(0);
        return service.update('ev-1', 'admin-1', Role.SUPER_ADMIN, dto);
      };

      it('accepts content once the event has a design of its own', async () => {
        await expect(update({ content })).rejects.toThrow(BadRequestException);
        designs('DRAFT');
        await update({ content });
        expect(
          (prisma.event.update as jest.Mock).mock.calls[0][0].data.content,
        ).toMatchObject(content);
      });

      it('goes live only after its design does', async () => {
        designs('DRAFT');
        await expect(update({ status: 'PUBLISHED' })).rejects.toThrow(
          new ConflictException('Tayangkan desain undangan dulu.'),
        );
        expect(prisma.event.update).not.toHaveBeenCalled();
        designs('DRAFT', 'PUBLISHED');
        await update({ status: 'PUBLISHED' });
        designs();
        await update({ status: 'PUBLISHED' });
        expect(prisma.event.update).toHaveBeenCalledTimes(2);
      });

      it('drops its own design when it moves to a coded template', async () => {
        await update({ templateId: coded.id });
        expect(steps).toEqual(['event', 'remove design']);
      });

      it('tells the admin whether the event has a design of its own', async () => {
        (prisma.event.findFirst as jest.Mock).mockResolvedValue(event);
        const find = () => service.findOne('ev-1', 'a', Role.SUPER_ADMIN);
        expect((await find()).usesOwnDesign).toBe(false);
        designs('DRAFT');
        expect((await find()).usesOwnDesign).toBe(true);
        (prisma.event.findFirst as jest.Mock).mockResolvedValue({
          ...event,
          templateId: studio.id,
        });
        expect((await find()).usesOwnDesign).toBe(false);
      });

      it('shows guests its design together with its content', async () => {
        (prisma.event.findUnique as jest.Mock).mockResolvedValue({
          ...event,
          status: 'PUBLISHED',
          content,
        });
        (prisma.media.findMany as jest.Mock).mockResolvedValue([]);
        designs('DRAFT');
        const before = await service.resolvePublic('s');
        expect(before.template).toBeNull();
        expect(before.event.content).toBeNull();
        designs('PUBLISHED');
        const after = await service.resolvePublic('s');
        expect(after.template?.themeCode).toBe('GENERIC');
        expect(after.event.content).toMatchObject(content);
      });
    });

    it('changing between coded templates touches no design', async () => {
      await changeTemplate({ ...coded, id: 'tpl-x' }, coded.id);
      expect(steps).toEqual(['event']);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('public draft content sanitizing (M5)', () => {
    type Sanitizer = (
      raw: Record<string, unknown>,
      themeCode: string,
    ) => Record<string, unknown>;
    const sanitize = (raw: Record<string, unknown>) =>
      (
        service as unknown as { sanitizeClientDraftContent: Sanitizer }
      ).sanitizeClientDraftContent(raw, 'ROYAL_VELVET');

    it('strips HTML angle brackets and control characters from partner names', () => {
      const out = sanitize({
        partnerOneName: '<img src=x onerror=alert(1)>',
        partnerTwoName: 'Juli\u0000et\n',
      });
      expect(out.partnerOneName).toBe('img src=x onerror=alert(1)');
      expect(out.partnerTwoName).toBe('Juliet');
    });

    it('strips HTML angle brackets from gift account fields', () => {
      const out = sanitize({
        partnerOneName: 'Romeo',
        partnerTwoName: 'Juliet',
        giftAccounts: [
          {
            bankName: '<b>BCA</b>',
            accountNumber: '123<script>',
            accountHolder: 'Romeo <svg onload=x>',
          },
        ],
      });
      expect(out.giftAccounts).toEqual([
        {
          bankName: 'bBCA/b',
          accountNumber: '123script',
          accountHolder: 'Romeo svg onload=x',
        },
      ]);
    });

    it('keeps valid names unchanged', () => {
      const out = sanitize({
        partnerOneName: "Siti Nur'aini",
        partnerTwoName: 'Bagas & Co.',
      });
      expect(out.partnerOneName).toBe("Siti Nur'aini");
      expect(out.partnerTwoName).toBe('Bagas & Co.');
    });
  });
});
