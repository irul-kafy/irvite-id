import { HttpException } from '@nestjs/common';
import { MediaType, Role } from 'database';
import { CLIENT_ACTOR } from '../events/event-access';
import { MediaService } from './media.service';

type Row = {
  id: string;
  slot: string;
  type: string;
  url: string;
  order: number;
};

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const file = { buffer: PNG, size: PNG.length } as Express.Multer.File;

describe('files a client adds to their own invitation', () => {
  let rows: Row[];
  let event: Record<string, unknown> | null;
  let order: { status: string } | null;
  let made: number;
  const deleted: string[] = [];
  const written: string[] = [];
  const queries: string[] = [];
  const findEvent = jest.fn();
  const storage = {
    blobEnabled: false,
    generateKey: () => `media/new-${++made}.png`,
    writeFile: (key: string) => Promise.resolve(void written.push(key)),
    deleteFile: (key: string) => Promise.resolve(void deleted.push(key)),
    getFileStat: jest.fn(),
    createReadStream: jest.fn(),
  };
  const media = {
    findFirst: ({ where }: { where: { id: string } }) =>
      Promise.resolve(rows.find((row) => row.id === where.id) ?? null),
    count: ({ where }: { where: { slot: string } }) =>
      Promise.resolve(rows.filter((row) => row.slot === where.slot).length),
    create: ({ data }: { data: Row }) => {
      const row = { ...data, id: data.id ?? `row-${rows.length}` };
      rows.push(row);
      return Promise.resolve(row);
    },
    delete: ({ where }: { where: { id: string } }) => {
      rows = rows.filter((row) => row.id !== where.id);
      return Promise.resolve({});
    },
    deleteMany: ({ where }: { where: { id: { in: string[] } } }) => {
      rows = rows.filter((row) => !where.id.in.includes(row.id));
      return Promise.resolve({});
    },
    update: jest.fn(),
  };
  const tx = {
    media,
    $queryRaw: (sql: TemplateStringsArray) => {
      const text = sql.join('?');
      queries.push(text);
      if (text.includes('FROM events')) {
        return Promise.resolve(event ? [event] : []);
      }
      if (text.includes('FROM orders')) {
        return Promise.resolve(order ? [order] : []);
      }
      return Promise.resolve(rows);
    },
  };
  const service = new MediaService(
    {
      event: { findFirst: findEvent },
      media,
      eventDesignVersion: { findFirst: () => Promise.resolve(null) },
      $transaction: (run: (db: unknown) => unknown) => run(tx),
    } as never,
    storage as never,
  );
  const add = (slot: string | undefined, type: MediaType = MediaType.PHOTO) =>
    service.create('ev-1', { slot, type }, file, 'client-1', CLIENT_ACTOR);
  const refusal = async (work: Promise<unknown>) => {
    const error = (await work.catch((e: unknown) => e)) as HttpException;
    expect(error).toBeInstanceOf(HttpException);
    return { status: error.getStatus(), message: error.message };
  };
  const stored = (slot: string, count: number, type = 'PHOTO') =>
    Array.from({ length: count }, (_, i) => ({
      id: `${slot}-${i}`,
      slot,
      type,
      url: `media/${slot}-${i}.png`,
      order: i,
    }));

  beforeEach(() => {
    rows = [];
    order = null;
    made = 0;
    deleted.length = 0;
    written.length = 0;
    queries.length = 0;
    jest.clearAllMocks();
    event = {
      id: 'ev-1',
      title: 'Pernikahan',
      status: 'DRAFT',
      description: '[PENGAJUAN KLIEN]',
      template_id: 't1',
      event_date: new Date(Date.now() + 1e9),
      active_until: null,
      content: '{}',
    };
    findEvent.mockImplementation(() =>
      Promise.resolve(
        event && {
          id: 'ev-1',
          status: event.status,
          eventDate: event.event_date,
          activeUntil: event.active_until,
          template: { themeCode: 'AETHERIA', renderer: 'AETHERIA' },
        },
      ),
    );
  });

  it('looks only in the invitations of that client', async () => {
    await add('hero');
    expect(findEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ev-1', clientAccountId: 'client-1' },
      }),
    );
    event = null;
    expect((await refusal(add('hero'))).status).toBe(404);
  });

  it('replaces the photo of a place that holds one, and drops its old file last', async () => {
    rows = stored('hero', 1);
    await add('hero');
    expect(rows.map((row) => row.url)).toEqual(['media/new-1.png']);
    expect(deleted).toEqual(['media/hero-0.png']);
  });

  it('puts a new gallery photo at the end, up to what the design shows', async () => {
    rows = stored('gallery', 5);
    await add('gallery');
    expect(rows[5].order).toBe(5);
    const { status, message } = await refusal(add('gallery'));
    expect(status).toBe(400);
    expect(message).toContain('6 foto');
    // The refused file does not stay behind.
    expect(deleted).toEqual(['media/new-2.png']);
  });

  it('takes the WhatsApp picture for every design, as its own kind', async () => {
    await add('wa-preview', MediaType.THUMBNAIL);
    expect(rows[0]).toMatchObject({ slot: 'wa-preview', type: 'THUMBNAIL' });
    expect((await refusal(add('wa-preview'))).status).toBe(400);
  });

  it.each([undefined, 'general', 'background'])(
    'has no place "%s"',
    async (slot) => {
      expect((await refusal(add(slot))).status).toBe(400);
      expect(written).toEqual([]);
    },
  );

  describe('the limits before it is active', () => {
    const full = () => [...stored('general', 30), ...stored('hero', 0)];

    it('stops at 30 photos', async () => {
      rows = full();
      const { status, message } = await refusal(add('hero'));
      expect(status).toBe(400);
      expect(message).toContain('30 foto');
      expect(rows).toHaveLength(30);
    });

    it('still lets one of the 30 be replaced', async () => {
      rows = [...stored('general', 29), ...stored('hero', 1)];
      await add('hero');
      expect(rows).toHaveLength(30);
    });

    it('counts under the lock on the invitation', async () => {
      await add('hero');
      expect(queries[0]).toMatch(/FROM events .*FOR UPDATE$/s);
      expect(queries.at(-1)).toMatch(/FROM medias .*FOR UPDATE$/s);
    });

    it('end when it is paid, and never held for the team', async () => {
      rows = full();
      order = { status: 'PAID' };
      await add('hero');
      expect(rows).toHaveLength(31);

      order = null;
      if (event) event.description = null;
      await add('bride');
      expect(rows).toHaveLength(32);
    });
  });

  it('changes nothing after the active period', async () => {
    rows = stored('hero', 1);
    if (event) {
      event.status = 'PUBLISHED';
      event.active_until = new Date(Date.now() - 1000);
    }
    for (const work of [
      () => add('hero'),
      () => service.remove('ev-1', 'hero-0', 'client-1', CLIENT_ACTOR),
      () => service.reorder('ev-1', ['hero-0'], 'client-1'),
    ]) {
      expect((await refusal(work())).status).toBe(409);
    }
    expect(rows).toHaveLength(1);
  });

  it('puts photos in the order the client gives, only their own', async () => {
    rows = stored('gallery', 3);
    await service.reorder('ev-1', ['gallery-2', 'gallery-0'], 'client-1');
    expect(media.update.mock.calls).toEqual([
      [{ where: { id: 'gallery-2', eventId: 'ev-1' }, data: { order: 0 } }],
      [{ where: { id: 'gallery-0', eventId: 'ev-1' }, data: { order: 1 } }],
    ]);
    const { status } = await refusal(
      service.reorder('ev-1', ['punya-orang'], 'client-1'),
    );
    expect(status).toBe(400);
  });

  it('opens a photo or the music for the owner', async () => {
    rows = [
      { id: 'm1', slot: 'bg-music', type: 'AUDIO', url: 'a.mp3', order: 0 },
    ];
    storage.getFileStat.mockResolvedValue({ size: 9 });
    await expect(
      service.openFile('ev-1', 'm1', 'client-1', CLIENT_ACTOR),
    ).resolves.toMatchObject({ mimeType: 'audio/mpeg', size: 9 });
    expect(
      (await refusal(service.openFile('ev-1', 'x', 'client-1', CLIENT_ACTOR)))
        .status,
    ).toBe(404);
  });

  it('keeps the rules of the team as they were', async () => {
    rows = stored('hero', 1);
    const { status } = await refusal(
      service.create(
        'ev-1',
        { slot: 'hero', type: MediaType.PHOTO },
        file,
        'admin-1',
        Role.ADMIN,
      ),
    );
    expect(status).toBe(409);
    expect(findEvent).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ev-1', userId: 'admin-1' } }),
    );
  });
});
