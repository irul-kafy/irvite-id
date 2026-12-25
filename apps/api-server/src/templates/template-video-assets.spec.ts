/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/unbound-method */
import {
  BadRequestException,
  ExecutionContext,
  HttpStatus,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  MAX_UPLOAD_REQUEST_BYTES,
  UploadSizeGuard,
} from './guards/upload-size.guard';
import { TemplatesService } from './templates.service';
import { TEMPLATE_PACKAGE_LIMITS } from './template-package';
import { StoredObjectNotFoundError } from '../media/media-storage.service';
import {
  TemplatesController,
  ASSET_UPLOAD_LIMITS,
} from './templates.controller';

const MB = 1024 * 1024;
const MP4 = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73]);
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);

const file = (fieldname: string, buffer: Buffer, size = buffer.length) =>
  ({ fieldname, size, buffer }) as Express.Multer.File;

const meta = (...entries: Array<[string, number]>) =>
  JSON.stringify(
    entries.map(([slot, order], index) => ({
      fieldName: `asset_${index}`,
      slot,
      order,
    })),
  );

type Stored = { slot: string; order: number; storageKey: string; size: number };

const makeService = (stored: Stored[] = []) => {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    templateAsset: {
      findUnique: jest.fn().mockResolvedValue(null),
      delete: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
    },
    template: {
      findUnique: jest.fn().mockResolvedValue({ renderer: 'CODED' }),
      update: jest.fn().mockResolvedValue({ id: 't1', assets: [] }),
    },
  };
  const prisma: any = {
    template: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 't1', _count: { events: 0 } }),
    },
    templateAsset: {
      findMany: jest.fn().mockResolvedValue(
        stored.map(({ slot, order, storageKey }) => ({
          slot,
          order,
          storageKey,
        })),
      ),
    },
    eventDesignAsset: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn().mockImplementation((cb) => cb(tx)),
  };
  const storage: any = {
    generateKey: jest.fn((ext: string) => `media/new.${ext}`),
    writeFile: jest.fn().mockResolvedValue(undefined),
    deleteFile: jest.fn().mockResolvedValue(undefined),
    getStoredSize: jest.fn((key: string) => {
      const found = stored.find((item) => item.storageKey === key);
      return found
        ? Promise.resolve(found.size)
        : Promise.reject(new Error('ENOENT'));
    }),
  };
  return { tx, storage, service: new TemplatesService(prisma, storage) };
};

