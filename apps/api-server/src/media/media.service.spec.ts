/* eslint-disable @typescript-eslint/unbound-method */
import { Test, TestingModule } from '@nestjs/testing';
import { MediaService } from './media.service';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from './media-storage.service';
import {
  NotFoundException,
  BadRequestException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Role, MediaType } from 'database';
import * as signatureModule from './media-signature';
import { Readable } from 'stream';

jest.mock('./media-signature', () => ({
  detectSignature: jest.fn(),
}));

describe('MediaService', () => {
  let service: MediaService;
  let prisma: PrismaService;
  let storage: MediaStorageService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        {
          provide: PrismaService,
          useValue: {
            event: { findFirst: jest.fn(), update: jest.fn() },
            eventDesignVersion: {
              findFirst: jest.fn().mockResolvedValue(null),
            },
            media: {
              create: jest.fn(),
              findFirst: jest.fn(),
              findMany: jest.fn(),
              count: jest.fn(),
              update: jest.fn(),
              delete: jest.fn(),
            },
          },
        },
        {
          provide: MediaStorageService,
          useValue: {
            generateKey: jest.fn().mockReturnValue('media/test-key.jpg'),
            writeFile: jest.fn(),
            deleteFile: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<MediaService>(MediaService);
    prisma = module.get<PrismaService>(PrismaService);
    storage = module.get<MediaStorageService>(MediaStorageService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('ADMIN Event allowed', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({ id: 'evt1' });
    await expect(
      service.findAll('evt1', {}, 'usr1', Role.ADMIN),
    ).resolves.toBeDefined();
    expect(prisma.event.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'evt1', userId: 'usr1' },
      }),
    );
  });

  describe('ADMIN ownership scope (H2 IDOR)', () => {
    // Simulates the DB: evt1 belongs to "owner"; a scoped lookup by any other
    // ADMIN finds nothing.
    const scopedFindFirst = ({ where }: { where: { id: string; userId?: string } }) =>
      Promise.resolve(
        where.id === 'evt1' && (where.userId === undefined || where.userId === 'owner')
          ? { id: 'evt1', template: null }
          : null,
      );
    const file = {
      buffer: Buffer.from('test'),
      size: 100,
      fieldname: 'file',
      originalname: 'q.png',
      encoding: '7bit',
      mimetype: 'image/png',
      stream: null as unknown as Readable,
      destination: '',
      filename: '',
      path: '',
    };

    beforeEach(() => {
      (prisma.event.findFirst as jest.Mock).mockImplementation(scopedFindFirst);
      (prisma.media.findFirst as jest.Mock).mockResolvedValue({
        id: 'med1',
        eventId: 'evt1',
        url: 'media/a.png',
        type: MediaType.PHOTO,
        slot: 'qris',
      });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.media.count as jest.Mock).mockResolvedValue(0);
    });

    it('another ADMIN cannot list media of a foreign event', async () => {
      await expect(
        service.findAll('evt1', {}, 'intruder', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.media.findMany).not.toHaveBeenCalled();
    });

    it('another ADMIN cannot read a media item or its file', async () => {
      await expect(
        service.findOne('evt1', 'med1', 'intruder', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.previewFile('evt1', 'med1', 'intruder', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.media.findFirst).not.toHaveBeenCalled();
    });

    it('another ADMIN cannot upload (replace QRIS) into a foreign event', async () => {
      await expect(
        service.create('evt1', { type: MediaType.PHOTO, slot: 'qris' }, file, 'intruder', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
      expect(storage.writeFile).not.toHaveBeenCalled();
      expect(prisma.media.create).not.toHaveBeenCalled();
    });

    it('another ADMIN cannot update or delete foreign media', async () => {
      await expect(
        service.update('evt1', 'med1', { order: 1 }, 'intruder', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.remove('evt1', 'med1', 'intruder', Role.ADMIN),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.media.update).not.toHaveBeenCalled();
      expect(prisma.media.delete).not.toHaveBeenCalled();
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('the owning ADMIN keeps access', async () => {
      await expect(
        service.findAll('evt1', {}, 'owner', Role.ADMIN),
      ).resolves.toBeDefined();
    });

    it('SUPER_ADMIN keeps access to any event', async () => {
      await expect(
        service.findAll('evt1', {}, 'someone-else', Role.SUPER_ADMIN),
      ).resolves.toBeDefined();
    });
  });

  it('cross ADMIN rejected', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue(null);
    await expect(
      service.findAll('evt1', {}, 'usr1', Role.ADMIN),
    ).rejects.toThrow(NotFoundException);
  });

  it('SUPER_ADMIN Event allowed', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({ id: 'evt1' });
    await expect(
      service.findAll('evt1', {}, 'usr1', Role.SUPER_ADMIN),
    ).resolves.toBeDefined();
    expect(prisma.event.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'evt1' }, // No userId restriction
      }),
    );
  });

  it('wrong-parent Media rejected', async () => {
    (prisma.event.findFirst as jest.Mock).mockResolvedValue({ id: 'evt1' });
    (prisma.media.findFirst as jest.Mock).mockResolvedValue(null);
    await expect(
      service.findOne('evt1', 'med1', 'usr1', Role.ADMIN),
    ).rejects.toThrow(NotFoundException);
  });

  describe('Create Validation', () => {
    const fileBase = {
      buffer: Buffer.from('test'),
      size: 100,
      fieldname: 'file',
      originalname: 'test.jpg',
      encoding: '7bit',
      mimetype: 'image/jpeg',
      stream: null as unknown as Readable,
      destination: '',
      filename: '',
      path: '',
    };

    beforeEach(() => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({ id: 'evt1' });
    });

    it('valid content accepted', async () => {
      (signatureModule.detectSignature as jest.Mock).mockReturnValue({
        extension: 'jpg',
        mime: 'image/jpeg',
      });
      (prisma.media.create as jest.Mock).mockResolvedValue({ id: 'm1' });

      const res = await service.create(
        'evt1',
        { type: MediaType.PHOTO },
        fileBase,
        'usr1',
        Role.ADMIN,
      );
      expect(res.id).toBe('m1');
    });

    it('invalid signature rejected', async () => {
      (signatureModule.detectSignature as jest.Mock).mockReturnValue(undefined);
      await expect(
        service.create(
          'evt1',
          { type: MediaType.PHOTO },
          fileBase,
          'usr1',
          Role.ADMIN,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('type/content mismatch rejected', async () => {
      (signatureModule.detectSignature as jest.Mock).mockReturnValue({
        extension: 'mp3',
        mime: 'audio/mpeg',
      });
      await expect(
        service.create(
          'evt1',
          { type: MediaType.PHOTO },
          fileBase,
          'usr1',
          Role.ADMIN,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('per-type size exceeded rejected', async () => {
      (signatureModule.detectSignature as jest.Mock).mockReturnValue({
        extension: 'jpg',
        mime: 'image/jpeg',
      });
      const largeFile = { ...fileBase, size: 10 * 1024 * 1024 }; // 10 MiB, Photo limit is 5 MiB
      await expect(
        service.create(
          'evt1',
          { type: MediaType.PHOTO },
          largeFile,
          'usr1',
          Role.ADMIN,
        ),
      ).rejects.toThrow(PayloadTooLargeException);
    });

    it('DB create failure -> storage cleanup invoked', async () => {
      (signatureModule.detectSignature as jest.Mock).mockReturnValue({
        extension: 'jpg',
        mime: 'image/jpeg',
      });
      const dbError = new Error('DB failed');
      (prisma.media.create as jest.Mock).mockRejectedValue(dbError);

      await expect(
        service.create(
          'evt1',
          { type: MediaType.PHOTO },
          fileBase,
          'usr1',
          Role.ADMIN,
        ),
      ).rejects.toThrow(dbError);

      expect(storage.deleteFile).toHaveBeenCalled();
    });

    it('DB create failure + cleanup failure -> original DB error remains primary', async () => {
      (signatureModule.detectSignature as jest.Mock).mockReturnValue({
        extension: 'jpg',
        mime: 'image/jpeg',
      });
      const dbError = new Error('DB failed');
      const cleanupError = new Error('Cleanup failed');
      (prisma.media.create as jest.Mock).mockRejectedValue(dbError);
      (storage.deleteFile as jest.Mock).mockRejectedValue(cleanupError);

      await expect(
        service.create(
          'evt1',
          { type: MediaType.PHOTO },
          fileBase,
          'usr1',
          Role.ADMIN,
        ),
      ).rejects.toThrow('DB failed');
    });
  });

  describe('Delete logic', () => {
    beforeEach(() => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({ id: 'evt1' });
      (prisma.media.findFirst as jest.Mock).mockResolvedValue({
        url: 'media/test.jpg',
      });
    });

    it('DB DELETE failure -> storage delete NOT called, request fails', async () => {
      const dbError = new Error('DB delete failed');
      (prisma.media.delete as jest.Mock).mockRejectedValue(dbError);

      await expect(
        service.remove('evt1', 'med1', 'usr1', Role.ADMIN),
      ).rejects.toThrow('DB delete failed');
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('DB DELETE success + fs failure -> logical deletion succeeds, cleanup failure logged', async () => {
      (prisma.media.delete as jest.Mock).mockResolvedValue({});
      (storage.deleteFile as jest.Mock).mockRejectedValue(new Error('FS fail'));

      await expect(
        service.remove('evt1', 'med1', 'usr1', Role.ADMIN),
      ).resolves.toBeUndefined();
      expect(prisma.media.delete).toHaveBeenCalled();
      expect(storage.deleteFile).toHaveBeenCalled();
    });
  });
  describe('Safe metadata projection (no raw storage keys)', () => {
    it('findAll does not select or expose raw url/storage key to clients', async () => {
      (prisma.event.findFirst as jest.Mock).mockResolvedValue({ id: 'evt1' });
      (prisma.media.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'm1',
          eventId: 'evt1',
          slot: 'hero',
          type: MediaType.PHOTO,
          order: 0,
          createdAt: new Date(),
        },
      ]);
      (prisma.media.count as jest.Mock).mockResolvedValue(1);

      const result = (await service.findAll(
        'evt1',
        { page: 1, limit: 10 },
        'usr1',
        Role.ADMIN,
      )) as unknown as { data: Record<string, unknown>[] };

      expect(prisma.media.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { eventId: 'evt1' },
          select: {
            id: true,
            eventId: true,
            slot: true,
            type: true,
            order: true,
            createdAt: true,
          },
        }),
      );
      expect(result.data[0]).not.toHaveProperty('url');
    });
  });
});
