/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
import {
  copyDesignForUncopiedEvents,
  copyTemplateDesignToEvent,
  lockTemplateRow,
  parseDesignAssets,
  removeEventDesign,
} from './event-design-copy';

const V1 = {
  version: 1,
  theme: { primaryColor: '#111111' },
  sampleData: { couple: 'Contoh' },
};
const V2 = { version: 1, theme: { primaryColor: '#222222' } };

const ASSETS = [
  {
    slot: 'image',
    order: 0,
    storage_key: 'media/a.png',
    mime_type: 'image/png',
  },
  {
    slot: 'music',
    order: 0,
    storage_key: 'media/b.mp3',
    mime_type: 'audio/mpeg',
  },
  {
    slot: 'thumbnail',
    order: 0,
    storage_key: 'media/t.png',
    mime_type: 'image/png',
  },
];

type Row = Record<string, unknown>;

function makeTx(options: {
  renderer?: string;
  config?: unknown;
  assets?: Row[];
  events?: Row[];
  copied?: string[];
  designKeys?: string[];
}) {
  const queries: { sql: string; values: unknown[] }[] = [];
  const copied = options.copied ?? [];
  const tx: any = {
    $queryRaw: jest.fn((strings: any, ...values: unknown[]) => {
      // Tagged template, or a Prisma.Sql object
      const sql: string = Array.isArray(strings)
        ? strings.join('?')
        : strings.sql;
      queries.push({
        sql,
        values: Array.isArray(strings) ? values : strings.values,
      });
      if (sql.includes('FROM template_assets')) {
        return Promise.resolve(options.assets ?? ASSETS);
      }
      if (sql.includes('FROM events')) {
        return Promise.resolve(options.events ?? []);
      }
      if (sql.includes('FROM event_design_versions')) {
        return Promise.resolve(copied.map((id) => ({ event_id: id })));
      }
      if (sql.includes('FROM event_design_assets')) {
        return Promise.resolve(
          (options.designKeys ?? []).map((key) => ({ storage_key: key })),
        );
      }
      return Promise.resolve([]);
    }),
    template: {
      findUnique: jest.fn().mockResolvedValue({
        renderer: options.renderer ?? 'GENERIC',
        config: options.config ?? null,
      }),
    },
    templateVersion: {
      findMany: jest.fn(({ where }: any) =>
        Promise.resolve(
          [
            { id: 'v1', config: V1 },
            { id: 'v2', config: V2 },
          ].filter((version) => where.id.in.includes(version.id)),
        ),
      ),
    },
    templateAsset: { findMany: jest.fn() },
    eventDesignVersion: {
      findFirst: jest.fn(({ where }: any) =>
        Promise.resolve(copied.includes(where.eventId) ? { id: 'x' } : null),
      ),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    eventDesignAsset: {
      createMany: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  return { tx, queries };
}

const input = {
  eventId: 'event-1',
  templateId: 'tpl-1',
  templateVersionId: 'v1',
  createdBy: 'user-1',
};

describe('copyTemplateDesignToEvent', () => {
  it('copies the pinned version and its files into one published design', async () => {
    const { tx, queries } = makeTx({});

    await expect(copyTemplateDesignToEvent(tx, input)).resolves.toBe(true);

    const rows = tx.eventDesignAsset.createMany.mock.calls[0][0].data;
    expect(rows).toEqual([
      {
        id: expect.any(String),
        eventId: 'event-1',
        slot: 'image',
        storageKey: 'media/a.png',
        mimeType: 'image/png',
      },
      {
        id: expect.any(String),
        eventId: 'event-1',
        slot: 'music',
        storageKey: 'media/b.mp3',
        mimeType: 'audio/mpeg',
      },
    ]);
    expect(tx.eventDesignVersion.create).toHaveBeenCalledTimes(1);
    const { data } = tx.eventDesignVersion.create.mock.calls[0][0];
    expect(data).toMatchObject({
      eventId: 'event-1',
      versionNo: 1,
      status: 'PUBLISHED',
      sourceTemplateId: 'tpl-1',
      sourceTemplateVersionId: 'v1',
      createdBy: 'user-1',
      config: { version: 1, theme: { primaryColor: '#111111' } },
      assets: [
        { slot: 'image', order: 0, assetId: rows[0].id },
        { slot: 'music', order: 0, assetId: rows[1].id },
      ],
    });
    expect(data.publishedAt).toBeInstanceOf(Date);
    expect(data.originVersionId).toBe(data.id);
    expect(data.config).not.toHaveProperty('sampleData');
    expect(V1).toHaveProperty('sampleData');

    // The latest committed files, also on TiDB
    const assetRead = queries.find((q) => q.sql.includes('template_assets'));
    expect(assetRead?.sql).toContain('FOR UPDATE');
    expect(assetRead?.values).toEqual(['tpl-1']);
    expect(tx.templateAsset.findMany).not.toHaveBeenCalled();
  });

  it('uses the template config when no version is pinned', async () => {
    const { tx } = makeTx({ config: V2 });
    await copyTemplateDesignToEvent(tx, { ...input, templateVersionId: null });
    const { data } = tx.eventDesignVersion.create.mock.calls[0][0];
    expect(data.config).toEqual(V2);
    expect(data.sourceTemplateVersionId).toBeNull();
  });

  it('uses an empty design when the template has no config at all', async () => {
    const { tx } = makeTx({ assets: [] });
    await copyTemplateDesignToEvent(tx, { ...input, templateVersionId: null });
    const { data } = tx.eventDesignVersion.create.mock.calls[0][0];
    expect(data.config).toEqual({ version: 1 });
    expect(data.assets).toEqual([]);
    expect(tx.eventDesignAsset.createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['a coded template', { renderer: 'CODED' }],
    ['an event that already has a design', { copied: ['event-1'] }],
  ])('writes nothing for %s', async (_name, options) => {
    const { tx } = makeTx(options);
    await expect(copyTemplateDesignToEvent(tx, input)).resolves.toBe(false);
    expect(tx.eventDesignVersion.create).not.toHaveBeenCalled();
    expect(tx.eventDesignAsset.createMany).not.toHaveBeenCalled();
  });
});

describe('copyDesignForUncopiedEvents', () => {
  it('gives each event the config of its own version and skips copied events', async () => {
    const { tx, queries } = makeTx({
      events: [
        { id: 'e1', template_version_id: 'v1' },
        { id: 'e2', template_version_id: 'v2' },
        { id: 'e3', template_version_id: 'v2' },
      ],
      copied: ['e3'],
    });

    await expect(copyDesignForUncopiedEvents(tx, 'tpl-1')).resolves.toBe(2);

    const created = tx.eventDesignVersion.create.mock.calls.map(
      ([arg]: any) => [arg.data.eventId, arg.data.config.theme.primaryColor],
    );
    expect(created).toEqual([
      ['e1', '#111111'],
      ['e2', '#222222'],
    ]);
    const reads = (table: string) =>
      queries.filter((q) => q.sql.includes(`FROM ${table}`));
    expect(reads('template_assets')).toHaveLength(1);
    expect(reads('events')[0].sql).toContain('FOR UPDATE');
    expect(reads('event_design_versions')[0].sql).toContain('FOR UPDATE');
  });

  it('does nothing for a coded template or without events', async () => {
    const coded = makeTx({
      renderer: 'CODED',
      events: [{ id: 'e1', template_version_id: null }],
    });
    await expect(copyDesignForUncopiedEvents(coded.tx, 't')).resolves.toBe(0);
    expect(coded.tx.$queryRaw).not.toHaveBeenCalled();

    const empty = makeTx({});
    await expect(copyDesignForUncopiedEvents(empty.tx, 't')).resolves.toBe(0);
    expect(empty.tx.eventDesignVersion.create).not.toHaveBeenCalled();
  });
});

describe('design rows', () => {
  it('locks the template row with a bound id', async () => {
    const { tx, queries } = makeTx({});
    await lockTemplateRow(tx, 'tpl-1');
    expect(queries).toEqual([
      {
        sql: 'SELECT id FROM templates WHERE id = ? FOR UPDATE',
        values: ['tpl-1'],
      },
    ]);
  });

  it('removes the design of an event and returns its files', async () => {
    const { tx } = makeTx({ designKeys: ['media/a.png'] });
    await expect(removeEventDesign(tx, 'e1')).resolves.toEqual(['media/a.png']);
    const where = { where: { eventId: 'e1' } };
    expect(tx.eventDesignVersion.deleteMany).toHaveBeenCalledWith(where);
    expect(tx.eventDesignAsset.deleteMany).toHaveBeenCalledWith(where);
  });

  it('drops broken asset entries', () => {
    const good = { slot: 'image', order: 0, assetId: 'a1' };
    expect(
      parseDesignAssets([
        good,
        null,
        'x',
        { slot: 'image', order: '0', assetId: 'a2' },
        { slot: 1, order: 0, assetId: 'a3' },
        { slot: 'image', order: 1 },
      ]),
    ).toEqual([good]);
    expect(parseDesignAssets(null)).toEqual([]);
    expect(parseDesignAssets({ 0: good })).toEqual([]);
  });
});
