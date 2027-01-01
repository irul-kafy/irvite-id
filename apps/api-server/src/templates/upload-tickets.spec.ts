import {
  BadRequestException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  assertTicketOwner,
  signUploadTicket,
  verifyUploadTicket,
  type UploadTicketClaims,
} from './upload-tickets';
import { UploadTicketsDto } from './dto/upload-tickets.dto';
import { TemplatesService } from './templates.service';
import { TEMPLATE_PACKAGE_LIMITS } from './template-package';

const TEST_SECRET = 'test-upload-ticket-secret-at-least-32-chars!!';
const TEMPLATE_ID = '11111111-2222-4333-8444-555555555555';

describe('upload-tickets (Task 1)', () => {
  describe('signUploadTicket & verifyUploadTicket', () => {
    const baseClaims: UploadTicketClaims = {
      storageKey: 'media/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.mp4',
      slot: 'video',
      order: 0,
      templateId: TEMPLATE_ID,
      contentType: 'video/mp4',
      exp: 2_000_000_000_000,
    };

    it('returns identical claims after signing and verifying', () => {
      const ticket = signUploadTicket(baseClaims, TEST_SECRET);
      expect(ticket.split('.')).toHaveLength(2);
      const verified = verifyUploadTicket(
        ticket,
        TEST_SECRET,
        1_900_000_000_000,
      );
      expect(verified).toEqual(baseClaims);
    });

    it('rejects a ticket when a single signature character is altered', () => {
      const ticket = signUploadTicket(baseClaims, TEST_SECRET);
      const [payload, sig] = ticket.split('.');
      const flippedChar = sig[0] === 'a' ? 'b' : 'a';
      const tampered = `${payload}.${flippedChar}${sig.slice(1)}`;

      expect(() =>
        verifyUploadTicket(tampered, TEST_SECRET, 1_900_000_000_000),
      ).toThrow(new BadRequestException('upload ticket is invalid or expired'));
    });

    it('rejects an expired ticket', () => {
      const ticket = signUploadTicket(baseClaims, TEST_SECRET);
      expect(() =>
        verifyUploadTicket(ticket, TEST_SECRET, baseClaims.exp + 1),
      ).toThrow(new BadRequestException('upload ticket is invalid or expired'));
    });

    it('rejects a ticket verified with a different secret', () => {
      const ticket = signUploadTicket(baseClaims, TEST_SECRET);
      expect(() =>
        verifyUploadTicket(
          ticket,
          'another-different-secret-at-least-32-chars!!',
          1_900_000_000_000,
        ),
      ).toThrow(new BadRequestException('upload ticket is invalid or expired'));
    });
  });

  describe('owner of a ticket', () => {
    const EVENT_A = 'aaaaaaaa-0000-4000-8000-000000000001';
    const EVENT_B = 'aaaaaaaa-0000-4000-8000-000000000002';
    const claims: UploadTicketClaims = {
      storageKey: 'media/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.png',
      slot: 'image',
      order: 0,
      templateId: null,
      contentType: 'image/png',
      exp: 2_000_000_000_000,
    };
    const verified = (extra: Partial<UploadTicketClaims>) =>
      verifyUploadTicket(
        signUploadTicket({ ...claims, ...extra }, TEST_SECRET),
        TEST_SECRET,
        1_900_000_000_000,
      );
    const refused = new BadRequestException(
      'upload ticket is invalid or expired',
    );

    it('accepts an event ticket only for that event', () => {
      const ticket = verified({ eventId: EVENT_A });
      expect(ticket.eventId).toBe(EVENT_A);
      expect(() =>
        assertTicketOwner(ticket, { templateId: null, eventId: EVENT_A }),
      ).not.toThrow();
      for (const owner of [
        { templateId: null, eventId: EVENT_B },
        { templateId: TEMPLATE_ID, eventId: null },
        { templateId: null, eventId: null },
      ]) {
        expect(() => assertTicketOwner(ticket, owner)).toThrow(refused);
      }
    });

    it('refuses template and package tickets for an event', () => {
      const owner = { templateId: null, eventId: EVENT_A };
      expect(() =>
        assertTicketOwner(verified({ templateId: TEMPLATE_ID }), owner),
      ).toThrow(refused);
      expect(() => assertTicketOwner(verified({}), owner)).toThrow(refused);
    });

    it('still accepts a ticket issued before tickets had an event', () => {
      expect(() =>
        assertTicketOwner(verified({ templateId: TEMPLATE_ID }), {
          templateId: TEMPLATE_ID,
          eventId: null,
        }),
      ).not.toThrow();
    });

    it('refuses a ticket whose event is not a text', () => {
      expect(() => verified({ eventId: 5 as never })).toThrow(refused);
    });
  });

  describe('UploadTicketsDto validation (including R1: 0-41 files)', () => {
    it('accepts 0 files (R1)', () => {
      const dto = plainToInstance(UploadTicketsDto, { files: [] });
      const errors = validateSync(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors).toHaveLength(0);
    });

    it('rejects more than 42 files', () => {
      const files = Array.from({ length: 43 }, (_, i) => ({
        slot: 'image',
        order: i % 24,
        contentType: 'image/png',
        size: 1024,
      }));
      const dto = plainToInstance(UploadTicketsDto, { files });
      const errors = validateSync(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('TemplatesService.issueUploadTickets', () => {
    const originalSecret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET;

    let prisma: {
      template: { findUnique: jest.Mock };
      templateAsset: { findMany: jest.Mock };
    };
    let storage: {
      blobEnabled: boolean;
      generateKey: jest.Mock;
      getStoredSize: jest.Mock;
      createClientUploadToken: jest.Mock;
    };
    let service: TemplatesService;

    beforeEach(() => {
      process.env.TEMPLATE_UPLOAD_TICKET_SECRET = TEST_SECRET;
      prisma = {
        template: {
          findUnique: jest.fn().mockResolvedValue({
            id: TEMPLATE_ID,
            name: 'Studio Demo',
            themeCode: 'STUDIO_DEMO',
            renderer: 'GENERIC',
            assets: [],
            _count: { events: 0 },
          }),
        },
        templateAsset: {
          findMany: jest.fn().mockResolvedValue([]),
        },
      };
      storage = {
        blobEnabled: true,
        generateKey: jest.fn(
          (ext: string) => `media/12345678-1234-4123-8123-123456789abc.${ext}`,
        ),
        getStoredSize: jest.fn().mockResolvedValue(0),
        createClientUploadToken: jest
          .fn()
          .mockResolvedValue('vercel_blob_client_token_mock'),
      };
      service = new TemplatesService(prisma as never, storage as never);
    });

    afterEach(() => {
      if (originalSecret === undefined) {
        delete process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
      } else {
        process.env.TEMPLATE_UPLOAD_TICKET_SECRET = originalSecret;
      }
    });

    it('returns { mode: "direct" } when blobEnabled is false', async () => {
      storage.blobEnabled = false;
      const result = await service.issueUploadTickets({
        files: [
          {
            slot: 'video',
            order: 0,
            contentType: 'video/mp4',
            size: 10 * 1024 * 1024,
          },
        ],
      });
      expect(result).toEqual({ mode: 'direct' });
      expect(storage.createClientUploadToken).not.toHaveBeenCalled();
    });

    it('R1: returns { mode: "direct" } for 0 files in direct mode and { mode: "blob", files: [] } in blob mode', async () => {
      storage.blobEnabled = false;
      await expect(service.issueUploadTickets({ files: [] })).resolves.toEqual({
        mode: 'direct',
      });

      storage.blobEnabled = true;
      await expect(service.issueUploadTickets({ files: [] })).resolves.toEqual({
        mode: 'blob',
        files: [],
      });
      expect(storage.createClientUploadToken).not.toHaveBeenCalled();
    });

    it('issues storageKey, clientToken, and verifiable ticket for a 30 MB video in blob mode', async () => {
      const videoLimit = TEMPLATE_PACKAGE_LIMITS.videoBytes;
      const result = await service.issueUploadTickets({
        files: [
          {
            slot: 'video',
            order: 0,
            contentType: 'video/mp4',
            size: videoLimit,
          },
        ],
      });

      expect(result.mode).toBe('blob');
      if (result.mode !== 'blob') throw new Error('expected blob mode');
      expect(result.files).toHaveLength(1);
      const entry = result.files[0];
      expect(entry.storageKey).toMatch(/^media\/[0-9a-f-]{36}\.mp4$/);
      expect(entry.clientToken).toBe('vercel_blob_client_token_mock');
      expect(storage.createClientUploadToken).toHaveBeenCalledWith(
        entry.storageKey,
        'video/mp4',
        videoLimit,
      );

      const claims = verifyUploadTicket(entry.ticket, TEST_SECRET);
      expect(claims).toMatchObject({
        storageKey: entry.storageKey,
        slot: 'video',
        order: 0,
        templateId: null,
        contentType: 'video/mp4',
      });
      expect(claims.exp).toBeGreaterThan(Date.now());
    });

    it('rejects video larger than 30 MB with PayloadTooLargeException', async () => {
      await expect(
        service.issueUploadTickets({
          files: [
            {
              slot: 'video',
              order: 0,
              contentType: 'video/mp4',
              size: TEMPLATE_PACKAGE_LIMITS.videoBytes + 1,
            },
          ],
        }),
      ).rejects.toThrow(PayloadTooLargeException);
    });

    it('issues tickets for the cover and the inner catalog picture (thumbnail 0 and 1)', async () => {
      const result = await service.issueUploadTickets({
        files: [0, 1].map((order) => ({
          slot: 'thumbnail' as const,
          order,
          contentType: 'image/png',
          size: 1024,
        })),
      });
      if (result.mode !== 'blob') throw new Error('expected blob mode');
      const claims = result.files.map((file) =>
        verifyUploadTicket(file.ticket, TEST_SECRET),
      );
      expect(claims.map(({ slot, order }) => [slot, order])).toEqual([
        ['thumbnail', 0],
        ['thumbnail', 1],
      ]);
    });

    it('rejects a third catalog picture', async () => {
      await expect(
        service.issueUploadTickets({
          files: [
            {
              slot: 'thumbnail',
              order: 2,
              contentType: 'image/png',
              size: 1024,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects 4 videos', async () => {
      await expect(
        service.issueUploadTickets({
          files: [0, 1, 2, 3].map((order) => ({
            slot: 'video' as const,
            order,
            contentType: 'video/mp4',
            size: 1024,
          })),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects when stored assets + incoming exceed 150 MB for templateId, while counting replaced slot+order only once', async () => {
      prisma.templateAsset.findMany.mockResolvedValue([
        { slot: 'video', order: 0, storageKey: 'media/existing-v0.mp4' },
        { slot: 'video', order: 1, storageKey: 'media/existing-v1.mp4' },
      ]);
      storage.getStoredSize.mockImplementation((key: string) => {
        if (key === 'media/existing-v0.mp4')
          return Promise.resolve(100 * 1024 * 1024);
        if (key === 'media/existing-v1.mp4')
          return Promise.resolve(40 * 1024 * 1024);
        return Promise.resolve(0);
      });

      // Adding video order 2 (20 MB) -> 100 + 40 + 20 = 160 MB > 150 MB -> reject 413
      await expect(
        service.issueUploadTickets({
          templateId: TEMPLATE_ID,
          files: [
            {
              slot: 'video',
              order: 2,
              contentType: 'video/mp4',
              size: 20 * 1024 * 1024,
            },
          ],
        }),
      ).rejects.toThrow(PayloadTooLargeException);

      // Replacing video order 0 (20 MB) -> kept is only order 1 (40 MB) + 20 MB = 60 MB <= 150 MB -> allowed
      const replaced = await service.issueUploadTickets({
        templateId: TEMPLATE_ID,
        files: [
          {
            slot: 'video',
            order: 0,
            contentType: 'video/mp4',
            size: 20 * 1024 * 1024,
          },
        ],
      });
      expect(replaced.mode).toBe('blob');
    });

    it('builds the video order range message from TEMPLATE_PACKAGE_LIMITS.maxVideos', async () => {
      const limits = TEMPLATE_PACKAGE_LIMITS as { maxVideos: number };
      const original = limits.maxVideos;
      limits.maxVideos = 2;
      try {
        await expect(
          service.issueUploadTickets({
            files: [
              { slot: 'video', order: 2, contentType: 'video/mp4', size: 1024 },
            ],
          }),
        ).rejects.toThrow('video order must be between 0 and 1');
      } finally {
        limits.maxVideos = original;
      }
    });

    it('rejects image/gif in image slot', async () => {
      await expect(
        service.issueUploadTickets({
          files: [
            {
              slot: 'image',
              order: 0,
              contentType: 'image/gif',
              size: 1024,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('M7: refuses a ticket secret shorter than 32 characters with a neutral 503 and a server log', async () => {
      process.env.TEMPLATE_UPLOAD_TICKET_SECRET = 'x'.repeat(31);
      const logSpy = jest
        .spyOn(
          (service as unknown as { logger: { error: () => void } }).logger,
          'error',
        )
        .mockImplementation(() => undefined);
      const attempt = service.issueUploadTickets({
        files: [
          { slot: 'image', order: 0, contentType: 'image/png', size: 1024 },
        ],
      });
      await expect(attempt).rejects.toThrow(ServiceUnavailableException);
      await expect(attempt).rejects.toThrow(
        'Upload is temporarily unavailable',
      );
      await attempt.catch((error: Error) => {
        expect(error.message).not.toContain('TEMPLATE_UPLOAD_TICKET_SECRET');
      });
      expect(logSpy).toHaveBeenCalled();
      expect(storage.createClientUploadToken).not.toHaveBeenCalled();
    });

    it('throws ServiceUnavailableException when TEMPLATE_UPLOAD_TICKET_SECRET is empty in blob mode', async () => {
      delete process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
      await expect(
        service.issueUploadTickets({
          files: [
            {
              slot: 'image',
              order: 0,
              contentType: 'image/png',
              size: 1024,
            },
          ],
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
