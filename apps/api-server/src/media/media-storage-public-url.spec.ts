/* eslint-disable @typescript-eslint/unbound-method */
import { ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vercelBlob from '@vercel/blob';
import { MediaStorageService } from './media-storage.service';

jest.mock('@vercel/blob', () => ({
  BlobNotFoundError:
    jest.requireActual<typeof import('@vercel/blob')>('@vercel/blob')
      .BlobNotFoundError,
  put: jest.fn(),
  del: jest.fn(),
  copy: jest.fn(),
  head: jest.fn(),
}));

const headMock = vercelBlob.head as jest.Mock;
const PUBLIC_URL =
  'https://store123.public.blob.vercel-storage.com/media/clip.mp4';

describe('MediaStorageService public Blob delivery (P1)', () => {
  let root: string;
  const originalEnv = { ...process.env };

  async function build(withToken: boolean): Promise<MediaStorageService> {
    if (withToken) {
      process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_store123_secret';
    } else {
      delete process.env.BLOB_READ_WRITE_TOKEN;
    }
    return new MediaStorageService();
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'media-public-url-'));
    process.env.MEDIA_STORAGE_PATH = root;
    delete process.env.BLOB_PUBLIC_BASE_URL;
    headMock.mockReset();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    fs.rmSync(root, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  describe('resolvePublicBlobUrl', () => {
    it('returns null without touching Blob when Blob storage is off', async () => {
      const svc = await build(false);
      await expect(svc.resolvePublicBlobUrl('media/clip.mp4')).resolves.toBe(
        null,
      );
      expect(headMock).not.toHaveBeenCalled();
    });

    it('returns the verified public URL, with a 5 s head timeout', async () => {
      const svc = await build(true);
      const timeoutSpy = jest.spyOn(AbortSignal, 'timeout');
      headMock.mockResolvedValueOnce({
        url: PUBLIC_URL,
        pathname: 'media/clip.mp4',
        size: 10,
      });

      await expect(svc.resolvePublicBlobUrl('media/clip.mp4')).resolves.toBe(
        PUBLIC_URL,
      );
      expect(headMock).toHaveBeenCalledWith(
        'media/clip.mp4',
        expect.objectContaining({ abortSignal: expect.any(AbortSignal) }),
      );
      expect(timeoutSpy).toHaveBeenCalledWith(5_000);
    });

    it('returns null when the object does not exist (caller falls back)', async () => {
      const svc = await build(true);
      headMock.mockRejectedValueOnce(new vercelBlob.BlobNotFoundError());
      await expect(
        svc.resolvePublicBlobUrl('media/gone.mp4'),
      ).resolves.toBeNull();
    });

    it('never redirects to a private store object', async () => {
      const svc = await build(true);
      headMock.mockResolvedValueOnce({
        url: 'https://store123.private.blob.vercel-storage.com/media/clip.mp4',
        pathname: 'media/clip.mp4',
      });
      await expect(
        svc.resolvePublicBlobUrl('media/clip.mp4'),
      ).resolves.toBeNull();
    });

    it('never redirects to a host that is not a Blob public host', async () => {
      const svc = await build(true);
      headMock.mockResolvedValueOnce({
        url: 'https://evil.example.test/media/clip.mp4',
        pathname: 'media/clip.mp4',
      });
      await expect(
        svc.resolvePublicBlobUrl('media/clip.mp4'),
      ).resolves.toBeNull();
    });

    it('never redirects when the Blob pathname differs from the requested key', async () => {
      const svc = await build(true);
      headMock.mockResolvedValueOnce({
        url: 'https://store123.public.blob.vercel-storage.com/media/other.mp4',
        pathname: 'media/other.mp4',
      });
      await expect(
        svc.resolvePublicBlobUrl('media/clip.mp4'),
      ).resolves.toBeNull();
    });

    it('trusts the configured BLOB_PUBLIC_BASE_URL host', async () => {
      process.env.BLOB_PUBLIC_BASE_URL = 'https://cdn.example.test/';
      const svc = await build(true);
      headMock.mockResolvedValueOnce({
        url: 'https://cdn.example.test/media/clip.mp4',
        pathname: 'media/clip.mp4',
      });
      await expect(svc.resolvePublicBlobUrl('media/clip.mp4')).resolves.toBe(
        'https://cdn.example.test/media/clip.mp4',
      );
    });

    it('answers a neutral 503 when Blob is unreachable', async () => {
      const svc = await build(true);
      headMock.mockRejectedValueOnce(new Error('socket hang up secret-detail'));
      const attempt = svc.resolvePublicBlobUrl('media/clip.mp4');
      await expect(attempt).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(attempt).rejects.not.toThrow('secret-detail');
    });

    it('rejects a key that escapes the storage root', async () => {
      const svc = await build(true);
      await expect(
        svc.resolvePublicBlobUrl('../../etc/passwd'),
      ).rejects.toThrow();
      expect(headMock).not.toHaveBeenCalled();
    });
  });

  describe('ensureFileLocal rehydration', () => {
    it('streams the download to disk with 5 s head and 10 s fetch timeouts', async () => {
      const svc = await build(true);
      const timeoutSpy = jest.spyOn(AbortSignal, 'timeout');
      headMock.mockResolvedValueOnce({
        downloadUrl: 'https://store123.public.blob.vercel-storage.com/d',
      });
      const response = new Response(Buffer.from('hello-blob'), { status: 200 });
      const arrayBufferSpy = jest.spyOn(response, 'arrayBuffer');
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(response);

      const target = await svc.ensureFileLocal('media/rehydrate.png');

      expect(fs.readFileSync(target, 'utf8')).toBe('hello-blob');
      expect(arrayBufferSpy).not.toHaveBeenCalled();
      expect(headMock).toHaveBeenCalledWith(
        'media/rehydrate.png',
        expect.objectContaining({ abortSignal: expect.any(AbortSignal) }),
      );
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://store123.public.blob.vercel-storage.com/d',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(timeoutSpy).toHaveBeenCalledWith(5_000);
      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    });

    it('leaves no partial file behind when the download fails mid-way', async () => {
      const svc = await build(true);
      headMock.mockResolvedValueOnce({
        downloadUrl: 'https://store123.public.blob.vercel-storage.com/d',
      });
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]));
          controller.error(new Error('connection reset'));
        },
      });
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(body, { status: 200 }));

      const target = await svc.ensureFileLocal('media/broken.png');

      expect(fs.existsSync(target)).toBe(false);
      expect(fs.readdirSync(path.dirname(target))).toEqual([]);
    });

    it('returns the existing local file without calling Blob', async () => {
      const svc = await build(true);
      const key = 'media/local.png';
      const target = svc.resolvePath(key);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, 'x');

      await expect(svc.ensureFileLocal(key)).resolves.toBe(target);
      expect(headMock).not.toHaveBeenCalled();
    });
  });
});
