import { NotFoundException } from '@nestjs/common';
import { ClientEventPortalService } from './client-event-portal.service';

type Data = Record<string, unknown>;

describe('the portal of one invitation', () => {
  const day = 86_400_000;
  const eventDate = new Date(Date.now() + 60 * day);
  const event = { findFirst: jest.fn() };
  const counts = { count: jest.fn() };
  const prisma = {
    event,
    clientAccount: { findUnique: jest.fn() },
    media: { findMany: jest.fn() },
    guest: { count: jest.fn() },
    invitation: counts,
    wish: { count: jest.fn() },
    eventDesignVersion: { findFirst: jest.fn() },
  };
  const service = new ClientEventPortalService(prisma as never);
  const row = (over: Data = {}) => ({
    id: 'ev-1',
    title: 'Pernikahan Rina & Bagas (Draf Klien #IRV-AAAAAA)',
    slug: 'rina-bagas',
    status: 'DRAFT',
    description: '[PENGAJUAN KLIEN #IRV-AAAAAA]\nWhatsApp: 0812',
    clientAccountId: 'client-1',
    eventDate,
    activeUntil: null,
    locationDetails: 'Solo',
    templateId: 't1',
    content: {
      partnerOneName: 'Rina',
      partnerTwoName: 'Bagas',
      timeZone: 'Asia/Jakarta',
      clientKey: 'kunci',
      clientKeyVersion: 2,
      integrations: { sheet: 'rahasia' },
      _mediaFallback: { a: 'b' },
      _schemaVersion: 1,
    },
    template: {
      name: 'Aetheria',
      themeCode: 'AETHERIA',
      renderer: 'AETHERIA',
    },
    order: {
      referenceCode: 'IRV-AAAAAA',
      packageCode: 'SIGNATURE',
      priceAmount: 499000,
      status: 'DRAFT',
      createdAt: eventDate,
      options: { entitlements: { maxGuests: 300 } },
    },
    ...over,
  });
  const get = () => service.get('client-1', 'ev-1');

  beforeEach(() => {
    jest.resetAllMocks();
    event.findFirst.mockResolvedValue(row());
    prisma.clientAccount.findUnique.mockResolvedValue({
      name: 'Rina',
      phone: '62812',
    });
    prisma.media.findMany.mockResolvedValue([]);
    prisma.guest.count.mockResolvedValue(0);
    counts.count.mockResolvedValue(0);
    prisma.wish.count.mockResolvedValue(0);
    prisma.eventDesignVersion.findFirst.mockResolvedValue(null);
  });

  it('is only for its owner', async () => {
    event.findFirst.mockResolvedValue(null);
    await expect(get()).rejects.toThrow(NotFoundException);
    expect(event.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ev-1', clientAccountId: 'client-1' },
      }),
    );
  });

  it('shows the invitation without anything internal', async () => {
    const portal = await get();
    expect(portal).toMatchObject({
      id: 'ev-1',
      title: 'Pernikahan Rina & Bagas',
      slug: 'rina-bagas',
      isLive: false,
      isActivated: false,
      readOnly: false,
      designLive: true,
      template: { name: 'Aetheria', themeCode: 'AETHERIA' },
      managePath: '/kelola/ev-1~kunci',
      client: { name: 'Rina', phone: '62812' },
      content: {
        partnerOneName: 'Rina',
        partnerTwoName: 'Bagas',
        timeZone: 'Asia/Jakarta',
      },
    });
    expect(portal.groups.map((group) => group.key)).toContain('mempelai');
    const { hasDesignDraft: _draftFlag, ...restPortal } = portal;
    void _draftFlag;
    const text = JSON.stringify({ ...restPortal, managePath: null });
    for (const secret of ['kunci', 'rahasia', '0812', 'PENGAJUAN', 'Draf']) {
      expect(text).not.toContain(secret);
    }
    expect(portal.order).not.toHaveProperty('options');
  });

  it('lists the photos with an address only the owner can open', async () => {
    prisma.media.findMany.mockResolvedValue([
      { id: 'm1', slot: 'hero', type: 'PHOTO', order: 0 },
      { id: 'm2', slot: 'hero', type: 'PHOTO', order: 1 },
      { id: 'm3', slot: 'background', type: 'PHOTO', order: 0 },
      { id: 'm4', slot: 'wa-preview', type: 'THUMBNAIL', order: 0 },
    ]);
    const { media, unusedMedia } = await get();
    expect(media[0]).toEqual({
      id: 'm1',
      slot: 'hero',
      type: 'PHOTO',
      order: 0,
      src: '/client/events/ev-1/media/m1/file',
    });
    expect(unusedMedia).toEqual(['m2', 'm3']);
  });

  it('counts answers and what is still to be prepared', async () => {
    counts.count
      .mockResolvedValueOnce(7)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(5);
    prisma.guest.count.mockResolvedValueOnce(12).mockResolvedValueOnce(0);
    prisma.wish.count.mockResolvedValue(3);
    const portal = await get();
    expect(portal.stats).toEqual({
      guests: 12,
      yes: 7,
      no: 2,
      unanswered: 3,
      wishes: 3,
      attended: 5,
      giftNotes: 0,
    });
    expect(portal.checklist).toEqual({
      mempelai: false,
      acara: false,
      desain: true,
      tamu: true,
      aktivasi: false,
    });
  });

  it('includes group member RSVP counts without double-counting unanswered', async () => {
    const withGroup = {
      ...prisma,
      guestGroupMember: {
        findMany: jest.fn().mockResolvedValue([
          { response: 'YES' },
          { response: 'YES' },
          { response: 'NO' },
        ]),
      },
    };
    const svc = new ClientEventPortalService(withGroup as never);
    counts.count
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2);
    prisma.guest.count.mockResolvedValueOnce(10).mockResolvedValueOnce(1);
    prisma.wish.count.mockResolvedValue(2);
    const portal = await svc.get('client-1', 'ev-1');
    expect(portal.stats).toEqual({
      guests: 10,
      yes: 6,
      no: 2,
      unanswered: 4,
      wishes: 2,
      attended: 2,
      giftNotes: 0,
    });
  });

  it('ticks off what is done', async () => {
    event.findFirst.mockResolvedValue(
      row({
        status: 'PUBLISHED',
        activeUntil: eventDate,
        content: {
          partnerOneName: 'Rina',
          partnerTwoName: 'Bagas',
          partnerOneFullName: 'Rina Ayu',
          partnerTwoFullName: 'Bagas Putra',
          ceremonies: [{ title: 'Akad' }],
        },
      }),
    );
    const portal = await get();
    expect(portal).toMatchObject({
      isLive: true,
      isActivated: true,
      checklist: { mempelai: true, acara: true, aktivasi: true },
      limits: { guests: 300, media: null },
    });
  });

  it('knows the limits of a trial', async () => {
    expect((await get()).limits).toEqual({
      guests: 50,
      media: { PHOTO: 30, VIDEO: 1, AUDIO: 1 },
    });
  });

  it('opens an invitation without a template, content or order', async () => {
    event.findFirst.mockResolvedValue(
      row({ template: null, templateId: null, content: null, order: null }),
    );
    await expect(get()).resolves.toMatchObject({
      template: null,
      content: {},
      groups: [],
      designLive: false,
      order: null,
      managePath: null,
      activationNeeds: { code: 'DESIGN' },
    });
  });

  it('is read only after the active period', async () => {
    event.findFirst.mockResolvedValue(
      row({ status: 'PUBLISHED', activeUntil: new Date(Date.now() - day) }),
    );
    await expect(get()).resolves.toMatchObject({
      readOnly: true,
      isLive: false,
    });
  });

  it('includes template previewImageUrl for banner fallback', async () => {
    event.findFirst.mockResolvedValue(
      row({
        template: {
          name: 'Desain Studio',
          themeCode: 'GENERIC',
          renderer: 'GENERIC',
          previewImageUrl: '/templates/assets/a1/file',
        },
      }),
    );
    const withCover = await get();
    const calls = event.findFirst.mock.calls as Array<
      [{ select?: { template?: { select?: { previewImageUrl?: boolean } } } }]
    >;
    expect(
      calls[calls.length - 1]?.[0]?.select?.template?.select,
    ).toMatchObject({ previewImageUrl: true });
    expect(withCover.template).toEqual({
      id: 't1',
      name: 'Desain Studio',
      themeCode: 'GENERIC',
      previewImageUrl: '/templates/assets/a1/file',
    });

    event.findFirst.mockResolvedValue(
      row({
        template: {
          name: 'Desain Studio',
          themeCode: 'GENERIC',
          renderer: 'GENERIC',
          previewImageUrl: null,
        },
      }),
    );
    const withoutCover = await get();
    expect(withoutCover.template).toEqual({
      id: 't1',
      name: 'Desain Studio',
      themeCode: 'GENERIC',
      previewImageUrl: null,
    });
  });
});
