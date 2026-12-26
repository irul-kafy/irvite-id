import { HttpException } from '@nestjs/common';
import { Prisma } from 'database';
import { ClientEventEditorService } from './client-event-editor.service';

type Data = Record<string, unknown>;

describe('a client editing their own invitation', () => {
  const client = { id: 'client-1', name: 'Rina' };
  const day = 86_400_000;
  const activeUntil = new Date(Date.now() + 90 * day);
  let row: Data;
  let order: Data | null;
  let templates: Record<string, Data>;
  const statements: string[] = [];
  const media = { findMany: jest.fn() };
  const eventUpdate = jest.fn();
  const record = jest.fn();
  const deleteMany = jest.fn();
  const deleteFile = jest.fn();
  const db = {
    $queryRaw: jest.fn((sql: TemplateStringsArray) => {
      const text = sql.join('?').replace(/\s+/g, ' ').trim();
      statements.push(text);
      if (text.includes('FROM events')) return Promise.resolve([row]);
      if (text.includes('FROM orders')) {
        return Promise.resolve(order ? [order] : []);
      }
      return Promise.resolve([{ storage_key: 'design/a.png' }]);
    }),
    $transaction: jest.fn(),
    event: { update: eventUpdate, findFirst: jest.fn() },
    template: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(templates[where.id] ?? null),
      ),
      findFirst: jest.fn(({ where }: { where: Data }) =>
        Promise.resolve(
          Object.values(templates).find(
            (t) => t.themeCode === where.themeCode && t.status === where.status,
          ) ?? null,
        ),
      ),
    },
    media,
    eventDesignVersion: {
      findFirst: jest.fn().mockResolvedValue(null),
      deleteMany,
    },
    eventDesignAsset: { deleteMany, findMany: jest.fn(), count: jest.fn() },
    templateAsset: { findMany: jest.fn(), count: jest.fn() },
  };
  const service = new ClientEventEditorService(
    db as never,
    { record } as never,
    { latestPublishedVersionId: jest.fn().mockResolvedValue('v-9') } as never,
    { deleteFile } as never,
  );
  const saved = () =>
    (eventUpdate.mock.calls[0] as [{ where: Data; data: Data }])[0].data;
  const refusal = async (work: Promise<unknown>) => {
    const error = (await work.catch((e: unknown) => e)) as HttpException;
    expect(error).toBeInstanceOf(HttpException);
    expect(eventUpdate).not.toHaveBeenCalled();
    return {
      status: error.getStatus(),
      ...(error.getResponse() as { message: string; code?: string }),
    };
  };
  const ceremony = {
    title: 'Akad',
    startDateTime: '2027-05-01T08:00',
    venue: 'Masjid Raya',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    statements.length = 0;
    db.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
      run(db),
    );
    media.findMany.mockResolvedValue([]);
    db.eventDesignAsset.findMany.mockResolvedValue([]);
    db.templateAsset.findMany.mockResolvedValue([]);
    db.eventDesignVersion.findFirst.mockResolvedValue(null);
    eventUpdate.mockResolvedValue({});
    order = null;
    templates = {
      t1: {
        id: 't1',
        name: 'Aetheria',
        themeCode: 'AETHERIA',
        renderer: 'AETHERIA',
        status: 'AVAILABLE',
      },
      t2: {
        id: 't2',
        name: 'Sekar Kedaton',
        themeCode: 'SEKAR_KEDATON',
        renderer: 'SEKAR_KEDATON',
        status: 'AVAILABLE',
      },
      t3: {
        id: 't3',
        name: 'Senja',
        themeCode: 'custom-senja',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
      },
    };
    row = {
      id: 'ev-1',
      title: 'Pernikahan Rina & Bagas (Draf Klien #IRV-AAAAAA)',
      status: 'DRAFT',
      description: '[PENGAJUAN KLIEN #IRV-AAAAAA]',
      template_id: 't1',
      event_date: new Date('2027-04-01T00:00:00Z'),
      active_until: null,
      content: {
        partnerOneName: 'Rina',
        partnerTwoName: 'Bagas',
        timeZone: 'Asia/Jakarta',
        prayer: 'Semoga berkah',
        clientKey: 'kunci',
        clientKeyVersion: 2,
        clientPortalEnabled: true,
        integrations: { sheet: 'x' },
      },
    };
  });

  const activate = () => {
    order = { status: 'PAID' };
    row.active_until = activeUntil;
  };

  describe('one group of Isi data', () => {
    it('replaces only that group, on the row as it is under the lock', async () => {
      await service.saveContent(client, 'ev-1', 'teks', {
        values: { openingText: 'Halo' },
      });

      expect(statements[0]).toMatch(
        /FROM events WHERE id = \? AND client_account_id = \? FOR UPDATE$/,
      );
      expect(saved()).toEqual({
        content: {
          partnerOneName: 'Rina',
          partnerTwoName: 'Bagas',
          timeZone: 'Asia/Jakarta',
          openingText: 'Halo',
          clientKey: 'kunci',
          clientKeyVersion: 2,
          clientPortalEnabled: true,
          integrations: { sheet: 'x' },
          _schemaVersion: 1,
        },
      });
    });

    it('reads content that the database hands over as text', async () => {
      row.content = JSON.stringify(row.content);
      await service.saveContent(client, 'ev-1', 'teks', { values: {} });
      expect(saved().content).toMatchObject({ clientKey: 'kunci' });
      expect(saved().content).not.toHaveProperty('prayer');
    });

    it('is written down as done by the client', async () => {
      await service.saveContent(client, 'ev-1', 'teks', { values: {} });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_EVENT_CONTENT',
          eventId: 'ev-1',
          metadata: {
            group: 'teks',
            actorType: 'CLIENT',
            clientAccountId: 'client-1',
            clientName: 'Rina',
          },
        }),
      );
    });

    it.each([
      ['another group', 'teks', { partnerOneName: 'Lain' }],
      ['an internal key', 'teks', { clientKey: 'x' }],
      ['a key the design does not know', 'teks', { quote: 'x' }],
    ])('refuses %s', async (_, group, values) => {
      const { status } = await refusal(
        service.saveContent(client, 'ev-1', group, { values }),
      );
      expect(status).toBe(400);
    });

    it('explains a mistake in the words of the form', async () => {
      const { message } = await refusal(
        service.saveContent(client, 'ev-1', 'acara', {
          values: { ceremonies: [{ ...ceremony, venue: ' ' }] },
        }),
      );
      expect(message).toBe('Rangkaian acara 1, Tempat acara wajib diisi.');
    });

    it.each(['javascript:alert(1)', 'http://peta.test', 'peta'])(
      'refuses the map link %s, which guests would never see',
      async (mapsUrl) => {
        const { message } = await refusal(
          service.saveContent(client, 'ev-1', 'acara', {
            values: { ceremonies: [{ ...ceremony, mapsUrl }] },
          }),
        );
        expect(message).toContain('Link Google Maps');
      },
    );

    it('asks for the names first when they are missing', async () => {
      row.content = null;
      const { message } = await refusal(
        service.saveContent(client, 'ev-1', 'teks', { values: {} }),
      );
      expect(message).toBe('Isi nama kedua mempelai dulu di bagian Mempelai.');
    });

    it('starts the content of an invitation that has none', async () => {
      row.content = null;
      await service.saveContent(client, 'ev-1', 'mempelai', {
        values: { partnerOneName: 'Rina', partnerTwoName: '<b>Bagas' },
      });
      expect(saved().content).toMatchObject({
        partnerTwoName: 'bBagas',
        timeZone: 'Asia/Jakarta',
      });
    });

    it('has nothing to fill in without a design', async () => {
      row.template_id = null;
      const { status, code } = await refusal(
        service.saveContent(client, 'ev-1', 'teks', { values: {} }),
      );
      expect([status, code]).toEqual([409, 'NO_TEMPLATE']);
    });

    it('is refused for an unknown group', async () => {
      const { status } = await refusal(
        service.saveContent(client, 'ev-1', 'rahasia', { values: {} }),
      );
      expect(status).toBe(404);
    });
  });

  describe('the title', () => {
    const rename = () =>
      service.saveContent(client, 'ev-1', 'mempelai', {
        values: { partnerOneName: 'Sari', partnerTwoName: 'Bagas' },
      });

    it('follows the names, and keeps the note for the admin', async () => {
      await rename();
      expect(saved().title).toBe(
        'Pernikahan Sari & Bagas (Draf Klien #IRV-AAAAAA)',
      );
    });

    it('stays when somebody chose it', async () => {
      row.title = 'Syukuran Keluarga Besar';
      await rename();
      expect(saved()).not.toHaveProperty('title');
    });
  });

  describe('the date and place', () => {
    const schedule = (values: Data, extra: Data = {}) =>
      service.saveContent(client, 'ev-1', 'acara', { values, ...extra });

    it('are those of the first ceremony', async () => {
      await schedule(
        { timeZone: 'Asia/Makassar', ceremonies: [ceremony] },
        { eventDate: '2028-01-01' },
      );
      expect(saved()).toMatchObject({
        eventDate: new Date('2027-05-01T00:00:00Z'),
        locationDetails: 'Masjid Raya',
      });
    });

    it('can be an estimate while there is no ceremony', async () => {
      await schedule(
        {},
        { eventDate: '2027-08-08', locationDetails: ' Solo ' },
      );
      expect(saved()).toMatchObject({
        eventDate: new Date('2027-08-08'),
        locationDetails: 'Solo',
      });
    });

    it('stay as they are when nothing was said about them', async () => {
      await schedule({});
      expect(saved()).not.toHaveProperty('eventDate');
      expect(saved()).not.toHaveProperty('locationDetails');
    });

    it('may move inside the active period only', async () => {
      activate();
      const late = new Date(activeUntil.getTime() + day)
        .toISOString()
        .slice(0, 16);
      const { status, code, message } = await refusal(
        schedule({ ceremonies: [{ ...ceremony, startDateTime: late }] }),
      );
      expect([status, code]).toEqual([409, 'DATE_BEYOND_ACTIVE']);
      expect(message).toContain('Hubungi admin');

      const inside = new Date(activeUntil.getTime() - day)
        .toISOString()
        .slice(0, 16);
      await schedule({ ceremonies: [{ ...ceremony, startDateTime: inside }] });
      expect(saved().eventDate).toBeInstanceOf(Date);
      expect(saved()).not.toHaveProperty('activeUntil');
    });

    it('do not stretch an active period that was never written down', async () => {
      row.status = 'PUBLISHED';
      row.event_date = new Date(Date.now() + 5 * day);
      await schedule(
        {},
        { eventDate: new Date(Date.now() + 20 * day).toISOString() },
      );
      expect(saved().activeUntil).toEqual(
        new Date((row.event_date as Date).getTime() + 30 * day),
      );
    });
  });

  describe('the link name', () => {
    it('is stored in small letters', async () => {
      await expect(
        service.changeSlug(client, 'ev-1', ' Rina-Bagas '),
      ).resolves.toEqual({ slug: 'rina-bagas' });
      expect(saved()).toEqual({ slug: 'rina-bagas' });
    });

    it.each(['ab', 'a'.repeat(51), 'rina bagas', '-rina', 'rina--b', 'rína'])(
      'refuses "%s"',
      async (slug) => {
        const { status } = await refusal(
          service.changeSlug(client, 'ev-1', slug),
        );
        expect(status).toBe(400);
      },
    );

    it('refuses a reserved name', async () => {
      const { message } = await refusal(
        service.changeSlug(client, 'ev-1', 'admin'),
      );
      expect(message).toContain('tidak bisa dipakai');
    });

    it('says so when somebody else has it', async () => {
      eventUpdate.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: '5',
        }),
      );
      const error = (await service
        .changeSlug(client, 'ev-1', 'rina-bagas')
        .catch((e: unknown) => e)) as HttpException;
      expect(error.getStatus()).toBe(409);
      expect(error.message).toContain('sudah dipakai');
    });

    it('is fixed once the invitation is active', async () => {
      activate();
      const { code } = await refusal(
        service.changeSlug(client, 'ev-1', 'rina-bagas'),
      );
      expect(code).toBe('ACTIVATED');
    });
  });

  describe('another design', () => {
    it('tells first what would be left behind', async () => {
      row.content = {
        ...(row.content as Data),
        story: [{ year: '2020', title: 'A', description: 'B' }],
      };
      media.findMany.mockResolvedValue([
        { id: 'm1', slot: 'hero' },
        { id: 'm2', slot: 'story' },
        { id: 'm3', slot: 'wa-preview' },
      ]);
      await expect(
        service.previewTemplateChange(client, 'ev-1', 'SEKAR_KEDATON'),
      ).resolves.toEqual({
        lostFields: ['Kisah perjalanan'],
        unusedPhotos: 1,
        removesDesign: false,
      });
      expect(eventUpdate).not.toHaveBeenCalled();
    });

    it('moves the content and keeps every photo', async () => {
      await service.changeTemplate(client, 'ev-1', 'sekar-kedaton');
      expect(saved()).toMatchObject({
        templateId: 't2',
        templateVersionId: 'v-9',
        content: {
          prayer: 'Semoga berkah',
          clientKey: 'kunci',
          integrations: { sheet: 'x' },
        },
      });
      expect(deleteMany).not.toHaveBeenCalled();
      expect(deleteFile).not.toHaveBeenCalled();
    });

    it('removes a studio design with its files', async () => {
      row.template_id = 't3';
      const plan = await service.previewTemplateChange(
        client,
        'ev-1',
        'AETHERIA',
      );
      expect(plan.removesDesign).toBe(true);
      await service.changeTemplate(client, 'ev-1', 'AETHERIA');
      expect(deleteMany).toHaveBeenCalledTimes(2);
      expect(deleteFile).toHaveBeenCalledWith('design/a.png');
    });

    it.each(['custom-senja', 'TIDAK_ADA'])('refuses %s', async (theme) => {
      const { status } = await refusal(
        service.changeTemplate(client, 'ev-1', theme),
      );
      expect(status).toBe(400);
    });

    it('is fixed once the invitation is active', async () => {
      activate();
      const { code } = await refusal(
        service.changeTemplate(client, 'ev-1', 'SEKAR_KEDATON'),
      );
      expect(code).toBe('ACTIVATED');
    });
  });

  describe('every change', () => {
    const changes: [string, () => Promise<unknown>][] = [
      [
        'content',
        () => service.saveContent(client, 'ev-1', 'teks', { values: {} }),
      ],
      ['link name', () => service.changeSlug(client, 'ev-1', 'rina-bagas')],
      ['design', () => service.changeTemplate(client, 'ev-1', 'AETHERIA')],
    ];

    it.each(changes)(
      '%s: an invitation of somebody else is 404',
      async (_, run) => {
        db.$queryRaw.mockResolvedValueOnce([]);
        expect((await refusal(run())).status).toBe(404);
      },
    );

    it.each(changes)('%s: stops when the period is over', async (_, run) => {
      row.status = 'PUBLISHED';
      row.active_until = new Date(Date.now() - day);
      expect(await refusal(run())).toMatchObject({
        status: 409,
        code: 'READ_ONLY',
      });
    });
  });
});
