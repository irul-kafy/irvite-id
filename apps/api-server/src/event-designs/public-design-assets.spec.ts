/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
import { NotFoundException } from '@nestjs/common';
import { Readable } from 'stream';
import { PublicDesignAssetsController } from './public-design-assets.controller';
import { PublicDesignAssetsService } from './public-design-assets.service';

const ASSET = '11111111-1111-4111-8111-111111111111';
const DAY = 24 * 60 * 60 * 1000;

function makeHarness(
  event: Record<string, unknown> = {},
  options: { missingFile?: boolean; blob?: boolean } = {},
) {
  const prisma: any = {
    eventDesignAsset: {
      findUnique: jest.fn().mockResolvedValue({
        storageKey: 'media/a.png',
        mimeType: 'image/png',
        event: {
          status: 'PUBLISHED',
          eventDate: new Date(Date.now() + 10 * DAY),
          activeUntil: null,
          designVersions: [
            { assets: [{ slot: 'image', order: 0, assetId: ASSET }] },
          ],
          ...event,
        },
      }),
    },
  };
  const storage: any = {
    blobEnabled: options.blob ?? false,
    publicUrl: jest.fn().mockResolvedValue('https://blob.example/a.png'),
    getFileStat: options.missingFile
      ? jest.fn().mockRejectedValue(new Error('ENOENT'))
      : jest.fn().mockResolvedValue({ size: 100 }),
    createReadStream: jest.fn(() => Readable.from(['x'])),
  };
  const headers: Record<string, string> = {};
  const response: any = {
    statusCode: 0,
    headers,
    setHeader: jest.fn((name: string, value: string) => {
      headers[name.toLowerCase()] = value;
    }),
    status: jest.fn((code: number) => {
      response.statusCode = code;
      return response;
    }),
    type: jest.fn(),
    once: jest.fn(),
    end: jest.fn(),
    req: { method: 'HEAD' },
  };
  const controller = new PublicDesignAssetsController(
    new PublicDesignAssetsService(prisma, storage),
  );
  return {
    prisma,
    response,
    headers,
    get: (range?: string) => controller.getFile(ASSET, range, response),
  };
}

describe('public design files', () => {
  it('sends a file of a published invitation', async () => {
    const { get, response, headers } = makeHarness();
    await get();
    expect(response.statusCode).toBe(200);
    expect(headers['content-length']).toBe('100');
    expect(headers['cache-control']).toContain('immutable');
  });

  it('redirects to the file store in production', async () => {
    const { get, response, headers } = makeHarness({}, { blob: true });
    await get();
    expect(response.statusCode).toBe(302);
    expect(headers['location']).toBe('https://blob.example/a.png');
  });

  it.each([
    ['a draft', { status: 'DRAFT' }],
    ['an archived event', { status: 'ARCHIVED' }],
    [
      'an expired event',
      {
        eventDate: new Date(Date.now() - 400 * DAY),
        activeUntil: new Date(Date.now() - DAY),
      },
    ],
    ['a file that no published version uses', { designVersions: [] }],
  ])('answers 404 without caching for %s', async (_name, event) => {
    const { get, headers } = makeHarness(event);
    await expect(get()).rejects.toBeInstanceOf(NotFoundException);
    expect(headers['cache-control']).toBe('no-store');
  });

  it('only counts versions that have been published once, also archived ones', async () => {
    const { get, prisma } = makeHarness();
    await get();
    const { select } = prisma.eventDesignAsset.findUnique.mock.calls[0][0];
    expect(select.event.select.designVersions.where).toEqual({
      publishedAt: { not: null },
    });
  });

  it('answers 404 without caching when the row or the file is gone', async () => {
    const noRow = makeHarness();
    noRow.prisma.eventDesignAsset.findUnique.mockResolvedValue(null);
    await expect(noRow.get()).rejects.toBeInstanceOf(NotFoundException);

    const noFile = makeHarness({}, { missingFile: true });
    await expect(noFile.get()).rejects.toBeInstanceOf(NotFoundException);
    expect(noFile.headers['cache-control']).toBe('no-store');
  });

  it('serves a byte range and rejects an invalid one with 416', async () => {
    const good = makeHarness();
    await good.get('bytes=0-9');
    expect(good.response.statusCode).toBe(206);
    expect(good.headers['content-range']).toBe('bytes 0-9/100');

    const bad = makeHarness();
    await bad.get('bytes=500-');
    expect(bad.response.statusCode).toBe(416);
    expect(bad.headers['cache-control']).toBe('no-store');
  });
});
