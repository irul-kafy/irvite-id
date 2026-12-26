import { BadRequestException } from '@nestjs/common';
import { Role } from 'database';
import { EventsService } from './events.service';

type Data = Record<string, unknown>;

describe('an invitation a client makes without an order', () => {
  const template = {
    id: 'tpl-1',
    name: 'Royal Velvet',
    themeCode: 'ROYAL_VELVET',
    renderer: 'ROYAL_VELVET',
    status: 'AVAILABLE',
  };
  const prisma = {
    template: { findFirst: jest.fn() },
    templateVersion: { findFirst: jest.fn() },
    user: { findFirst: jest.fn() },
    event: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    order: { create: jest.fn(), findUnique: jest.fn() },
    masterPricingConfig: { findFirst: jest.fn(), create: jest.fn() },
    activityLog: { findFirst: jest.fn(), create: jest.fn() },
    media: { create: jest.fn() },
    eventDesignVersion: { findFirst: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const storage = { generateKey: jest.fn(), writeFile: jest.fn() };
  const service = new EventsService(prisma as never, storage as never);
  const created = () =>
    (prisma.event.create.mock.calls[0] as [{ data: Data }])[0].data;
  const base = {
    themeCode: 'royal-velvet',
    partnerOneName: 'Rina',
    partnerTwoName: 'Bagas',
    eventDate: '2027-05-01',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.template.findFirst.mockResolvedValue(template);
    prisma.templateVersion.findFirst.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue({ id: 'admin-1' });
    prisma.event.create.mockImplementation(({ data }: { data: Data }) =>
      Promise.resolve({ id: 'ev-1', slug: data.slug, title: data.title }),
    );
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
      run(prisma),
    );
    storage.generateKey.mockReturnValue('media/foto.png');
  });

  it('is a draft of that client, without an order or an active period', async () => {
    const answer = await service.createClientInvitation(base, 'client-1');

    expect(created()).toMatchObject({
      userId: 'admin-1',
      clientAccountId: 'client-1',
      title: 'Pernikahan Rina & Bagas',
      description: '[PENGAJUAN KLIEN]',
      status: 'DRAFT',
      activeUntil: null,
      locationDetails: null,
      eventDate: new Date('2027-05-01'),
      content: {
        partnerOneName: 'Rina',
        partnerTwoName: 'Bagas',
        timeZone: 'Asia/Jakarta',
      },
    });
    expect((created().content as Data).clientKey).toEqual(expect.any(String));
    expect(created().slug).toMatch(/^rina-bagas-[0-9a-f]{6}$/);
    expect(prisma.order.create).not.toHaveBeenCalled();
    expect(answer).toEqual({
      id: 'ev-1',
      slug: created().slug,
      savedPhotosCount: 0,
      droppedPhotosCount: 0,
    });
  });

  it('takes what was filled in on the demo page, photos included', async () => {
    const answer = await service.createClientInvitation(
      {
        themeCode: 'ROYAL_VELVET',
        eventDate: '2027-01-01',
        content: {
          partnerOneName: 'Rina',
          partnerTwoName: 'Bagas',
          timeZone: 'Asia/Makassar',
          ceremonies: [
            {
              title: 'Akad',
              startDateTime: '2027-05-01T08:00',
              venue: 'Masjid Raya',
              address: 'Jl. Merdeka 1',
            },
          ],
          clientKey: 'dipilih-sendiri',
        },
        photos: [
          {
            slot: 'hero',
            dataUrl:
              'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          },
          { slot: 'tidak-ada', dataUrl: 'data:image/png;base64,AAAA' },
        ],
      },
      'client-1',
    );

    expect(created()).toMatchObject({
      eventDate: new Date('2027-05-01T00:00:00Z'),
      locationDetails: 'Masjid Raya, Jl. Merdeka 1',
    });
    expect((created().content as Data).clientKey).not.toBe('dipilih-sendiri');
    expect(answer).toMatchObject({
      savedPhotosCount: 1,
      droppedPhotosCount: 1,
    });
  });

  it('cuts long text to what the columns hold, for orders as well', async () => {
    const long = 'Gedung Serbaguna '.repeat(20);
    const ceremonies = [
      { startDateTime: '2027-05-01T08:00', venue: 'Balai', address: long },
    ];
    await service.createClientInvitation(
      { ...base, content: { ceremonies } },
      'client-1',
    );
    expect((created().locationDetails as string).length).toBe(191);

    prisma.event.create.mockClear();
    prisma.masterPricingConfig.findFirst.mockResolvedValue(null);
    await service.createPublicDraft(
      {
        themeCode: 'ROYAL_VELVET',
        clientName: 'Rina',
        clientWhatsapp: '0812',
        clientNotes: long,
        content: { ceremonies },
      },
      'client-1',
    );
    expect((created().locationDetails as string).length).toBe(191);
    expect((created().description as string).length).toBe(191);
    expect(prisma.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ notes: long.trim() }) as unknown,
    });
  });

  it.each([
    ['a missing name', { partnerTwoName: '  ' }],
    ['a name of only unsafe characters', { partnerOneName: '<>' }],
    ['a missing date', { eventDate: undefined }],
  ])('refuses %s', async (_, over) => {
    await expect(
      service.createClientInvitation({ ...base, ...over }, 'client-1'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.event.create).not.toHaveBeenCalled();
  });

  it('refuses a studio template until clients can edit those', async () => {
    prisma.template.findFirst.mockResolvedValue({
      ...template,
      themeCode: 'custom-x',
      renderer: 'GENERIC',
    });
    await expect(
      service.createClientInvitation(base, 'client-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses the sixth invitation that is not active yet', async () => {
    prisma.$queryRaw.mockImplementation((sql: TemplateStringsArray) =>
      Promise.resolve(
        sql.join('?').includes('FROM events') ? Array(5).fill({ id: 'x' }) : [],
      ),
    );
    const refused = (await service
      .createClientInvitation(base, 'client-1')
      .catch((error: unknown) => error)) as BadRequestException;
    expect(refused.getResponse()).toMatchObject({ code: 'DRAFT_LIMIT' });
  });

  describe('its active period', () => {
    const eventDate = new Date('2027-05-01T00:00:00Z');
    const publish = async (over: Data) => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'ev-1',
        title: 'Pernikahan Rina & Bagas',
        status: 'DRAFT',
        templateId: 'tpl-1',
        eventDate,
        activeUntil: null,
        content: null,
        template,
        order: { packageCode: 'SIGNATURE' },
        ...over,
      });
      prisma.event.update.mockResolvedValue({ id: 'ev-1', content: null });
      await service.update('ev-1', 'admin-1', Role.SUPER_ADMIN, {
        status: 'PUBLISHED',
      });
      return (prisma.event.update.mock.calls[0] as [{ data: Data }])[0].data;
    };

    it('starts from the package when an admin publishes it', async () => {
      const data = await publish({});
      expect(data.activeUntil).toEqual(new Date('2028-04-30T00:00:00Z'));
    });

    it.each([
      ['there is one already', { activeUntil: new Date('2027-09-09') }],
      ['there is no order', { order: null }],
    ])('is left alone when %s', async (_, over) => {
      expect(await publish(over)).not.toHaveProperty('activeUntil');
    });
  });
});
