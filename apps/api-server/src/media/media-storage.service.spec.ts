import { Test, TestingModule } from '@nestjs/testing';
import {
  MediaStorageService,
  StoredObjectNotFoundError,
  warnIfVercelBlobMissingOnStartup,
} from './media-storage.service';
import * as path from 'path';
import * as fs from 'fs';
import {
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as vercelBlob from '@vercel/blob';

jest.mock('@vercel/blob', () => ({
  BlobNotFoundError:
    jest.requireActual<typeof import('@vercel/blob')>('@vercel/blob')
      .BlobNotFoundError,
  put: jest
    .fn()
    .mockResolvedValue({ url: 'https://blob.vercel-storage.com/test.png' }),
  del: jest.fn().mockResolvedValue(undefined),
  head: jest.fn().mockResolvedValue({
    downloadUrl: 'https://blob.vercel-storage.com/test.png',
    size: 4,
  }),
}));

describe('MediaStorageService', () => {
  let service: MediaStorageService;
  const originalEnv = process.env.MEDIA_STORAGE_PATH;
  const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

  beforeEach(async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    process.env.MEDIA_STORAGE_PATH = path.join(__dirname, 'test-storage');

    const module: TestingModule = await Test.createTestingModule({
      providers: [MediaStorageService],
    }).compile();

    service = module.get<MediaStorageService>(MediaStorageService);
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.MEDIA_STORAGE_PATH;
    else process.env.MEDIA_STORAGE_PATH = originalEnv;

    if (originalBlobToken === undefined)
      delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = originalBlobToken;

    const testDir = path.join(__dirname, 'test-storage');
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(service.isBlob()).toBe(false);
  });

  it('uses the storage location configured after module import', () => {
    expect(service.resolvePath('media/configured.png')).toBe(
      path.join(__dirname, 'test-storage', 'media', 'configured.png'),
    );
  });

  it('valid key resolves inside root', () => {
    const key = 'media/test-uuid.png';
    const target = service.resolvePath(key);
    expect(target.startsWith(service['storageRoot'])).toBe(true);
  });

  it('rejects ../../ escape', () => {
    expect(() => service.resolvePath('../../outside.png')).toThrow(
      InternalServerErrorException,
    );
  });

  it('rejects absolute escaping key', () => {
    expect(() => service.resolvePath('/etc/passwd')).toThrow(
      InternalServerErrorException,
    );
  });

  it('missing file deletion succeeds', async () => {
    await expect(
      service.deleteFile('media/does-not-exist.png'),
    ).resolves.not.toThrow();
  });

  it('writes and deletes a valid file on local disk', async () => {
    const key = 'media/real-file.png';
    await service.writeFile(key, Buffer.from('test'));
    expect(fs.existsSync(service.resolvePath(key))).toBe(true);
    await service.deleteFile(key);
    expect(fs.existsSync(service.resolvePath(key))).toBe(false);
  });

  it('getStoredSize returns the local file size', async () => {
    const key = 'media/sized.png';
    await service.writeFile(key, Buffer.from('12345'));
    await expect(service.getStoredSize(key)).resolves.toBe(5);
    expect(vercelBlob.head).not.toHaveBeenCalled();
  });

  it('getStoredSize reports a definite not-found when the file is missing and Blob is off', async () => {
    await expect(
      service.getStoredSize('media/missing.png'),
    ).rejects.toBeInstanceOf(StoredObjectNotFoundError);
  });

  it('getStoredSize keeps other local stat failures as a generic error', async () => {
    const stat = jest
      .spyOn(fs.promises, 'stat')
      .mockRejectedValueOnce(
        Object.assign(new Error('denied'), { code: 'EACCES' }),
      );
    const attempt = service.getStoredSize('media/locked.png');
    await expect(attempt).rejects.toThrow('Stored size unavailable');
    await expect(attempt).rejects.not.toBeInstanceOf(StoredObjectNotFoundError);
    stat.mockRestore();
  });

  describe('Vercel Blob Integration', () => {
    let blobService: MediaStorageService;

    beforeEach(async () => {
      process.env.BLOB_READ_WRITE_TOKEN = 'test-blob-token-123';
      const module: TestingModule = await Test.createTestingModule({
        providers: [MediaStorageService],
      }).compile();
      blobService = module.get<MediaStorageService>(MediaStorageService);
    });

    it('enables blob mode when BLOB_READ_WRITE_TOKEN is set', () => {
      expect(blobService.isBlob()).toBe(true);
    });

    it('calls vercel blob put on writeFile', async () => {
      const key = 'media/blob-file.png';
      await blobService.writeFile(key, Buffer.from('test-content'));

      expect(vercelBlob.put).toHaveBeenCalledWith(
        key,
        expect.any(Buffer),
        expect.objectContaining({
          access: 'public',
          addRandomSuffix: false,
          token: 'test-blob-token-123',
        }),
      );
    });

    it('getStoredSize reads Blob metadata without downloading', async () => {
      (vercelBlob.head as jest.Mock).mockResolvedValueOnce({ size: 1234 });
      const fetchSpy = jest.spyOn(global, 'fetch');
      await expect(
        blobService.getStoredSize('media/only-in-blob.mp4'),
      ).resolves.toBe(1234);
      expect(vercelBlob.head).toHaveBeenCalledWith(
        'media/only-in-blob.mp4',
        expect.objectContaining({ token: 'test-blob-token-123' }),
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });

    it('getStoredSize reports a definite not-found when Blob head says the blob does not exist', async () => {
      (vercelBlob.head as jest.Mock).mockRejectedValueOnce(
        new vercelBlob.BlobNotFoundError(),
      );
      await expect(
        blobService.getStoredSize('media/gone-from-blob.mp4'),
      ).rejects.toBeInstanceOf(StoredObjectNotFoundError);
    });

    it('getStoredSize propagates a Blob head failure', async () => {
      (vercelBlob.head as jest.Mock).mockRejectedValueOnce(
        new Error('blob down'),
      );
      await expect(
        blobService.getStoredSize('media/only-in-blob.mp4'),
      ).rejects.toThrow('blob down');
    });

    it('M5: readFirstBytes stops after count bytes when the server ignores Range', async () => {
      process.env.BLOB_PUBLIC_BASE_URL = 'https://blob.test';
      let pulls = 0;
      let cancelled = false;
      const chunk = new Uint8Array(1024).fill(7);
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulls += 1;
          if (pulls > 1000) {
            controller.close();
            return;
          }
          controller.enqueue(chunk);
        },
        cancel() {
          cancelled = true;
        },
      });
      const fetchSpy = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(body, { status: 200 }));
      try {
        const head = await blobService.readFirstBytes('media/big.mp4', 64);
        expect(head.length).toBe(64);
        expect(pulls).toBeLessThan(5);
        expect(cancelled).toBe(true);
      } finally {
        fetchSpy.mockRestore();
        delete process.env.BLOB_PUBLIC_BASE_URL;
      }
    });

    it('M2: readFirstBytes gives up on a hanging Blob response with a neutral 503', async () => {
      process.env.BLOB_PUBLIC_BASE_URL = 'https://blob.test';
      const shortSignal = AbortSignal.timeout(20);
      const timeoutSpy = jest
        .spyOn(AbortSignal, 'timeout')
        .mockReturnValue(shortSignal);
      const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(
        (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new Error('aborted')),
            );
          }),
      );
      try {
        const attempt = blobService.readFirstBytes('media/slow.mp4', 64);
        await expect(attempt).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );
        await expect(attempt).rejects.not.toThrow('media/slow.mp4');
        expect(timeoutSpy).toHaveBeenCalledWith(15_000);
      } finally {
        fetchSpy.mockRestore();
        timeoutSpy.mockRestore();
        delete process.env.BLOB_PUBLIC_BASE_URL;
      }
    });

    describe('publicUrl', () => {
      const originalBase = process.env.BLOB_PUBLIC_BASE_URL;

      async function serviceWithToken(token: string) {
        process.env.BLOB_READ_WRITE_TOKEN = token;
        const module: TestingModule = await Test.createTestingModule({
          providers: [MediaStorageService],
        }).compile();
        return module.get<MediaStorageService>(MediaStorageService);
      }

      beforeEach(() => {
        delete process.env.BLOB_PUBLIC_BASE_URL;
      });

      afterEach(() => {
        if (originalBase === undefined) delete process.env.BLOB_PUBLIC_BASE_URL;
        else process.env.BLOB_PUBLIC_BASE_URL = originalBase;
      });

      it('derives the public URL from the store id in the read-write token', async () => {
        const svc = await serviceWithToken(
          'vercel_blob_rw_AbCdEf123_secretPart456',
        );
        await expect(svc.publicUrl('media/clip.mp4')).resolves.toBe(
          'https://abcdef123.public.blob.vercel-storage.com/media/clip.mp4',
        );
        expect(vercelBlob.head).not.toHaveBeenCalled();
      });

      it('prefers BLOB_PUBLIC_BASE_URL over the token-derived base', async () => {
        process.env.BLOB_PUBLIC_BASE_URL = 'https://cdn.example.test/';
        const svc = await serviceWithToken(
          'vercel_blob_rw_AbCdEf123_secretPart456',
        );
        await expect(svc.publicUrl('media/clip.mp4')).resolves.toBe(
          'https://cdn.example.test/media/clip.mp4',
        );
        expect(vercelBlob.head).not.toHaveBeenCalled();
      });

      it('falls back to head() without caching when no base can be derived', async () => {
        (vercelBlob.head as jest.Mock)
          .mockResolvedValueOnce({ url: 'https://x.test/media/a.png' })
          .mockRejectedValueOnce(new vercelBlob.BlobNotFoundError());

        await expect(blobService.publicUrl('media/a.png')).resolves.toBe(
          'https://x.test/media/a.png',
        );
        // Deleted by another instance: this one must not answer from a stale cache.
        const other = await serviceWithToken('test-blob-token-123');
        await other.deleteFile('media/a.png');
        await expect(
          blobService.publicUrl('media/a.png'),
        ).rejects.toBeInstanceOf(StoredObjectNotFoundError);
        expect(vercelBlob.head).toHaveBeenCalledTimes(2);
      });
    });

    it('calls vercel blob del on deleteFile', async () => {
      const key = 'media/blob-delete.png';
      await blobService.deleteFile(key);

      expect(vercelBlob.del).toHaveBeenCalledWith(
        key,
        expect.objectContaining({
          token: 'test-blob-token-123',
        }),
      );
    });

    it('logs a loud warning on startup when VERCEL is active but BLOB_READ_WRITE_TOKEN is empty', () => {
      const warnMock = jest.fn();
      const warned = warnIfVercelBlobMissingOnStartup(
        { warn: warnMock },
        { NODE_ENV: 'production', VERCEL: '1', BLOB_READ_WRITE_TOKEN: '' },
      );
      expect(warned).toBe(true);
      expect(warnMock).toHaveBeenCalledWith(
        expect.stringContaining('BLOB_READ_WRITE_TOKEN is empty'),
      );

      warnMock.mockClear();
      const notWarned = warnIfVercelBlobMissingOnStartup(
        { warn: warnMock },
        {
          NODE_ENV: 'production',
          VERCEL: '1',
          BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_live_token',
        },
      );
      expect(notWarned).toBe(false);
      expect(warnMock).not.toHaveBeenCalled();

      const loggerWarnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const prevVercel = process.env.VERCEL;
      try {
        process.env.VERCEL = '1';
        delete process.env.BLOB_READ_WRITE_TOKEN;
        new MediaStorageService();
        expect(loggerWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining('BLOB_READ_WRITE_TOKEN is empty'),
        );
      } finally {
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
        loggerWarnSpy.mockRestore();
      }
    });
  });
});
