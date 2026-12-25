/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/unbound-method, @typescript-eslint/require-await */
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Prisma } from 'database';
import { TemplateStudioV2Guard } from '../templates/guards/template-studio-v2.guard';
import { UploadSizeGuard } from '../templates/guards/upload-size.guard';
import {
  signUploadTicket,
  verifyUploadTicket,
} from '../templates/upload-tickets';
import {
  EVENT,
  makeDesignDb,
  OTHER_EVENT,
  OWNER,
  STRANGER,
  TEMPLATE,
} from './design-db.fake-spec';
import { EventDesignUploadsService } from './event-design-uploads.service';
import { EventDesignsController } from './event-designs.controller';

const SECRET = 'unit-test-secret-with-more-than-32-characters';
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);
const KEY = 'media/11111111-1111-4111-8111-111111111111.png';

function setup() {
  const db = makeDesignDb();
  db.storage.blobEnabled = true;
  db.storage.createClientUploadToken = jest.fn().mockResolvedValue('token');
  db.storage.readFirstBytes = jest.fn().mockResolvedValue(PNG);
  const service = new EventDesignUploadsService(db.prisma, db.storage);
  const ticket = (extra: Record<string, unknown> = {}) =>
    signUploadTicket(
      {
        storageKey: KEY,
        slot: 'image',
        order: 0,
        templateId: null,
        eventId: EVENT,
        contentType: 'image/png',
        exp: Date.now() + 60_000,
        ...extra,
      } as never,
      SECRET,
    );
  const refs = (value: Record<string, unknown> = {}) =>
    JSON.stringify([
      {
        fieldName: 'asset_0',
        slot: 'image',
        order: 0,
        ...('sourceAssetId' in value ? {} : { ticket: ticket() }),
        ...value,
      },
    ]);
  const file = (extra: Record<string, unknown> = {}) =>
    ({
      fieldname: 'asset_0',
      size: PNG.length,
      buffer: PNG,
      ...extra,
    }) as never;
  const meta = (slot = 'image') =>
    JSON.stringify([{ fieldName: 'asset_0', slot, order: 0 }]);
  return { ...db, service, ticket, refs, file, meta };
}

let oldSecret: string | undefined;
beforeAll(() => {
  oldSecret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
  process.env.TEMPLATE_UPLOAD_TICKET_SECRET = SECRET;
});
afterAll(() => {
  if (oldSecret === undefined) delete process.env.TEMPLATE_UPLOAD_TICKET_SECRET;
  else process.env.TEMPLATE_UPLOAD_TICKET_SECRET = oldSecret;
});

describe('upload tickets for an event', () => {
  const photo = { slot: 'image', order: 0, contentType: 'image/png', size: 10 };

  it('belong to that event', async () => {
    const { service } = setup();
    const result = await service.issueTickets(
      EVENT,
      { files: [photo] } as never,
      OWNER,
    );
    if (result.mode !== 'blob') throw new Error('expected tickets');
    expect(verifyUploadTicket(result.files[0].ticket, SECRET)).toMatchObject({
      eventId: EVENT,
      templateId: null,
      slot: 'image',
    });
  });

  it('are not given for a thumbnail, a locked design or a stranger', async () => {
    const { service, state, storage } = setup();
    const issue = (files: unknown[], user = OWNER) =>
      service.issueTickets(EVENT, { files } as never, user);
    await expect(issue([{ ...photo, slot: 'thumbnail' }])).rejects.toThrow(
      BadRequestException,
    );
    await expect(issue([photo], STRANGER)).rejects.toThrow(NotFoundException);
    state.events[0].status = 'ARCHIVED';
    await expect(issue([photo])).rejects.toThrow(ConflictException);
    expect(storage.createClientUploadToken).not.toHaveBeenCalled();
  });

  it('are not needed without the online file store', async () => {
    const { service, storage } = setup();
    storage.blobEnabled = false;
    await expect(
      service.issueTickets(EVENT, { files: [photo] } as never, OWNER),
    ).resolves.toEqual({ mode: 'direct' });
  });
});

