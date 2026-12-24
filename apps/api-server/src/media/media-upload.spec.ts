import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MediaType, Role } from 'database';
import { signUploadTicket } from '../templates/upload-tickets';
import {
  StoredObjectNotFoundError,
  type MediaStorageService,
} from './media-storage.service';
import {
  signMediaUploadTicket,
  verifyMediaUploadTicket,
  type MediaUploadClaims,
} from './media-upload-ticket';
import { MediaService } from './media.service';

const SECRET = 's'.repeat(40);
const EVENT = '11111111-1111-4111-8111-111111111111';
const FILE_ID = '22222222-2222-4222-8222-222222222222';
const KEY = `media/${FILE_ID}.mp3`;
const MB = 1024 * 1024;
const MP3 = Buffer.from('ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

const claims = (extra: Partial<MediaUploadClaims> = {}): MediaUploadClaims => ({
  storageKey: KEY,
  eventId: EVENT,
  slot: 'bg-music',
  type: MediaType.AUDIO,
  order: 0,
  contentType: 'audio/mpeg',
  exp: Date.now() + 60_000,
  ...extra,
});

describe('Event media uploads through Blob', () => {
  const previousSecret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
  let rows: Array<{ id: string; eventId: string; slot: string; url: string }>;
  let storage: Record<string, jest.Mock | boolean>;
  let findEvent: jest.Mock;
  let service: MediaService;

  beforeEach(() => {
    process.env.TEMPLATE_UPLOAD_TICKET_SECRET = SECRET;
    rows = [];
    storage = {
      blobEnabled: true,
      generateKey: jest.fn((ext: string) => `media/${FILE_ID}.${ext}`),
      createClientUploadToken: jest.fn().mockResolvedValue('client-token'),
      getStoredSize: jest.fn().mockResolvedValue(8 * MB),
      readFirstBytes: jest.fn().mockResolvedValue(MP3),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    findEvent = jest.fn().mockResolvedValue({
      id: EVENT,
      template: { themeCode: 'AETHERIA', renderer: 'DEDICATED' },
    });
    const prisma = {
      event: { findFirst: findEvent },
      media: {
        findFirst: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(rows.find((row) => row.id === where.id) ?? null),
        ),
        count: jest.fn(({ where }: { where: { slot: string } }) =>
          Promise.resolve(rows.filter((r) => r.slot === where.slot).length),
        ),
        create: jest.fn(({ data }: { data: (typeof rows)[number] }) => {
          if (rows.some((row) => row.id === data.id)) {
            return Promise.reject(new Error('duplicate primary key'));
          }
          rows.push(data);
          return Promise.resolve(data);
        }),
      },
    };
    service = new MediaService(
      prisma as never,
      storage as unknown as MediaStorageService,
    );
  });

  afterEach(() => {
    if (previousSecret === undefined) {
      delete process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
    } else process.env.TEMPLATE_UPLOAD_TICKET_SECRET = previousSecret;
  });

  const requestTicket = (extra: object = {}) =>
    service.createUploadTicket(
      EVENT,
      {
        type: MediaType.AUDIO,
        slot: 'bg-music',
        contentType: 'audio/mpeg',
        size: 8 * MB,
        ...extra,
      },
      'user',
      Role.ADMIN,
    );
  const register = (ticket: string) =>
    service.registerUpload(EVENT, ticket, 'user', Role.ADMIN);

  it('issues a ticket, then stores the uploaded file as event media', async () => {
    const issued = await requestTicket();
    if (issued.mode !== 'blob') throw new Error('expected blob mode');
    expect(storage.createClientUploadToken).toHaveBeenCalledWith(
      KEY,
      'audio/mpeg',
      10 * MB,
    );
    await register(issued.ticket);
    expect(rows).toEqual([
      expect.objectContaining({
        id: FILE_ID,
        eventId: EVENT,
        slot: 'bg-music',
        url: KEY,
        type: MediaType.AUDIO,
      }),
    ]);
  });

  it('answers direct mode without Blob storage', async () => {
    storage.blobEnabled = false;
    await expect(requestTicket()).resolves.toEqual({ mode: 'direct' });
  });

  it('refuses a wrong type, an oversized file, an unknown slot and a full slot', async () => {
    await expect(
      requestTicket({ contentType: 'image/png' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(requestTicket({ size: 11 * MB })).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );
    await expect(requestTicket({ slot: 'nope' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    rows.push({
      id: 'x',
      eventId: EVENT,
      slot: 'bg-music',
      url: 'media/x.mp3',
    });
    await expect(requestTicket()).rejects.toBeInstanceOf(ConflictException);
    expect(storage.createClientUploadToken).not.toHaveBeenCalled();
  });

  it('refuses events of another owner', async () => {
    findEvent.mockResolvedValue(null);
    await expect(requestTicket()).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      register(signMediaUploadTicket(claims(), SECRET)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to work without a signing secret', async () => {
    process.env.TEMPLATE_UPLOAD_TICKET_SECRET = 'short';
    await expect(requestTicket()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('keeps one row when the same ticket is sent again or twice at once', async () => {
    const ticket = signMediaUploadTicket(claims(), SECRET);
    const [a, b] = await Promise.all([register(ticket), register(ticket)]);
    const c = await register(ticket);
    expect([a.id, b.id, c.id]).toEqual([FILE_ID, FILE_ID, FILE_ID]);
    expect(rows).toHaveLength(1);
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('removes a file whose content is not what was declared', async () => {
    (storage.readFirstBytes as jest.Mock).mockResolvedValue(JPG);
    await expect(
      register(signMediaUploadTicket(claims(), SECRET)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.deleteFile).toHaveBeenCalledWith(KEY);
    expect(rows).toHaveLength(0);
  });

  it('keeps the file for a retry when storage is unreachable', async () => {
    (storage.getStoredSize as jest.Mock).mockRejectedValueOnce(
      new Error('socket hang up'),
    );
    const ticket = signMediaUploadTicket(claims(), SECRET);
    await expect(register(ticket)).rejects.toThrow('socket hang up');
    expect(storage.deleteFile).not.toHaveBeenCalled();
    await expect(register(ticket)).resolves.toMatchObject({ id: FILE_ID });
  });

  it('says so when the upload never arrived', async () => {
    (storage.getStoredSize as jest.Mock).mockRejectedValue(
      new StoredObjectNotFoundError(KEY),
    );
    await expect(
      register(signMediaUploadTicket(claims(), SECRET)),
    ).rejects.toThrow('File belum sampai di penyimpanan');
  });

  it('rejects tickets that are forged, expired, foreign or made for templates', async () => {
    const valid = signMediaUploadTicket(claims(), SECRET);
    const [payload, signature] = valid.split('.');
    const bad = [
      '',
      'a.b.c',
      `${payload}.`,
      `${payload}x.${signature}`,
      signMediaUploadTicket(claims(), 'x'.repeat(40)),
      signMediaUploadTicket(claims({ exp: Date.now() - 1 }), SECRET),
      signUploadTicket(
        {
          storageKey: KEY,
          slot: 'music',
          order: 0,
          templateId: null,
          contentType: 'audio/mpeg',
          exp: Date.now() + 60_000,
        },
        SECRET,
      ),
    ];
    for (const ticket of bad) {
      expect(() => verifyMediaUploadTicket(ticket, SECRET)).toThrow(
        BadRequestException,
      );
    }
    await expect(
      register(signMediaUploadTicket(claims({ eventId: 'other' }), SECRET)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });
});
