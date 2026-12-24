import { Logger } from '@nestjs/common';
import { PrismaService, withServerlessPoolDefaults } from './prisma.service';

describe('PrismaService.ensureSchemaCompatibility', () => {
  let service: PrismaService;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    service = new PrismaService();
    // Prevent actual connection attempts in unit tests
    jest.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    jest.spyOn(service, '$disconnect').mockResolvedValue(undefined as never);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('runs only read-only queries and never executes DDL or DELETE on startup', async () => {
    const executedRawQueries: string[] = [];
    jest.spyOn(service, '$queryRawUnsafe').mockImplementation((async (sql: string, ..._params: unknown[]) => {
      executedRawQueries.push(sql);
      if (sql.includes('SELECT DATABASE()')) {
        return [{ db: 'test_db' }] as never;
      }
      if (sql.includes('information_schema.TABLES')) {
        return [
          { TABLE_NAME: 'users' },
          { TABLE_NAME: 'events' },
          { TABLE_NAME: 'guests' },
          { TABLE_NAME: 'invitations' },
          { TABLE_NAME: 'orders' },
          { TABLE_NAME: 'activity_logs' },
          { TABLE_NAME: 'wishes' },
          { TABLE_NAME: 'offline_sync_ops' },
          { TABLE_NAME: 'master_pricing_configs' },
          { TABLE_NAME: 'hero_showcase_configs' },
          { TABLE_NAME: 'hero_showcase_assets' },
        ] as never;
      }
      if (sql.includes('information_schema.COLUMNS')) {
        return [
          { TABLE_NAME: 'guests', COLUMN_NAME: 'table_number' },
          { TABLE_NAME: 'guests', COLUMN_NAME: 'is_walk_in' },
          { TABLE_NAME: 'events', COLUMN_NAME: 'active_until' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'first_opened_at' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'last_opened_at' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'open_count' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'options' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'pricing_version' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'event_id', IS_NULLABLE: 'YES' },
        ] as never;
      }
      return [] as never;
    }) as never);

    const executeRawUnsafeSpy = jest.spyOn(service, '$executeRawUnsafe').mockResolvedValue(0 as never);

    await service.onModuleInit();

    // Verify $executeRawUnsafe was NEVER called on startup
    expect(executeRawUnsafeSpy).not.toHaveBeenCalled();

    // Verify all executed queries are read-only SELECT queries
    expect(executedRawQueries.length).toBeGreaterThan(0);
    for (const q of executedRawQueries) {
      expect(q.trim().toUpperCase().startsWith('SELECT')).toBe(true);
      expect(q.toUpperCase().includes('DELETE')).toBe(false);
      expect(q.toUpperCase().includes('ALTER')).toBe(false);
      expect(q.toUpperCase().includes('DROP')).toBe(false);
    }

    // No warning should be logged when all schema requirements are satisfied
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('logs a clear warning when essential tables or columns are missing', async () => {
    jest.spyOn(service, '$queryRawUnsafe').mockImplementation((async (sql: string, ..._params: unknown[]) => {
      if (sql.includes('SELECT DATABASE()')) {
        return [{ db: 'test_db' }] as never;
      }
      if (sql.includes('information_schema.TABLES')) {
        // Missing 'wishes' and 'offline_sync_ops'
        return [
          { TABLE_NAME: 'users' },
          { TABLE_NAME: 'events' },
          { TABLE_NAME: 'guests' },
          { TABLE_NAME: 'invitations' },
          { TABLE_NAME: 'orders' },
          { TABLE_NAME: 'activity_logs' },
        ] as never;
      }
      if (sql.includes('information_schema.COLUMNS')) {
        // Missing 'orders.options'
        return [
          { TABLE_NAME: 'guests', COLUMN_NAME: 'table_number' },
          { TABLE_NAME: 'guests', COLUMN_NAME: 'is_walk_in' },
          { TABLE_NAME: 'events', COLUMN_NAME: 'active_until' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'first_opened_at' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'last_opened_at' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'open_count' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'pricing_version' },
        ] as never;
      }
      return [] as never;
    }) as never);

    await service.onModuleInit();

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Missing essential table(s): wishes, offline_sync_ops, master_pricing_configs, hero_showcase_configs, hero_showcase_assets',
      ),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Missing essential column(s): orders.options'),
    );
  });

  it('logs an advisory warning when orders.event_id is NOT NULL', async () => {
    jest.spyOn(service, '$queryRawUnsafe').mockImplementation((async (sql: string, ..._params: unknown[]) => {
      if (sql.includes('SELECT DATABASE()')) {
        return [{ db: 'test_db' }] as never;
      }
      if (sql.includes('information_schema.TABLES')) {
        return [
          { TABLE_NAME: 'users' },
          { TABLE_NAME: 'events' },
          { TABLE_NAME: 'guests' },
          { TABLE_NAME: 'invitations' },
          { TABLE_NAME: 'orders' },
          { TABLE_NAME: 'activity_logs' },
          { TABLE_NAME: 'wishes' },
          { TABLE_NAME: 'offline_sync_ops' },
          { TABLE_NAME: 'master_pricing_configs' },
          { TABLE_NAME: 'hero_showcase_configs' },
          { TABLE_NAME: 'hero_showcase_assets' },
        ] as never;
      }
      if (sql.includes('information_schema.COLUMNS')) {
        return [
          { TABLE_NAME: 'guests', COLUMN_NAME: 'table_number' },
          { TABLE_NAME: 'guests', COLUMN_NAME: 'is_walk_in' },
          { TABLE_NAME: 'events', COLUMN_NAME: 'active_until' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'first_opened_at' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'last_opened_at' },
          { TABLE_NAME: 'invitations', COLUMN_NAME: 'open_count' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'options' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'pricing_version' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'event_id', IS_NULLABLE: 'NO' },
        ] as never;
      }
      return [] as never;
    }) as never);

    await service.onModuleInit();

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Column "orders.event_id" is NOT NULL'),
    );
  });

  it('skips the schema scan on Vercel, where it would delay every cold start', async () => {
    const vercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    try {
      const query = jest
        .spyOn(service, '$queryRawUnsafe')
        .mockResolvedValue([] as never);
      const connect = jest.spyOn(service, '$connect');
      await service.onModuleInit();
      expect(query).not.toHaveBeenCalled();
      expect(connect).toHaveBeenCalled();
    } finally {
      if (vercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = vercel;
    }
  });
});