describe('registering uploaded files', () => {
  it('always adds a row and never touches a version', async () => {
    const { service, refs, state, addVersion, addAsset, locks } = setup();
    addAsset(1);
    addVersion(3, 'PUBLISHED');
    const before = JSON.stringify(state.versions);
    const { assets } = await service.registerStaged(EVENT, refs(), OWNER);
    expect(assets).toEqual([
      {
        id: expect.any(String),
        slot: 'image',
        order: 0,
        mimeType: 'image/png',
      },
    ]);
    expect(state.assets).toHaveLength(2);
    expect(state.assets[1]).toMatchObject({
      id: assets[0].id,
      eventId: EVENT,
      storageKey: KEY,
    });
    expect(JSON.stringify(state.versions)).toBe(before);
    expect(locks[0]).toBe('event');
  });

  it('refuses tickets that are not for this event', async () => {
    const { service, refs, ticket, state } = setup();
    for (const value of [
      { ticket: ticket({ eventId: OTHER_EVENT }) },
      { ticket: ticket({ eventId: undefined, templateId: TEMPLATE }) },
      { ticket: ticket({ eventId: undefined }) },
      { slot: 'thumbnail', ticket: ticket({ slot: 'thumbnail' }) },
      { sourceAssetId: '22222222-2222-4222-8222-222222222222' },
    ]) {
      await expect(
        service.registerStaged(EVENT, refs(value), OWNER),
      ).rejects.toThrow(BadRequestException);
    }
    await expect(service.registerStaged(EVENT, '[]', OWNER)).rejects.toThrow(
      BadRequestException,
    );
    expect(state.assets).toHaveLength(0);
  });

  it('refuses a used ticket without deleting the stored file', async () => {
    const { service, refs, storage, state } = setup();
    await service.registerStaged(EVENT, refs(), OWNER);
    await expect(service.registerStaged(EVENT, refs(), OWNER)).rejects.toThrow(
      BadRequestException,
    );
    expect(state.assets).toHaveLength(1);
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('deletes an upload whose content does not match its slot', async () => {
    const { service, refs, storage } = setup();
    storage.readFirstBytes.mockResolvedValue(Buffer.from('<html>not a photo'));
    await expect(service.registerStaged(EVENT, refs(), OWNER)).rejects.toThrow(
      BadRequestException,
    );
    expect(storage.deleteFile.mock.calls).toEqual([[KEY]]);
  });

  it('deletes the upload when the database refuses it', async () => {
    const { service, refs, storage, prisma } = setup();
    prisma.eventDesignAsset.createMany = jest
      .fn()
      .mockRejectedValue(new Error('connection lost'));
    await expect(service.registerStaged(EVENT, refs(), OWNER)).rejects.toThrow(
      'connection lost',
    );
    expect(storage.deleteFile.mock.calls).toEqual([[KEY]]);
  });

  it('keeps the file when another request registered it first', async () => {
    const { service, refs, storage, prisma, state } = setup();
    prisma.eventDesignAsset.createMany = jest.fn(() => {
      state.assets.push({ id: 'winner', eventId: EVENT, storageKey: KEY });
      return Promise.reject(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
    });
    prisma.$transaction = (run: (tx: unknown) => unknown) => run(prisma);
    await expect(service.registerStaged(EVENT, refs(), OWNER)).rejects.toThrow(
      BadRequestException,
    );
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('is refused for strangers and locked designs, and cleans up its uploads', async () => {
    const { service, refs, state, storage } = setup();
    await expect(
      service.registerStaged(EVENT, refs(), STRANGER),
    ).rejects.toThrow(NotFoundException);
    expect(storage.deleteFile).not.toHaveBeenCalled();
    state.events[0].status = 'ARCHIVED';
    await expect(service.registerStaged(EVENT, refs(), OWNER)).rejects.toThrow(
      ConflictException,
    );
    expect(storage.deleteFile.mock.calls).toEqual([[KEY]]);
    expect(state.assets).toHaveLength(0);
  });
});

describe('uploading straight to the API', () => {
  it('stores the file and adds a row', async () => {
    const { service, file, meta, state, storage } = setup();
    const { assets } = await service.registerFiles(
      EVENT,
      meta(),
      [file()],
      OWNER,
    );
    expect(assets).toHaveLength(1);
    expect(storage.writeFile).toHaveBeenCalledWith(
      state.assets[0].storageKey,
      PNG,
    );
  });

  it('writes nothing for a stranger, a locked design or a wrong file', async () => {
    const { service, file, meta, state, storage } = setup();
    await expect(
      service.registerFiles(EVENT, meta(), [file()], STRANGER),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.registerFiles(EVENT, meta('thumbnail'), [file()], OWNER),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.registerFiles(
        EVENT,
        meta(),
        [file({ buffer: Buffer.from('plain text') })],
        OWNER,
      ),
    ).rejects.toThrow(BadRequestException);
    state.events[0].status = 'ARCHIVED';
    await expect(
      service.registerFiles(EVENT, meta(), [file()], OWNER),
    ).rejects.toThrow(ConflictException);
    expect(storage.writeFile).not.toHaveBeenCalled();
  });

  it('removes the stored file when the database refuses it', async () => {
    const { service, file, meta, storage, prisma } = setup();
    prisma.eventDesignAsset.createMany = jest
      .fn()
      .mockRejectedValue(new Error('connection lost'));
    await expect(
      service.registerFiles(EVENT, meta(), [file()], OWNER),
    ).rejects.toThrow('connection lost');
    expect(storage.deleteFile).toHaveBeenCalledWith(
      storage.writeFile.mock.calls[0][0],
    );
  });

  it('guards the routes by switch and by size', () => {
    const guards = (route: 'uploadAssets' | 'issueTickets'): unknown[] =>
      Reflect.getMetadata(
        GUARDS_METADATA,
        EventDesignsController.prototype[route],
      ) ?? [];
    expect(guards('uploadAssets')).toEqual([
      TemplateStudioV2Guard,
      UploadSizeGuard,
    ]);
    expect(guards('issueTickets')).toContain(TemplateStudioV2Guard);
  });
});