describe('template video assets through replaceAssets', () => {
  it('accepts a 30 MB video in the video slot', async () => {
    const { tx, service } = makeService();
    await service.replaceAssets('t1', meta(['video', 0]), [
      file('asset_0', MP4, 30 * MB),
    ]);
    expect(tx.templateAsset.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        slot: 'video',
        order: 0,
        mimeType: 'video/mp4',
      }),
    });
  });

  it('rejects a 31 MB video with 413', async () => {
    const { service, storage } = makeService();
    const attempt = service.replaceAssets('t1', meta(['video', 0]), [
      file('asset_0', MP4, 31 * MB),
    ]);
    await expect(attempt).rejects.toThrow(PayloadTooLargeException);
    await expect(attempt).rejects.toThrow('video asset exceeds its size limit');
    expect(storage.writeFile).not.toHaveBeenCalled();
  });

  it('rejects video order 3 with 400', async () => {
    const { service } = makeService();
    await expect(
      service.replaceAssets('t1', meta(['video', 3]), [file('asset_0', MP4)]),
    ).rejects.toThrow(BadRequestException);
  });

  it('replaces order 0 when orders 0 to 2 are occupied', async () => {
    const { tx, service } = makeService([
      { slot: 'video', order: 0, storageKey: 'media/v0.mp4', size: 20 * MB },
      { slot: 'video', order: 1, storageKey: 'media/v1.mp4', size: 20 * MB },
      { slot: 'video', order: 2, storageKey: 'media/v2.mp4', size: 20 * MB },
    ]);
    await service.replaceAssets('t1', meta(['video', 0]), [
      file('asset_0', MP4, 25 * MB),
    ]);
    expect(tx.templateAsset.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a PNG in the video slot and an MP4 in the videoPoster slot', async () => {
    const { service } = makeService();
    await expect(
      service.replaceAssets('t1', meta(['video', 0]), [file('asset_0', PNG)]),
    ).rejects.toThrow('video only accepts MP4 or WebM videos');
    await expect(
      service.replaceAssets('t1', meta(['videoPoster', 0]), [
        file('asset_0', MP4),
      ]),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts a PNG poster up to the image limit and rejects a larger one', async () => {
    const { service } = makeService();
    await expect(
      service.replaceAssets('t1', meta(['videoPoster', 1]), [
        file('asset_0', PNG, 5 * MB),
      ]),
    ).resolves.toBeDefined();
    await expect(
      service.replaceAssets('t1', meta(['videoPoster', 1]), [
        file('asset_0', PNG, 5 * MB + 1),
      ]),
    ).rejects.toThrow('videoPoster asset exceeds its size limit');
  });

  it('rejects uploads that push the template over 150 MB in total', async () => {
    const stored: Stored[] = [
      { slot: 'video', order: 0, storageKey: 'media/v0.mp4', size: 30 * MB },
      { slot: 'video', order: 1, storageKey: 'media/v1.mp4', size: 30 * MB },
      { slot: 'music', order: 0, storageKey: 'media/m.mp3', size: 10 * MB },
      ...Array.from({ length: 12 }, (_, order) => ({
        slot: 'image',
        order,
        storageKey: `media/i${order}.png`,
        size: 5 * MB,
      })),
    ]; // 130 MB stored
    const { service, storage } = makeService(stored);
    const attempt = service.replaceAssets('t1', meta(['video', 2]), [
      file('asset_0', MP4, 21 * MB),
    ]);
    await expect(attempt).rejects.toThrow(PayloadTooLargeException);
    await expect(attempt).rejects.toThrow(
      'template assets exceed 150 MB in total',
    );
    expect(storage.writeFile).not.toHaveBeenCalled();
  });

  it('does not count the size of an asset that is being replaced', async () => {
    const stored: Stored[] = [
      { slot: 'video', order: 0, storageKey: 'media/v0.mp4', size: 30 * MB },
      { slot: 'video', order: 1, storageKey: 'media/v1.mp4', size: 30 * MB },
      { slot: 'video', order: 2, storageKey: 'media/v2.mp4', size: 30 * MB },
      ...Array.from({ length: 12 }, (_, order) => ({
        slot: 'image',
        order,
        storageKey: `media/i${order}.png`,
        size: 5 * MB,
      })),
    ]; // 150 MB stored
    const { service } = makeService(stored);
    await expect(
      service.replaceAssets('t1', meta(['video', 2]), [
        file('asset_0', MP4, 30 * MB),
      ]),
    ).resolves.toBeDefined();
  });

  it('refuses a fourth video even when stored data sits at other orders', async () => {
    // Hand-made or legacy rows outside orders 0-2 still count.
    const { service, storage } = makeService([
      { slot: 'video', order: 3, storageKey: 'media/v3.mp4', size: MB },
      { slot: 'video', order: 4, storageKey: 'media/v4.mp4', size: MB },
      { slot: 'video', order: 5, storageKey: 'media/v5.mp4', size: MB },
    ]);
    await expect(
      service.replaceAssets('t1', meta(['video', 0]), [file('asset_0', MP4)]),
    ).rejects.toThrow('A template can hold at most 3 videos');
    expect(storage.writeFile).not.toHaveBeenCalled();
  });

  it('refuses the upload with 503 when a stored size cannot be read', async () => {
    const { service, storage } = makeService([
      { slot: 'image', order: 0, storageKey: 'media/i0.png', size: MB },
    ]);
    storage.getStoredSize.mockRejectedValueOnce(new Error('blob down'));
    const attempt = service.replaceAssets('t1', meta(['video', 0]), [
      file('asset_0', MP4),
    ]);
    await expect(attempt).rejects.toThrow(ServiceUnavailableException);
    await expect(attempt).rejects.toThrow(
      'could not verify stored asset sizes',
    );
    expect(storage.writeFile).not.toHaveBeenCalled();
  });

  it('counts a stored asset whose file is definitely gone as 0 bytes', async () => {
    const { service, storage, tx } = makeService([
      { slot: 'image', order: 0, storageKey: 'media/gone.png', size: 140 * MB },
    ]);
    storage.getStoredSize.mockRejectedValueOnce(
      new StoredObjectNotFoundError('media/gone.png'),
    );
    await service.replaceAssets('t1', meta(['video', 0]), [
      file('asset_0', MP4, 30 * MB),
    ]);
    expect(tx.templateAsset.create).toHaveBeenCalled();
  });

  it('keeps the legacy background slot at its old 8 MB video limit', async () => {
    const { service } = makeService();
    await expect(
      service.replaceAssets('t1', meta(['background', 0]), [
        file('asset_0', MP4, 8 * MB),
      ]),
    ).resolves.toBeDefined();
    const attempt = service.replaceAssets('t1', meta(['background', 0]), [
      file('asset_0', MP4, 9 * MB),
    ]);
    await expect(attempt).rejects.toThrow(PayloadTooLargeException);
    await expect(attempt).rejects.toThrow(
      'background asset exceeds its size limit',
    );
  });

  it('lets multer accept a 30 MB file on the asset route', () => {
    expect(ASSET_UPLOAD_LIMITS.fileSize).toBe(30 * MB);
  });
});

