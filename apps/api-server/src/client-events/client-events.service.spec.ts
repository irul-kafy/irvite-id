import { ClientEventsService } from './client-events.service';

type Data = Record<string, unknown>;

describe("a client's own invitations", () => {
  const event = { findMany: jest.fn() };
  const order = { findMany: jest.fn() };
  const service = new ClientEventsService({ event, order } as never);
  const createdAt = new Date('2026-12-24T03:00:00Z');
  const future = new Date(Date.now() + 90 * 86_400_000);
  const past = new Date(Date.now() - 400 * 86_400_000);
  const orderRow = {
    referenceCode: 'IRV-AAAAAA',
    packageCode: 'SIGNATURE',
    priceAmount: 499000,
    status: 'DRAFT',
    createdAt,
  };
  const row = (over: Data = {}) => ({
    id: 'ev-1',
    title: 'Pernikahan Dimas & Laras (Draf Klien #IRV-AAAAAA)',
    slug: 'dimas-laras-aaaaaa',
    status: 'DRAFT',
    eventDate: future,
    activeUntil: future,
    content: { clientKey: 'kunci', story: 'isi undangan' },
    template: { name: 'Ivory Garden', renderer: 'IVORY_GARDEN' },
    designVersions: [],
    order: orderRow,
    ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    event.findMany.mockResolvedValue([row()]);
    order.findMany.mockResolvedValue([]);
  });

  it('asks only for what belongs to that client', async () => {
    await service.list('client-1');

    const [events] = event.findMany.mock.calls[0] as [{ where: Data }];
    expect(events.where).toEqual({ clientAccountId: 'client-1' });
    const [orders] = order.findMany.mock.calls[0] as [{ where: Data }];
    expect(orders.where).toEqual({
      clientAccountId: 'client-1',
      eventId: null,
    });
  });

  it('shows an invitation without the internal note, contents or raw key', async () => {
    const answer = await service.list('client-1');

    expect(answer).toEqual({
      events: [
        {
          id: 'ev-1',
          title: 'Pernikahan Dimas & Laras',
          slug: 'dimas-laras-aaaaaa',
          status: 'DRAFT',
          isLive: false,
          eventDate: future,
          activeUntil: future,
          templateName: 'Ivory Garden',
          hasStudioDesign: false,
          canOpenStudio: false,
          managePath: '/kelola/ev-1~kunci',
          order: orderRow,
        },
      ],
      orphanOrders: [],
    });
  });

  it('never selects notes or phone numbers', async () => {
    await service.list('client-1');
    const asked = JSON.stringify([
      event.findMany.mock.calls,
      order.findMany.mock.calls,
    ]);
    expect(asked).not.toMatch(/notes|clientWhatsapp|clientName|description/);
  });

  it.each([
    ['published', { status: 'PUBLISHED' }, true],
    [
      'published but expired',
      { status: 'PUBLISHED', eventDate: past, activeUntil: past },
      false,
    ],
    ['archived', { status: 'ARCHIVED' }, false],
  ])('knows whether a %s invitation is live', async (_, over, isLive) => {
    event.findMany.mockResolvedValue([row(over)]);
    const { events } = await service.list('client-1');
    expect(events[0].isLive).toBe(isLive);
  });

  it.each([
    [
      'the team switched it off',
      { clientKey: 'kunci', clientPortalEnabled: false },
    ],
    ['there is no key yet', {}],
    ['there is no content', null],
  ])('has no guest page when %s', async (_, content) => {
    event.findMany.mockResolvedValue([row({ content })]);
    const { events } = await service.list('client-1');
    expect(events[0].managePath).toBeNull();
  });

  it('marks blank/GENERIC Studio events with draft or live design versions', async () => {
    event.findMany.mockResolvedValue([
      row({ template: null, designVersions: [{ id: 'v1' }] }),
    ]);
    const { events } = await service.list('client-1');
    expect(events[0]).toMatchObject({
      templateName: null,
      hasStudioDesign: true,
      canOpenStudio: true,
    });
  });

  it('works for an invitation without a template or order', async () => {
    event.findMany.mockResolvedValue([row({ template: null, order: null })]);
    const { events } = await service.list('client-1');
    expect(events[0]).toMatchObject({ templateName: null, order: null });
  });

  it('keeps orders whose invitation is gone', async () => {
    event.findMany.mockResolvedValue([]);
    order.findMany.mockResolvedValue([orderRow]);
    await expect(service.list('client-1')).resolves.toEqual({
      events: [],
      orphanOrders: [orderRow],
    });
  });
});
