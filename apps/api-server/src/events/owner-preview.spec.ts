import { NotFoundException } from '@nestjs/common';
import { EventsService } from './events.service';

describe('the preview an owner sees of their own invitation', () => {
  const event = {
    id: 'ev-1',
    title: 'Pernikahan Rina & Bagas (Draf Klien #IRV-AAAAAA)',
    description: '[PENGAJUAN KLIEN]',
    eventDate: new Date(Date.now() + 1e9),
    activeUntil: null,
    locationDetails: 'Solo',
    content: {
      partnerOneName: 'Rina',
      partnerTwoName: 'Bagas',
      timeZone: 'Asia/Jakarta',
      clientKey: 'kunci',
    },
    status: 'DRAFT',
    slug: 'rina-bagas',
    templateVersionId: null,
    templateVersion: null,
    template: { themeCode: 'AETHERIA', renderer: 'AETHERIA', config: null },
  };
  const findFirst = jest.fn();
  const findUnique = jest.fn();
  const prisma = {
    event: { findFirst, findUnique },
    media: {
      findMany: () =>
        Promise.resolve([{ id: 'm1', type: 'PHOTO', slot: 'hero', order: 0 }]),
    },
    wish: {
      count: () => Promise.resolve(0),
      findMany: () => Promise.resolve([]),
    },
  };
  const service = new EventsService(prisma as never, {} as never);

  it('shows a draft, with photos only the owner can open', async () => {
    findFirst.mockResolvedValue(event);
    const preview = await service.resolveOwnerPreview('ev-1', 'client-1');
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ev-1', clientAccountId: 'client-1' },
      }),
    );
    expect(preview.media[0].src).toBe('/client/events/ev-1/media/m1/file');
    expect(JSON.stringify(preview)).not.toMatch(/kunci|PENGAJUAN|Draf/);
  });

  it('is what guests will see, but for the address of the photos and isActivated', async () => {
    findFirst.mockResolvedValue({ ...event, order: null });
    findUnique.mockResolvedValue({ ...event, status: 'PUBLISHED' });
    const preview = await service.resolveOwnerPreview('ev-1', 'client-1');
    const guests = await service.resolvePublic('rina-bagas');
    expect(guests).not.toHaveProperty('isActivated');
    expect(guests).not.toHaveProperty('order');
    expect(preview.isActivated).toBe(false);
    const { isActivated: _isActivated, ...previewPublicFields } = preview;
    void _isActivated;
    expect(
      JSON.parse(
        JSON.stringify(previewPublicFields).replaceAll(
          '/client/events/ev-1/media/m1/file',
          '/events/public/rina-bagas/media/m1',
        ),
      ),
    ).toEqual(JSON.parse(JSON.stringify(guests)));
  });

  it.each([
    ['unpaid draft without order', 'DRAFT', null, false],
    ['draft with pending order', 'DRAFT', { status: 'PENDING' }, false],
    ['draft with paid order', 'DRAFT', { status: 'PAID' }, true],
    ['published event', 'PUBLISHED', null, true],
    ['draft with cancelled order', 'DRAFT', { status: 'CANCELLED' }, false],
  ])(
    'reports server isActivated for %s',
    async (_label, status, order, expected) => {
      findFirst.mockResolvedValue({ ...event, status, order });
      const preview = await service.resolveOwnerPreview('ev-1', 'client-1');
      const calls = findFirst.mock.calls as Array<
        [{ select?: { order?: { select?: { status?: boolean } } } }]
      >;
      expect(calls[calls.length - 1]?.[0]?.select?.order).toEqual({
        select: { status: true },
      });
      expect(preview.isActivated).toBe(expected);
    },
  );

  it('is not there for anybody else', async () => {
    findFirst.mockResolvedValue(null);
    await expect(
      service.resolveOwnerPreview('ev-1', 'client-2'),
    ).rejects.toThrow(NotFoundException);
  });
});
