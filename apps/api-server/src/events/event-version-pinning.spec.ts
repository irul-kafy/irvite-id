import { Role, TemplateVersionStatus } from 'database';
import { EventsService } from './events.service';
import { InvitationsService } from '../invitations/invitations.service';
import { TemplateVersionsService } from '../templates/template-versions.service';
import type { TemplateConfigDto } from '../templates/dto/template-config.dto';

function makeConfig(primaryColor: string): TemplateConfigDto {
  return {
    version: 1,
    theme: {
      primaryColor,
      secondaryColor: '#C5A365',
      backgroundColor: '#F3F6F4',
      textColor: '#1E293B',
    },
    typography: {
      headingFont:
        'PLAYFAIR_DISPLAY' as TemplateConfigDto['typography']['headingFont'],
      bodyFont: 'INTER' as TemplateConfigDto['typography']['bodyFont'],
    },
    sections: [
      { id: 'hero', enabled: true, order: 0, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
      { id: 'rsvp', enabled: true, order: 2, variant: 'default' },
      { id: 'closing', enabled: true, order: 3, variant: 'default' },
    ] as TemplateConfigDto['sections'],
  };
}

describe('P0 Event Template Version Pinning', () => {
  it('pins new events and createPublicDraft to latest PUBLISHED version, and keeps existing events unchanged when a new version is published', async () => {
    const configV1 = makeConfig('#19382C');
    const configV2 = makeConfig('#7A1F2B');

    // Stateful in-memory DB store simulating templates, template_versions, events, invitations
    const templates = new Map<
      string,
      {
        id: string;
        name: string;
        themeCode: string;
        renderer: string;
        status: string;
        config: unknown;
      }
    >([
      [
        'tpl-1',
        {
          id: 'tpl-1',
          name: 'Royal Emerald',
          themeCode: 'GENERIC',
          renderer: 'GENERIC',
          status: 'AVAILABLE',
          config: configV1,
        },
      ],
    ]);

    const versions: Array<{
      id: string;
      templateId: string;
      versionNo: number;
      status: TemplateVersionStatus;
      config: unknown;
      publishedAt: Date | null;
      updatedAt: Date;
    }> = [
      {
        id: 'tv-v1',
        templateId: 'tpl-1',
        versionNo: 1,
        status: TemplateVersionStatus.PUBLISHED,
        config: configV1,
        publishedAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
      },
      {
        id: 'tv-v2',
        templateId: 'tpl-1',
        versionNo: 2,
        status: TemplateVersionStatus.IN_REVIEW,
        config: configV2,
        publishedAt: null,
        updatedAt: new Date('2026-12-06T00:00:00Z'),
      },
    ];

    const events = new Map<
      string,
      {
        id: string;
        slug: string;
        title: string;
        description: string | null;
        eventDate: Date;
        activeUntil: Date;
        locationDetails: string | null;
        content: unknown;
        status: string;
        templateId: string | null;
        templateVersionId: string | null;
      }
    >();

    const designs: Array<{ eventId: string; config: unknown; assets: unknown }> = [];
    let eventSeq = 1;
    const prismaMock: Record<string, unknown> = {
      template: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          templates.get(where.id) ?? null,
        ),
        findFirst: jest.fn(
          async ({ where }: { where: { themeCode: string; status: string } }) => {
            for (const t of templates.values()) {
              if (t.themeCode === where.themeCode && t.status === where.status) {
                return t;
              }
            }
            return null;
          },
        ),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: { config?: unknown };
          }) => {
            const existing = templates.get(where.id)!;
            const updated = { ...existing, ...data };
            templates.set(where.id, updated);
            return updated;
          },
        ),
      },
      $queryRaw: jest.fn(async () => []),
      eventDesignVersion: {
        findFirst: jest.fn(
          async ({ where }: { where: { eventId: string } }) => {
            const design = designs.find((d) => d.eventId === where.eventId);
            return design ? { ...design, event: { designAssets: [] } } : null;
          },
        ),
        create: jest.fn(async ({ data }: { data: (typeof designs)[number] }) => {
          designs.push(data);
          return data;
        }),
      },
      templateVersion: {
        findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
          versions.filter((v) => where.id.in.includes(v.id)),
        ),
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: {
              id?: string;
              templateId: string;
              status?: TemplateVersionStatus;
            };
          }) => {
            const matches = versions
              .filter(
                (v) =>
                  v.templateId === where.templateId &&
                  (where.id === undefined || v.id === where.id) &&
                  (where.status === undefined || v.status === where.status),
              )
              .sort((a, b) => b.versionNo - a.versionNo);
            return matches[0] ?? null;
          },
        ),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: {
              templateId: string;
              status: TemplateVersionStatus;
              id?: { not: string };
            };
            data: { status: TemplateVersionStatus };
          }) => {
            let count = 0;
            for (const v of versions) {
              if (
                v.templateId === where.templateId &&
                v.status === where.status &&
                (!where.id || v.id !== where.id.not)
              ) {
                v.status = data.status;
                count += 1;
              }
            }
            return { count };
          },
        ),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Partial<(typeof versions)[number]>;
          }) => {
            const v = versions.find((item) => item.id === where.id)!;
            Object.assign(v, data);
            return v;
          },
        ),
      },
      user: {
        findFirst: jest.fn(async () => ({ id: 'sa-1' })),
      },
      masterPricingConfig: {
        findFirst: jest.fn(async () => ({
          id: 'mpc-1',
          version: 1,
          config: {},
        })),
      },
      order: {
        create: jest.fn(async ({ data }) => ({ id: 'ord-1', ...data })),
      },
      media: {
        findMany: jest.fn(async () => []),
      },
      wish: {
        count: jest.fn(async () => 0),
        findMany: jest.fn(async () => []),
      },
      event: {
        create: jest.fn(async ({ data }) => {
          const id = `evt-${eventSeq++}`;
          const rec = {
            id,
            slug: data.slug,
            title: data.title,
            description: data.description ?? null,
            eventDate: data.eventDate,
            activeUntil: data.activeUntil,
            locationDetails: data.locationDetails ?? null,
            content: data.content ?? null,
            status: 'PUBLISHED',
            templateId: data.templateId ?? null,
            templateVersionId: data.templateVersionId ?? null,
          };
          events.set(id, rec);
          return rec;
        }),
        findUnique: jest.fn(async ({ where }: { where: { slug?: string; id?: string } }) => {
          const ev = where.slug
            ? Array.from(events.values()).find((e) => e.slug === where.slug)
            : where.id
              ? events.get(where.id)
              : undefined;
          if (!ev) return null;
          const tpl = ev.templateId ? templates.get(ev.templateId) ?? null : null;
          const tv = ev.templateVersionId
            ? versions.find((v) => v.id === ev.templateVersionId) ?? null
            : null;
          return {
            ...ev,
            template: tpl ? { ...tpl, assets: [] } : null,
            templateVersion: tv,
          };
        }),
      },
      invitation: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
          const ev = events.get(where.id)!;
          const tpl = ev.templateId ? templates.get(ev.templateId) ?? null : null;
          const tv = ev.templateVersionId
            ? versions.find((v) => v.id === ev.templateVersionId) ?? null
            : null;
          return {
            id: `inv-${ev.id}`,
            customMessage: null,
            status: 'SENT',
            rsvpPax: null,
            firstOpenedAt: new Date(),
            guest: {
              name: 'Budi',
              customGreeting: null,
              maxPax: 2,
              tableNumber: null,
            },
            event: {
              ...ev,
              order: null,
              template: tpl ? { ...tpl, assets: [] } : null,
              templateVersion: tv,
            },
          };
        }),
        update: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(prismaMock)),
    };

    const eventsService = new EventsService(
      prismaMock as never,
      { deleteFile: jest.fn(), writeFile: jest.fn() } as never,
    );
    const versionsService = new TemplateVersionsService(prismaMock as never);
    const invitationsService = new InvitationsService(
      prismaMock as never,
      {
        getEligibleContext: jest.fn(async (code: string) => ({
          invitationId: code,
          eventId: code,
          eventDate: new Date('2027-06-01T00:00:00Z'),
        })),
      } as never,
    );

    // 1. Create Event A while v1 is PUBLISHED
    const eventA = await eventsService.create('sa-1', {
      title: 'Event Lama',
      slug: 'event-lama',
      eventDate: '2027-06-01',
      templateId: 'tpl-1',
    });
    expect(eventA.templateVersionId).toBe('tv-v1');

    // 2. Create public draft while v1 is PUBLISHED
    await eventsService.createPublicDraft({
      themeCode: 'GENERIC',
      clientName: 'Sifa',
      clientWhatsapp: '08123456789',
      eventDate: '2027-07-01',
      content: { partnerOneName: 'Sifa', partnerTwoName: 'Satya' },
    }, 'client-1');
    const draftEvent = events.get('evt-2')!;
    expect(draftEvent.templateVersionId).toBe('tv-v1');
    expect(designs).toMatchObject([
      { eventId: 'evt-1', config: configV1 },
      { eventId: 'evt-2', config: configV1 },
    ]);

    // 3. Publish v2 as SUPER_ADMIN
    await versionsService.publishVersion('tpl-1', 'tv-v2', {}, {
      id: 'sa-1',
      email: 'sa@irvite.id',
      role: Role.SUPER_ADMIN,
    });
    expect(templates.get('tpl-1')?.config).toEqual(configV2);

    // 4. Event A (public event endpoint + public invitation endpoint) STILL renders v1 (#19382C)!
    const pubEventA = await eventsService.resolvePublic('event-lama');
    expect(pubEventA.template?.config).toEqual(configV1);

    const pubInvA = await invitationsService.resolvePublic('evt-1', 'Mozilla/5.0');
    expect(pubInvA.template?.config).toEqual(configV1);

    // 5. Newly created Event B picks up v2 (#7A1F2B)
    const eventB = await eventsService.create('sa-1', {
      title: 'Event Baru',
      slug: 'event-baru',
      eventDate: '2027-08-01',
      templateId: 'tpl-1',
    });
    expect(eventB.templateVersionId).toBe('tv-v2');
    const pubEventB = await eventsService.resolvePublic('event-baru');
    expect(pubEventB.template?.config).toEqual(configV2);

    // 6. Legacy event with templateVersionId = null falls back to templates.config (configV2)
    events.set('evt-legacy', {
      id: 'evt-legacy',
      slug: 'event-legacy',
      title: 'Legacy',
      description: null,
      eventDate: new Date('2027-09-01T00:00:00Z'),
      activeUntil: new Date('2028-03-01T00:00:00Z'),
      locationDetails: null,
      content: null,
      status: 'PUBLISHED',
      templateId: 'tpl-1',
      templateVersionId: null,
    });
    const pubLegacyEvent = await eventsService.resolvePublic('event-legacy');
    expect(pubLegacyEvent.template?.config).toEqual(configV2);

    const pubLegacyInv = await invitationsService.resolvePublic(
      'evt-legacy',
      'Mozilla/5.0',
    );
    expect(pubLegacyInv.template?.config).toEqual(configV2);
  });
});
