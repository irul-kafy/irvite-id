/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await */
import { Role } from 'database';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

/**
 * A small in-memory database for the event design tests: it keeps rows, answers the
 * queries the services use, records the order of row locks and rolls a transaction back.
 */
type Row = Record<string, any>;

export const EVENT = 'e0000000-0000-4000-8000-000000000001';
export const OTHER_EVENT = 'e0000000-0000-4000-8000-000000000002';
export const TEMPLATE = '70000000-0000-4000-8000-000000000001';
export const OTHER_TEMPLATE = '70000000-0000-4000-8000-000000000002';
export const OWNER: AuthenticatedUser = {
  id: 'owner',
  email: 'owner@test',
  role: Role.ADMIN,
};
export const STRANGER: AuthenticatedUser = {
  id: 'stranger',
  email: 'stranger@test',
  role: Role.ADMIN,
};
export const SUPER: AuthenticatedUser = {
  id: 'super',
  email: 'super@test',
  role: Role.SUPER_ADMIN,
};

const DAY = 24 * 60 * 60 * 1000;
export const ago = (days: number) => new Date(Date.now() - days * DAY);
export const uuid = (n: number) =>
  `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The smallest design the config validator accepts. */
export const VALID_CONFIG = {
  version: 1,
  theme: {
    primaryColor: '#1B4D3E',
    secondaryColor: '#C5A365',
    backgroundColor: '#F3F6F4',
    textColor: '#1E293B',
  },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
  sections: ['hero', 'eventDetails', 'rsvp', 'closing'].map((id, order) => ({
    id,
    enabled: true,
    order,
    variant: 'default',
  })),
};

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, want]) => {
    if (want === undefined) return true;
    const have = row[key];
    if (want instanceof Date) return have?.getTime() === want.getTime();
    if (want && typeof want === 'object') {
      if ('in' in want) return want.in.includes(have);
      if ('not' in want) return have !== want.not;
    }
    return have === want;
  });
}

export function makeDesignDb() {
  const state = {
    events: [
      {
        id: EVENT,
        userId: OWNER.id,
        status: 'PUBLISHED',
        templateId: TEMPLATE,
        templateVersionId: 'tv1',
      },
      {
        id: OTHER_EVENT,
        userId: STRANGER.id,
        status: 'PUBLISHED',
        templateId: TEMPLATE,
        templateVersionId: 'tv1',
      },
    ] as Row[],
    templates: [
      {
        id: TEMPLATE,
        name: 'Senja Danau',
        themeCode: 'SENJA_DANAU',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
        config: { version: 1, from: 'template' },
      },
      {
        id: OTHER_TEMPLATE,
        name: 'Kebun Pagi',
        themeCode: 'KEBUN_PAGI',
        renderer: 'GENERIC',
        status: 'AVAILABLE',
        config: { version: 1, from: 'other' },
      },
    ] as Row[],
    templateVersions: [
      {
        id: 'tv1',
        templateId: TEMPLATE,
        versionNo: 1,
        status: 'PUBLISHED',
        config: { version: 1, from: 'pinned', sampleData: { a: 1 } },
      },
    ] as Row[],
    templateAssets: [] as Row[],
    versions: [] as Row[],
    assets: [] as Row[],
  };
  const locks: string[] = [];
  let ids = 0;

  const eventView = (event?: Row) =>
    event && {
      ...event,
      template: state.templates.find((t) => t.id === event.templateId) ?? null,
    };
  const table = (name: 'versions' | 'assets' | 'templateAssets') => ({
    findFirst: async ({ where }: Row) =>
      state[name].find((row) => matches(row, where)) ?? null,
    findUnique: async ({ where }: Row) =>
      state[name].find((row) => matches(row, where)) ?? null,
    findMany: async ({ where }: Row) =>
      state[name].filter((row) => matches(row, where)).map((r) => ({ ...r })),
    create: async ({ data }: Row) => {
      const row = {
        id: `new-${++ids}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        publishedAt: null,
        originVersionId: null,
        ...data,
      };
      state[name].push(row);
      return { ...row };
    },
    createMany: async ({ data }: Row) => {
      for (const row of data)
        state[name].push({ createdAt: new Date(), ...row });
      return { count: data.length };
    },
    update: async ({ where, data }: Row) => {
      const row = state[name].find((r) => matches(r, where))!;
      Object.assign(row, { updatedAt: new Date() }, data);
      return { ...row };
    },
    updateMany: async ({ where, data }: Row) => {
      const rows = state[name].filter((r) => matches(r, where));
      rows.forEach((r) => Object.assign(r, { updatedAt: new Date() }, data));
      return { count: rows.length };
    },
    deleteMany: async ({ where }: Row) => {
      const before = state[name].length;
      state[name] = state[name].filter((r) => !matches(r, where));
      return { count: before - state[name].length };
    },
  });

  const queryRaw = async (strings: TemplateStringsArray, ...values: any[]) => {
    const sql = strings.join('?').replace(/\s+/g, ' ');
    if (!sql.includes('FOR UPDATE')) throw new Error(`unlocked read: ${sql}`);
    if (sql.includes('FROM templates')) {
      if (!locks.includes(`template:${values[0]}`)) {
        locks.push(`template:${values[0]}`);
      }
      return state.templates.filter((t) => t.id === values[0]);
    }
    if (sql.includes('FROM events')) {
      locks.push('event');
      return state.events
        .filter((e) => e.id === values[0])
        .map((e) => ({
          status: e.status,
          template_id: e.templateId,
          template_version_id: e.templateVersionId,
        }));
    }
    if (sql.includes('FROM event_design_versions WHERE event_id')) {
      locks.push('versions');
      return state.versions
        .filter((v) => v.eventId === values[0])
        .map((v) => ({
          id: v.id,
          version_no: v.versionNo,
          status: v.status,
          // MariaDB hands JSON back as text
          assets: JSON.stringify(v.assets),
          origin_version_id: v.originVersionId ?? null,
          source_template_id: v.sourceTemplateId ?? null,
          source_template_version_id: v.sourceTemplateVersionId ?? null,
          updated_at: v.updatedAt,
          published_at: v.publishedAt,
        }));
    }
    if (sql.includes('FROM event_design_versions WHERE id')) {
      return state.versions
        .filter((v) => v.id === values[0])
        .map((v) => ({ config: JSON.stringify(v.config) }));
    }
    if (sql.includes('FROM event_design_assets')) {
      return state.assets
        .filter((a) => a.eventId === values[0])
        .map((a) => ({
          id: a.id,
          slot: a.slot,
          storage_key: a.storageKey,
          mime_type: a.mimeType,
          created_at: a.createdAt,
        }));
    }
    if (sql.includes('FROM template_versions')) {
      return state.templateVersions
        .filter((v) => v.templateId === values[0] && v.status === 'PUBLISHED')
        .sort((a, b) => b.versionNo - a.versionNo)
        .slice(0, 1)
        .map((v) => ({ id: v.id, config: JSON.stringify(v.config) }));
    }
    if (sql.includes('FROM template_assets')) {
      return state.templateAssets
        .filter((a) => a.templateId === values[0])
        .map((a) => ({
          slot: a.slot,
          order: a.order,
          storage_key: a.storageKey,
          mime_type: a.mimeType,
        }));
    }
    throw new Error(`unexpected query: ${sql}`);
  };

  const prisma: any = {
    event: {
      findFirst: async ({ where }: Row) =>
        eventView(state.events.find((e) => matches(e, where))) ?? null,
      update: async ({ where, data }: Row) => {
        const row = state.events.find((e) => matches(e, where))!;
        Object.assign(row, data);
        return { ...row };
      },
    },
    template: {
      findUnique: async ({ where }: Row) =>
        state.templates.find((t) => t.id === where.id) ?? null,
      findMany: async ({ where }: Row) =>
        state.templates.filter((t) => matches(t, where)),
    },
    templateVersion: {
      findUnique: async ({ where }: Row) =>
        state.templateVersions.find((v) => v.id === where.id) ?? null,
      findMany: async ({ where }: Row) =>
        state.templateVersions.filter((v) => matches(v, where)),
    },
    templateAsset: table('templateAssets'),
    eventDesignVersion: table('versions'),
    eventDesignAsset: table('assets'),
    $queryRaw: queryRaw,
    $transaction: async (run: (tx: any) => Promise<unknown>) => {
      const saved = {
        events: state.events.map((r) => ({ ...r })),
        versions: state.versions.map((r) => ({ ...r })),
        assets: state.assets.map((r) => ({ ...r })),
      };
      try {
        return await run(prisma);
      } catch (error) {
        Object.assign(state, saved);
        throw error;
      }
    },
  };

  const storage: any = {
    blobEnabled: false,
    deleteFile: jest.fn().mockResolvedValue(undefined),
    getStoredSize: jest.fn().mockResolvedValue(1024),
    getFileStat: jest.fn().mockResolvedValue({ size: 100 }),
    writeFile: jest.fn().mockResolvedValue(undefined),
    generateKey: jest.fn((ext: string) => `media/new-${++ids}.${ext}`),
  };
  const activityLogs = { record: jest.fn().mockResolvedValue(null) };

  const addAsset = (n: number, slot = 'image', extra: Row = {}) => {
    state.assets.push({
      id: uuid(n),
      eventId: EVENT,
      slot,
      storageKey: `media/${n}`,
      mimeType: 'image/png',
      createdAt: ago(10),
      ...extra,
    });
    return uuid(n);
  };
  const addVersion = (versionNo: number, status: string, extra: Row = {}) => {
    const row: Row = {
      id: `v${versionNo}`,
      eventId: EVENT,
      versionNo,
      status,
      config: { version: 1, no: versionNo },
      assets: [],
      originVersionId: 'v1',
      sourceTemplateId: TEMPLATE,
      sourceTemplateVersionId: 'tv1',
      createdBy: OWNER.id,
      createdAt: ago(10),
      updatedAt: ago(5),
      publishedAt: status === 'DRAFT' ? null : ago(10 - versionNo / 10),
      ...extra,
    };
    state.versions.push(row);
    return row;
  };
  return { state, locks, prisma, storage, activityLogs, addAsset, addVersion };
}