describe('TemplatesController.getAssetFile range support', () => {
  const SIZE = 1000;
  const makeResponse = () => {
    const headers: Record<string, string> = {};
    const response: any = {
      statusCode: 200,
      headers,
      ended: false,
      status: jest.fn((code: number) => {
        response.statusCode = code;
        return response;
      }),
      setHeader: jest.fn((name: string, value: string) => {
        headers[name.toLowerCase()] = value;
        return response;
      }),
      type: jest.fn((value: string) => {
        headers['content-type'] = value;
        return response;
      }),
      end: jest.fn(() => {
        response.ended = true;
        return response;
      }),
      destroy: jest.fn(),
      once: jest.fn(),
      req: { method: 'GET' },
    };
    return response;
  };
  const makeController = () => {
    const stream = {
      once: jest.fn(),
      pipe: jest.fn((res) => res),
      destroy: jest.fn(),
    };
    const createStream = jest.fn().mockReturnValue(stream);
    const service: any = {
      getAssetFile: jest.fn().mockResolvedValue({
        size: SIZE,
        mimeType: 'video/mp4',
        createStream,
      }),
    };
    return {
      controller: new TemplatesController(service),
      createStream,
      stream,
    };
  };
  const ID = '00000000-0000-4000-8000-000000000000';

  it('marks a missing asset no-store, so the 404 is not cached as the immutable file', async () => {
    const service: any = {
      getAssetFile: jest.fn().mockRejectedValue(new Error('Template asset not found')),
    };
    const controller = new TemplatesController(service);
    const response = makeResponse();
    await expect(controller.getAssetFile(ID, undefined, response)).rejects.toThrow('not found');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers Range: bytes=0-1 with 206 and the partial headers', async () => {
    const { controller, createStream, stream } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, 'bytes=0-1', response);
    expect(response.statusCode).toBe(206);
    expect(response.headers['content-range']).toBe(`bytes 0-1/${SIZE}`);
    expect(response.headers['content-length']).toBe('2');
    expect(response.headers['accept-ranges']).toBe('bytes');
    expect(response.headers['content-type']).toBe('video/mp4');
    expect(createStream).toHaveBeenCalledWith({ start: 0, end: 1 });
    expect(stream.pipe).toHaveBeenCalledWith(response);
  });

  it('answers without Range with 200, the full length and Accept-Ranges', async () => {
    const { controller, createStream } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, undefined, response);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-length']).toBe(String(SIZE));
    expect(response.headers['accept-ranges']).toBe('bytes');
    expect(response.headers['content-range']).toBeUndefined();
    expect(createStream).toHaveBeenCalledWith(undefined);
  });

  it('answers an unsatisfiable range with 416 and bytes */size', async () => {
    const { controller, createStream } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, 'bytes=999999999-', response);
    expect(response.statusCode).toBe(416);
    expect(response.headers['content-range']).toBe(`bytes */${SIZE}`);
    expect(response.ended).toBe(true);
    expect(createStream).not.toHaveBeenCalled();
  });

  it('marks the 416 answer as not cacheable', async () => {
    const { controller } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, 'bytes=999999999-', response);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('serves a suffix range bytes=-500 as the last 500 bytes', async () => {
    const { controller, createStream } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, 'bytes=-500', response);
    expect(response.statusCode).toBe(206);
    expect(response.headers['content-range']).toBe(`bytes 500-999/${SIZE}`);
    expect(response.headers['content-length']).toBe('500');
    expect(createStream).toHaveBeenCalledWith({ start: 500, end: 999 });
  });

  it('answers HEAD with headers only and opens no stream', async () => {
    const { controller, createStream } = makeController();
    const response = makeResponse();
    response.req.method = 'HEAD';
    await controller.getAssetFile(ID, 'bytes=0-1', response);
    expect(response.statusCode).toBe(206);
    expect(response.headers['content-length']).toBe('2');
    expect(response.ended).toBe(true);
    expect(createStream).not.toHaveBeenCalled();
  });

  it('destroys the file stream when the client aborts', async () => {
    const { controller, stream } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, 'bytes=0-1', response);
    const [event, onClose] = response.once.mock.calls[0];
    expect(event).toBe('close');
    onClose();
    expect(stream.destroy).toHaveBeenCalled();
  });

  it('answers a malformed range with 416', async () => {
    const { controller } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, 'items=0-1', response);
    expect(response.statusCode).toBe(416);
  });

  it('sets immutable cache-control on direct stream responses', async () => {
    const { controller } = makeController();
    const response = makeResponse();
    await controller.getAssetFile(ID, undefined, response);
    expect(response.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
  });

  it('redirects with 302 and max-age=86400 (no immutable) in blob mode without calling getFileStat or createStream', async () => {
    const blobUrl =
      'https://abc.public.blob.vercel-storage.com/media/11111111-1111-4111-8111-111111111111.mp4';
    const prisma: any = {
      templateAsset: {
        findUnique: jest.fn().mockResolvedValue({
          storageKey: 'media/11111111-1111-4111-8111-111111111111.mp4',
          mimeType: 'video/mp4',
        }),
      },
    };
    const storage: any = {
      blobEnabled: true,
      publicUrl: jest.fn().mockResolvedValue(blobUrl),
      getFileStat: jest.fn(),
      createReadStream: jest.fn(),
    };
    const service = new TemplatesService(prisma, storage);
    const controller = new TemplatesController(service);
    const response = makeResponse();

    await controller.getAssetFile(ID, 'bytes=0-100', response);

    expect(storage.publicUrl).toHaveBeenCalledWith(
      'media/11111111-1111-4111-8111-111111111111.mp4',
    );
    expect(storage.getFileStat).not.toHaveBeenCalled();
    expect(storage.createReadStream).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(302);
    expect(response.headers['location']).toBe(blobUrl);
    expect(response.headers['cache-control']).toBe('public, max-age=86400');
    expect(response.ended).toBe(true);
  });
});

