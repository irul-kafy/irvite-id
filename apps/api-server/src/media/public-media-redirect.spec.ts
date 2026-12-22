/* eslint-disable @typescript-eslint/unbound-method */
import { Test, TestingModule } from '@nestjs/testing';
import {
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Response } from 'express';
import { Readable } from 'stream';
import { PrismaService } from '../database/prisma.service';
import { PublicInvitationAccessService } from '../invitations/public-invitation-access.service';
import { MediaStorageService } from './media-storage.service';
import { PublicEventMediaController } from './public-event-media.controller';
import { PublicMediaController } from './public-media.controller';
import { PublicMediaService } from './public-media.service';

const MEDIA_ID = '11111111-2222-3333-4444-555555555555';
const UNIQUE_CODE = 'AbCdEfGhIjKlMnOpQrStUv';
const SLUG = 'sarah-michael-wedding';
const KEY = 'media/row-key.mp4';
const BLOB_URL =
  'https://store123.public.blob.vercel-storage.com/media/row-key.mp4';

interface StorageMock {
  blobEnabled: boolean;
  resolvePublicBlobUrl: jest.Mock;
  getFileStat: jest.Mock;
  createReadStream: jest.Mock;
  writeFile: jest.Mock;
}

describe('Public guest media delivery (P1)', () => {
  let invitationController: PublicMediaController;
  let eventController: PublicEventMediaController;
  let prisma: {
    event: { findUnique: jest.Mock };
    media: { findFirst: jest.Mock };
  };
  let access: { getEligibleContext: jest.Mock };
  let storage: StorageMock;
  let res: Partial<Response>;
  let headers: Record<string, string>;

  beforeEach(async () => {
    prisma = {
      event: { findUnique: jest.fn() },
      media: { findFirst: jest.fn().mockResolvedValue({ url: KEY }) },
    };
    access = {
      getEligibleContext: jest.fn().mockResolvedValue({ eventId: 'evt-1' }),
    };
    storage = {
      blobEnabled: true,
      resolvePublicBlobUrl: jest.fn().mockResolvedValue(BLOB_URL),
      getFileStat: jest.fn().mockResolvedValue({ size: 1000 }),
      createReadStream: jest.fn(),
      writeFile: jest.fn().mockResolvedValue(undefined),
    };
    prisma.event.findUnique.mockResolvedValue({
      id: 'evt-1',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicMediaController, PublicEventMediaController],
      providers: [
        PublicMediaService,
        { provide: PrismaService, useValue: prisma },
        { provide: PublicInvitationAccessService, useValue: access },
        { provide: MediaStorageService, useValue: storage },
      ],
    }).compile();
    invitationController = module.get(PublicMediaController);
    eventController = module.get(PublicEventMediaController);

    headers = {};
    res = {
      header: jest.fn((k: string | Record<string, string>, v?: string) => {
        if (typeof k === 'string') headers[k] = v ?? '';
        else Object.assign(headers, k);
        return res as Response;
      }),
      status: jest.fn(() => res as Response),
      end: jest.fn(),
    };
  });

  const routes = [
    {
      name: 'personal invitation route',
      get: (range?: string) =>
        invitationController.getMedia(
          UNIQUE_CODE,
          MEDIA_ID,
          range as string,
          res as Response,
        ),
      head: (range?: string) =>
        invitationController.headMedia(
          UNIQUE_CODE,
          MEDIA_ID,
          range as string,
          res as Response,
        ),
    },
    {
      name: 'public event route',
      get: (range?: string) =>
        eventController.getMedia(
          SLUG,
          MEDIA_ID,
          range as string,
          res as Response,
        ),
      head: (range?: string) =>
        eventController.headMedia(
          SLUG,
          MEDIA_ID,
          range as string,
          res as Response,
        ),
    },
  ];

  describe.each(routes)('$name', ({ get, head }) => {
    it('302-redirects GET to the public Blob URL with an hour of caching and no local download', async () => {
      await get();

      expect(storage.resolvePublicBlobUrl).toHaveBeenCalledWith(KEY);
      expect(res.status).toHaveBeenCalledWith(HttpStatus.FOUND);
      expect(headers['Location']).toBe(BLOB_URL);
      expect(headers['Cache-Control']).toBe('public, max-age=3600');
      expect(res.end).toHaveBeenCalled();
      expect(storage.getFileStat).not.toHaveBeenCalled();
      expect(storage.createReadStream).not.toHaveBeenCalled();
    });

    it('redirects HEAD and Range requests too (the client re-sends Range to Blob)', async () => {
      await head();
      expect(headers['Location']).toBe(BLOB_URL);
      expect(storage.getFileStat).not.toHaveBeenCalled();

      headers = {};
      await get('bytes=0-99');
      expect(res.status).toHaveBeenLastCalledWith(HttpStatus.FOUND);
      expect(headers['Location']).toBe(BLOB_URL);
    });

    it('only ever resolves the key of the media row that passed the ownership check', async () => {
      await get();
      expect(storage.resolvePublicBlobUrl).toHaveBeenCalledTimes(1);
      expect(storage.resolvePublicBlobUrl).toHaveBeenCalledWith(KEY);
    });

    it('streams from local storage when Blob is off (dev), keeping Range and no-store', async () => {
      storage.blobEnabled = false;
      const stream = new Readable({ read() {} });
      stream.pipe = jest.fn();
      storage.createReadStream.mockReturnValue(stream);

      await get('bytes=0-499');

      expect(storage.resolvePublicBlobUrl).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(HttpStatus.PARTIAL_CONTENT);
      expect(headers['Content-Range']).toBe('bytes 0-499/1000');
      expect(headers['Cache-Control']).toContain('no-store');
      expect(storage.createReadStream).toHaveBeenCalledWith(KEY, {
        start: 0,
        end: 499,
      });
    });

    it('serves local HEAD without opening a stream when Blob is off', async () => {
      storage.blobEnabled = false;
      await head();
      expect(res.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(headers['Content-Length']).toBe('1000');
      expect(storage.createReadStream).not.toHaveBeenCalled();
    });

    it('falls back to the local path when Blob has no such object', async () => {
      storage.resolvePublicBlobUrl.mockResolvedValue(null);
      const stream = new Readable({ read() {} });
      stream.pipe = jest.fn();
      storage.createReadStream.mockReturnValue(stream);

      await get();

      expect(storage.getFileStat).toHaveBeenCalledWith(KEY);
      expect(headers['Location']).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(HttpStatus.OK);
    });

    it('keeps the 404 when Blob has no object and no fallback exists', async () => {
      storage.resolvePublicBlobUrl.mockResolvedValue(null);
      storage.getFileStat.mockRejectedValue(
        Object.assign(new Error('missing'), { code: 'ENOENT' }),
      );
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        status: 'PUBLISHED',
        eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        content: {},
      });

      await expect(get()).rejects.toBeInstanceOf(NotFoundException);
    });

    it('serves the DB copy instead of a 503 when Blob is unreachable or times out', async () => {
      storage.resolvePublicBlobUrl.mockRejectedValue(
        new ServiceUnavailableException('Storage is temporarily unavailable'),
      );
      storage.getFileStat.mockRejectedValue(
        Object.assign(new Error('missing'), { code: 'ENOENT' }),
      );
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        status: 'PUBLISHED',
        eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        content: {
          _mediaFallback: { [KEY]: Buffer.from('abc').toString('base64') },
        },
      });

      await get();

      expect(headers['Location']).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(headers['Content-Length']).toBe('3');
      expect(res.end).toHaveBeenCalledWith(Buffer.from('abc'));
    });

    it('answers 404 when Blob is unreachable and the DB copy is missing too', async () => {
      storage.resolvePublicBlobUrl.mockRejectedValue(
        new ServiceUnavailableException('Storage is temporarily unavailable'),
      );
      storage.getFileStat.mockRejectedValue(
        Object.assign(new Error('missing'), { code: 'ENOENT' }),
      );
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        status: 'PUBLISHED',
        eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        content: {},
      });

      await expect(get()).rejects.toBeInstanceOf(NotFoundException);
    });

    it('still propagates unexpected storage errors from the URL lookup', async () => {
      storage.resolvePublicBlobUrl.mockRejectedValue(new Error('boom'));
      await expect(get()).rejects.toThrow('boom');
      expect(storage.getFileStat).not.toHaveBeenCalled();
    });

    it('404s a media id that is not part of the resolved event without touching storage', async () => {
      prisma.media.findFirst.mockResolvedValue(null);
      await expect(get()).rejects.toBeInstanceOf(NotFoundException);
      expect(storage.resolvePublicBlobUrl).not.toHaveBeenCalled();
      expect(storage.getFileStat).not.toHaveBeenCalled();
    });
  });

  it('personal route: an expired or unpublished invitation never reaches storage', async () => {
    access.getEligibleContext.mockRejectedValue(
      new NotFoundException('Invitation not found'),
    );
    await expect(
      invitationController.getMedia(
        UNIQUE_CODE,
        MEDIA_ID,
        undefined as unknown as string,
        res as Response,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.media.findFirst).not.toHaveBeenCalled();
    expect(storage.resolvePublicBlobUrl).not.toHaveBeenCalled();
    expect(storage.getFileStat).not.toHaveBeenCalled();
  });

  it('event route: an expired event never reaches storage', async () => {
    prisma.event.findUnique.mockResolvedValue({
      id: 'evt-1',
      status: 'PUBLISHED',
      eventDate: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
    });
    await expect(
      eventController.getMedia(
        SLUG,
        MEDIA_ID,
        undefined as unknown as string,
        res as Response,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.resolvePublicBlobUrl).not.toHaveBeenCalled();
    expect(storage.getFileStat).not.toHaveBeenCalled();
  });
});