describe('withServerlessPoolDefaults', () => {
  const vercel = { VERCEL: '1' };
  const base = 'mysql://u:p%40ss@db.example:4000/app';

  it('leaves the url alone outside Vercel or without a url', () => {
    expect(withServerlessPoolDefaults(base, {})).toBeUndefined();
    expect(withServerlessPoolDefaults(undefined, vercel)).toBeUndefined();
  });

  it('adds the defaults and keeps credentials and other parameters', () => {
    expect(withServerlessPoolDefaults(base, vercel)).toBe(
      `${base}?connection_limit=5&pool_timeout=20&connect_timeout=10`,
    );
    expect(withServerlessPoolDefaults(`${base}?sslaccept=strict`, vercel)).toBe(
      `${base}?sslaccept=strict&connection_limit=5&pool_timeout=20&connect_timeout=10`,
    );
  });

  it('never overrides a value set in DATABASE_URL', () => {
    expect(
      withServerlessPoolDefaults(`${base}?connection_limit=3`, vercel),
    ).toBe(`${base}?connection_limit=3&pool_timeout=20&connect_timeout=10`);
    expect(
      withServerlessPoolDefaults(
        `${base}?connect_timeout=5&pool_timeout=9&connection_limit=3`,
        vercel,
      ),
    ).toBeUndefined();
  });
});
