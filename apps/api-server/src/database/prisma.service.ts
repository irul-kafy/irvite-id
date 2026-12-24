import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from 'database';

/** Applied on Vercel only, and only for parameters DATABASE_URL does not set itself. */
const SERVERLESS_POOL_DEFAULTS = {
  connection_limit: '5',
  pool_timeout: '20',
  connect_timeout: '10',
} as const;

/**
 * Prisma sizes its pool from the CPU count, which says little on a serverless
 * instance. A fixed, small pool keeps many instances within the database limit, and
 * a longer wait lets a burst queue up instead of failing.
 * Returns undefined when Prisma should read DATABASE_URL on its own.
 */
export function withServerlessPoolDefaults(
  url: string | undefined,
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  if (!env.VERCEL || !url) return undefined;
  const missing = Object.entries(SERVERLESS_POOL_DEFAULTS).filter(
    ([name]) => !new RegExp(`[?&]${name}=`).test(url),
  );
  if (missing.length === 0) return undefined;
  const query = missing.map(([name, value]) => `${name}=${value}`).join('&');
  return `${url}${url.includes('?') ? '&' : '?'}${query}`;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const url = withServerlessPoolDefaults(process.env.DATABASE_URL);
    super(url ? { datasources: { db: { url } } } : undefined);
  }

  async onModuleInit() {
    await this.$connect();
    // The check scans information_schema, which is slow on TiDB. On Vercel it would
    // run before the first request of every new instance, so it is skipped there.
    if (!process.env.VERCEL) {
      await this.ensureSchemaCompatibility();
    }
    this.logger.log('PrismaService connected to database.');
  }

  /**
   * Cold-start schema check:
   * Only inspects existing essential tables and columns in read-only mode.
   * Never executes DDL or destructive DELETE queries on startup.
   * If any schema elements are missing, logs a clear warning directing the
   * operator to run "node scripts/schema-sync.cjs".
   */
  private async ensureSchemaCompatibility() {
    const requiredTables = [
      'users',
      'events',
      'guests',
      'invitations',
      'orders',
      'activity_logs',
      'wishes',
      'offline_sync_ops',
      'master_pricing_configs',
      'hero_showcase_configs',
      'hero_showcase_assets',
    ];

    const requiredColumns: Record<string, string[]> = {
      guests: ['table_number', 'is_walk_in'],
      events: ['active_until'],
      invitations: ['first_opened_at', 'last_opened_at', 'open_count'],
      orders: ['options', 'pricing_version'],
    };

    try {
      const dbRows = await this.$queryRawUnsafe<Array<{ db?: string; DATABASE?: string }>>(
        'SELECT DATABASE() AS db',
      );
      const currentDb = dbRows?.[0]?.db || dbRows?.[0]?.DATABASE;
      if (!currentDb) {
        return;
      }

      const tableRows = await this.$queryRawUnsafe<Array<{ TABLE_NAME: string }>>(
        'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
        currentDb,
      );
      const existingTables = new Set(
        Array.isArray(tableRows) ? tableRows.map((r) => r.TABLE_NAME) : [],
      );

      const missingTables = requiredTables.filter((t) => !existingTables.has(t));
      if (missingTables.length > 0) {
        this.logger.warn(
          `[SchemaCompatibility] Missing essential table(s): ${missingTables.join(', ')}. Please run "node scripts/schema-sync.cjs" to synchronize the database schema.`,
        );
      }

      const columnRows = await this.$queryRawUnsafe<
        Array<{ TABLE_NAME: string; COLUMN_NAME: string; IS_NULLABLE?: string }>
      >(
        'SELECT TABLE_NAME, COLUMN_NAME, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?',
        currentDb,
      );
      const existingColumns = new Set(
        Array.isArray(columnRows)
          ? columnRows.map((r) => `${r.TABLE_NAME}.${r.COLUMN_NAME}`)
          : [],
      );

      const missingColumns: string[] = [];
      for (const [table, cols] of Object.entries(requiredColumns)) {
        if (!existingTables.has(table)) {
          continue;
        }
        for (const col of cols) {
          if (!existingColumns.has(`${table}.${col}`)) {
            missingColumns.push(`${table}.${col}`);
          }
        }
      }

      if (missingColumns.length > 0) {
        this.logger.warn(
          `[SchemaCompatibility] Missing essential column(s): ${missingColumns.join(', ')}. Please run "node scripts/schema-sync.cjs" to synchronize the database schema.`,
        );
      }

      // Check nullability of orders.event_id (advisory warning only)
      if (existingTables.has('orders')) {
        const eventIdCol = Array.isArray(columnRows)
          ? columnRows.find(
              (r) =>
                r.TABLE_NAME?.toLowerCase() === 'orders' &&
                r.COLUMN_NAME?.toLowerCase() === 'event_id',
            )
          : null;
        if (eventIdCol && (eventIdCol.IS_NULLABLE || '').toUpperCase() !== 'YES') {
          this.logger.warn(
            '[SchemaCompatibility] Column "orders.event_id" is NOT NULL. Expected nullable VARCHAR(191) NULL with ON DELETE SET NULL. Please run "node scripts/schema-sync.cjs --apply" to synchronize.',
          );
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[SchemaCompatibility] Read-only schema verification skipped or restricted: ${msg}`,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('PrismaService disconnected from database.');
  }
}