describe('template package import with videos', () => {
  it('imports videos and posters declared in the manifest', async () => {
    const tx = {
      template: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 'tpl-1', ...data })),
      },
      templateAsset: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const prisma: any = {
      template: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn().mockImplementation((cb) => cb(tx)),
    };
    const storage: any = {
      generateKey: jest.fn((ext: string) => `media/x.${ext}`),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    const service = new TemplatesService(prisma, storage);
    const manifest = JSON.stringify({
      schemaVersion: 1,
      name: 'Video Garden',
      themeCode: 'VIDEO_GARDEN',
      renderer: 'GENERIC',
      assets: { videos: ['videos/0.mp4'], videoPosters: ['posters/0.png'] },
      config: {
        version: 1,
        theme: {
          primaryColor: '#173F5F',
          secondaryColor: '#C9A86A',
          backgroundColor: '#F5F0E8',
          textColor: '#20242A',
        },
        typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
        sections: [
          { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
        ],
      },
    });
    await service.importPackage(
      manifest,
      meta(['video', 0], ['videoPoster', 0]),
      [file('asset_0', MP4, 30 * MB), file('asset_1', PNG)],
    );
    const rows = tx.templateAsset.createMany.mock.calls[0][0].data;
    expect(rows.map((r: any) => [r.slot, r.order, r.mimeType])).toEqual([
      ['video', 0, 'video/mp4'],
      ['videoPoster', 0, 'image/png'],
    ]);
  });
});

describe('UploadSizeGuard', () => {
  const contextWith = (headers: Record<string, string>) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    }) as unknown as ExecutionContext;
  const guard = new UploadSizeGuard();
  const statusOf = (headers: Record<string, string>) => {
    try {
      guard.canActivate(contextWith(headers));
      return 'allowed';
    } catch (error) {
      return [error.getStatus(), (error as Error).message];
    }
  };

  it('caps a request at 150 MB plus the manifest and 1 MB overhead', () => {
    expect(MAX_UPLOAD_REQUEST_BYTES).toBe(
      150 * MB + TEMPLATE_PACKAGE_LIMITS.manifestBytes + MB,
    );
  });

  it('refuses a request without Content-Length with 411', () => {
    expect(statusOf({})).toEqual([
      HttpStatus.LENGTH_REQUIRED,
      'Content-Length is required for uploads',
    ]);
  });

  it('refuses a request above the cap with 413', () => {
    expect(
      statusOf({ 'content-length': String(MAX_UPLOAD_REQUEST_BYTES + 1) }),
    ).toEqual([HttpStatus.PAYLOAD_TOO_LARGE, 'upload exceeds 150 MB in total']);
  });

  it('accepts a 30 MB video upload', () => {
    expect(statusOf({ 'content-length': String(31 * MB) })).toBe('allowed');
  });

  it('is attached to both upload routes, ahead of the file interceptor', () => {
    for (const handler of [
      TemplatesController.prototype.replaceAssets,
      TemplatesController.prototype.importPackage,
    ]) {
      expect(Reflect.getMetadata('__guards__', handler)).toContain(
        UploadSizeGuard,
      );
    }
  });
});
