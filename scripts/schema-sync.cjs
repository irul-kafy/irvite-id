#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * scripts/schema-sync.cjs
 *
 * Manual idempotent schema synchronization utility for operators.
 * Safely applies additive schema changes (tables, columns, indexes)
 * and reports the outcome of each statement.
 *
 * Default mode: DRY-RUN (no database mutations).
 * Pass --apply to execute changes.
 * Pass --clean-orphans to run orphaned data cleanup (guarded).
 * Pass --force to allow cleaning > 50 orphaned rows.
 * Pass --with-guest-unique to check duplicates and create UNIQUE(event_id, phone_number) on guests.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

function loadEnvironment() {
  if (process.env.DATABASE_URL) return;

  const envCandidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '.env'),
    path.resolve(__dirname, '../apps/api-server/.env'),
  ];

  for (const envPath of envCandidates) {
    if (fs.existsSync(envPath)) {
      if (typeof process.loadEnvFile === 'function') {
        try {
          process.loadEnvFile(envPath);
        } catch {
          // ignore parsing error and fallback
        }
      }
      if (process.env.DATABASE_URL) return;

      try {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
            const idx = trimmed.indexOf('=');
            const key = trimmed.slice(0, idx).trim();
            let val = trimmed.slice(idx + 1).trim();
            if (
              (val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))
            ) {
              val = val.slice(1, -1);
            }
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      } catch {
        // ignore
      }

      if (process.env.DATABASE_URL) return;
    }
  }
}

const SCHEMA_STATEMENTS = [
  {
    id: 'guests_table_number',
    name: 'guests.table_number column',
    table: 'guests',
    column: 'table_number',
    sql: 'ALTER TABLE `guests` ADD COLUMN `table_number` VARCHAR(191) NULL',
  },
  {
    id: 'wishes_table',
    name: 'wishes table',
    table: 'wishes',
    sql: `CREATE TABLE IF NOT EXISTS \`wishes\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`event_id\` VARCHAR(191) NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`message\` VARCHAR(500) NOT NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX \`wishes_event_id_idx\`(\`event_id\`),
      INDEX \`wishes_event_id_created_at_idx\`(\`event_id\`, \`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'offline_sync_ops_table',
    name: 'offline_sync_ops table',
    table: 'offline_sync_ops',
    sql: `CREATE TABLE IF NOT EXISTS \`offline_sync_ops\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`event_id\` VARCHAR(191) NOT NULL,
      \`op_type\` VARCHAR(191) NOT NULL,
      \`status\` VARCHAR(191) NOT NULL,
      \`device_id\` VARCHAR(191) NULL,
      \`scanned_by_id\` VARCHAR(191) NULL,
      \`client_timestamp\` DATETIME(3) NOT NULL,
      \`details\` TEXT NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX \`offline_sync_ops_event_id_idx\`(\`event_id\`),
      INDEX \`offline_sync_ops_event_id_created_at_idx\`(\`event_id\`, \`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'events_active_until',
    name: 'events.active_until column',
    table: 'events',
    column: 'active_until',
    sql: 'ALTER TABLE `events` ADD COLUMN `active_until` DATETIME(3) NULL',
  },
  {
    id: 'orders_table',
    name: 'orders table',
    table: 'orders',
    sql: `CREATE TABLE IF NOT EXISTS \`orders\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`event_id\` VARCHAR(191) NULL,
      \`reference_code\` VARCHAR(191) NOT NULL,
      \`client_name\` VARCHAR(191) NOT NULL,
      \`client_whatsapp\` VARCHAR(191) NOT NULL,
      \`package_code\` VARCHAR(191) NOT NULL DEFAULT 'GOLD',
      \`price_amount\` INTEGER NOT NULL DEFAULT 199000,
      \`status\` ENUM('DRAFT', 'AWAITING_PAYMENT', 'PAID', 'IN_PROGRESS', 'LIVE', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
      \`paid_at\` DATETIME(3) NULL,
      \`payment_proof_media_id\` VARCHAR(191) NULL,
      \`notes\` TEXT NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE INDEX \`orders_event_id_key\`(\`event_id\`),
      UNIQUE INDEX \`orders_reference_code_key\`(\`reference_code\`),
      INDEX \`orders_status_idx\`(\`status\`),
      INDEX \`orders_reference_code_idx\`(\`reference_code\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'orders_event_id_nullable',
    name: 'orders.event_id nullability (VARCHAR(191) NULL)',
    table: 'orders',
    column: 'event_id',
    checkNullable: true,
    sql: 'ALTER TABLE `orders` MODIFY `event_id` VARCHAR(191) NULL',
  },
  {
    id: 'activity_logs_table',
    name: 'activity_logs table',
    table: 'activity_logs',
    sql: `CREATE TABLE IF NOT EXISTS \`activity_logs\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`actor_user_id\` VARCHAR(191) NULL,
      \`actor_role\` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NULL,
      \`action\` VARCHAR(100) NOT NULL,
      \`entity_type\` VARCHAR(60) NOT NULL,
      \`entity_id\` VARCHAR(191) NOT NULL,
      \`event_id\` VARCHAR(191) NULL,
      \`metadata\` JSON NULL,
      \`ip\` VARCHAR(64) NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX \`activity_logs_event_id_created_at_idx\`(\`event_id\`, \`created_at\`),
      INDEX \`activity_logs_actor_user_id_created_at_idx\`(\`actor_user_id\`, \`created_at\`),
      INDEX \`activity_logs_action_idx\`(\`action\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'invitations_first_opened_at',
    name: 'invitations.first_opened_at column',
    table: 'invitations',
    column: 'first_opened_at',
    sql: 'ALTER TABLE `invitations` ADD COLUMN `first_opened_at` DATETIME(3) NULL',
  },
  {
    id: 'invitations_last_opened_at',
    name: 'invitations.last_opened_at column',
    table: 'invitations',
    column: 'last_opened_at',
    sql: 'ALTER TABLE `invitations` ADD COLUMN `last_opened_at` DATETIME(3) NULL',
  },
  {
    id: 'invitations_open_count',
    name: 'invitations.open_count column',
    table: 'invitations',
    column: 'open_count',
    sql: 'ALTER TABLE `invitations` ADD COLUMN `open_count` INTEGER NOT NULL DEFAULT 0',
  },
  {
    id: 'guests_is_walk_in',
    name: 'guests.is_walk_in column',
    table: 'guests',
    column: 'is_walk_in',
    sql: 'ALTER TABLE `guests` ADD COLUMN `is_walk_in` BOOLEAN NOT NULL DEFAULT false',
  },
  {
    id: 'orders_options',
    name: 'orders.options column',
    table: 'orders',
    column: 'options',
    sql: 'ALTER TABLE `orders` ADD COLUMN `options` JSON NULL',
  },
  {
    id: 'orders_pricing_version',
    name: 'orders.pricing_version column',
    table: 'orders',
    column: 'pricing_version',
    sql: 'ALTER TABLE `orders` ADD COLUMN `pricing_version` INT NOT NULL DEFAULT 1',
  },
  {
    id: 'guests_migration_audit_table',
    name: 'guests_migration_audit table',
    table: 'guests_migration_audit',
    sql: `CREATE TABLE IF NOT EXISTS \`guests_migration_audit\` (
      \`guest_id\` VARCHAR(191) NOT NULL,
      \`event_id\` VARCHAR(191) NOT NULL,
      \`old_category\` VARCHAR(191) NULL,
      \`old_phone_number\` VARCHAR(191) NULL,
      \`change_reason\` VARCHAR(191) NOT NULL,
      \`captured_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`guest_id\`),
      INDEX \`guests_migration_audit_event_id_idx\`(\`event_id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'master_pricing_configs_table',
    name: 'master_pricing_configs table',
    table: 'master_pricing_configs',
    sql: `CREATE TABLE IF NOT EXISTS \`master_pricing_configs\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`version\` INT NOT NULL DEFAULT 1,
      \`config\` JSON NOT NULL,
      \`created_by\` VARCHAR(191) NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX \`master_pricing_configs_created_at_idx\`(\`created_at\`),
      INDEX \`master_pricing_configs_version_created_at_idx\`(\`version\`, \`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'hero_showcase_configs_table',
    name: 'hero_showcase_configs table',
    table: 'hero_showcase_configs',
    sql: `CREATE TABLE IF NOT EXISTS \`hero_showcase_configs\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`version\` INT NOT NULL DEFAULT 1,
      \`config\` JSON NOT NULL,
      \`created_by\` VARCHAR(191) NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX \`hero_showcase_configs_created_at_idx\`(\`created_at\`),
      INDEX \`hero_showcase_configs_version_created_at_idx\`(\`version\`, \`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'hero_showcase_assets_table',
    name: 'hero_showcase_assets table',
    table: 'hero_showcase_assets',
    sql: `CREATE TABLE IF NOT EXISTS \`hero_showcase_assets\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`storage_key\` VARCHAR(191) NOT NULL,
      \`mime_type\` VARCHAR(100) NOT NULL,
      \`size_bytes\` INT NOT NULL,
      \`data\` MEDIUMBLOB NULL,
      \`created_by\` VARCHAR(191) NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE INDEX \`hero_showcase_assets_storage_key_key\`(\`storage_key\`),
      INDEX \`hero_showcase_assets_created_at_idx\`(\`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'client_reviews_table',
    name: 'client_reviews table',
    table: 'client_reviews',
    sql: `CREATE TABLE IF NOT EXISTS \`client_reviews\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`event_id\` VARCHAR(191) NULL,
      \`couple_name\` VARCHAR(191) NOT NULL,
      \`event_date\` DATETIME(3) NOT NULL,
      \`location\` VARCHAR(191) NULL,
      \`rating\` INT NOT NULL,
      \`comment\` TEXT NOT NULL,
      \`photo_url\` VARCHAR(500) NULL,
      \`is_visible\` BOOLEAN NOT NULL DEFAULT true,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE INDEX \`client_reviews_event_id_key\`(\`event_id\`),
      INDEX \`client_reviews_is_visible_created_at_idx\`(\`is_visible\`, \`created_at\`),
      INDEX \`client_reviews_created_at_idx\`(\`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'showcase_testimonial_configs_table',
    name: 'showcase_testimonial_configs table',
    table: 'showcase_testimonial_configs',
    sql: `CREATE TABLE IF NOT EXISTS \`showcase_testimonial_configs\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`version\` INT NOT NULL DEFAULT 1,
      \`config\` JSON NOT NULL,
      \`created_by\` VARCHAR(191) NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX \`showcase_testimonial_configs_created_at_idx\`(\`created_at\`),
      INDEX \`showcase_testimonial_configs_version_created_at_idx\`(\`version\`, \`created_at\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'template_versions_table',
    name: 'template_versions table',
    table: 'template_versions',
    sql: `CREATE TABLE IF NOT EXISTS \`template_versions\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`template_id\` VARCHAR(191) NOT NULL,
      \`version_no\` INT NOT NULL,
      \`status\` ENUM('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
      \`config\` JSON NOT NULL,
      \`created_by\` VARCHAR(191) NULL,
      \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      \`published_at\` DATETIME(3) NULL,
      \`changelog\` TEXT NULL,
      UNIQUE INDEX \`template_versions_template_id_version_no_key\`(\`template_id\`, \`version_no\`),
      INDEX \`template_versions_template_id_status_idx\`(\`template_id\`, \`status\`),
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  },
  {
    id: 'events_template_version_id',
    name: 'events.template_version_id column',
    table: 'events',
    column: 'template_version_id',
    sql: 'ALTER TABLE `events` ADD COLUMN `template_version_id` VARCHAR(191) NULL',
  },
  {
    id: 'users_role_template_editor',
    name: 'users.role enum includes TEMPLATE_EDITOR',
    table: 'users',
    column: 'role',
    checkEnumValue: 'TEMPLATE_EDITOR',
    baseEnumValues: ['SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR'],
    defaultNullable: false,
    sql: "ALTER TABLE `users` MODIFY COLUMN `role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NOT NULL",
  },
  {
    id: 'activity_logs_actor_role_template_editor',
    name: 'activity_logs.actor_role enum includes TEMPLATE_EDITOR',
    table: 'activity_logs',
    column: 'actor_role',
    checkEnumValue: 'TEMPLATE_EDITOR',
    baseEnumValues: ['SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR'],
    defaultNullable: true,
    sql: "ALTER TABLE `activity_logs` MODIFY COLUMN `actor_role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NULL",
  },
  {
    id: 'events_family_scanner_enabled',
    name: 'events.family_scanner_enabled column',
    table: 'events',
    column: 'family_scanner_enabled',
    sql: 'ALTER TABLE `events` ADD COLUMN `family_scanner_enabled` BOOLEAN NOT NULL DEFAULT false',
  },
  {
    id: 'events_family_scanner_opened_at',
    name: 'events.family_scanner_opened_at column',
    table: 'events',
    column: 'family_scanner_opened_at',
    sql: 'ALTER TABLE `events` ADD COLUMN `family_scanner_opened_at` DATETIME(3) NULL',
  },
  {
    id: 'events_family_scanner_closed_at',
    name: 'events.family_scanner_closed_at column',
    table: 'events',
    column: 'family_scanner_closed_at',
    sql: 'ALTER TABLE `events` ADD COLUMN `family_scanner_closed_at` DATETIME(3) NULL',
  },
  {
    id: 'events_family_scanner_updated_by_id',
    name: 'events.family_scanner_updated_by_id column',
    table: 'events',
    column: 'family_scanner_updated_by_id',
    sql: 'ALTER TABLE `events` ADD COLUMN `family_scanner_updated_by_id` VARCHAR(191) NULL',
  },
  {
    id: 'attendances_scanned_by_id_nullable',
    name: 'attendances.scanned_by_id nullability (VARCHAR(191) NULL)',
    table: 'attendances',
    column: 'scanned_by_id',
    checkNullable: true,
    sql: 'ALTER TABLE `attendances` MODIFY COLUMN `scanned_by_id` VARCHAR(191) NULL',
  },
  {
    id: 'attendances_scanner_source',
    name: 'attendances.scanner_source column',
    table: 'attendances',
    column: 'scanner_source',
    sql: "ALTER TABLE `attendances` ADD COLUMN `scanner_source` VARCHAR(20) NOT NULL DEFAULT 'STAFF'",
  },
  {
    id: 'attendance_check_ins_scanned_by_id_nullable',
    name: 'attendance_check_ins.scanned_by_id nullability (VARCHAR(191) NULL)',
    table: 'attendance_check_ins',
    column: 'scanned_by_id',
    checkNullable: true,
    sql: 'ALTER TABLE `attendance_check_ins` MODIFY COLUMN `scanned_by_id` VARCHAR(191) NULL',
  },
  {
    id: 'attendance_check_ins_scanner_source',
    name: 'attendance_check_ins.scanner_source column',
    table: 'attendance_check_ins',
    column: 'scanner_source',
    sql: "ALTER TABLE `attendance_check_ins` ADD COLUMN `scanner_source` VARCHAR(20) NOT NULL DEFAULT 'STAFF'",
  },
];

const ORPHAN_CLEANUP_STEPS = [
  {
    name: 'Orphaned wishes cleanup',
    table: 'wishes',
    countSql: 'SELECT COUNT(*) AS cnt FROM `wishes` WHERE `event_id` NOT IN (SELECT `id` FROM `events`)',
    sql: 'DELETE FROM `wishes` WHERE `event_id` NOT IN (SELECT `id` FROM `events`)',
  },
  {
    name: 'Orphaned offline_sync_ops cleanup',
    table: 'offline_sync_ops',
    countSql: 'SELECT COUNT(*) AS cnt FROM `offline_sync_ops` WHERE `event_id` NOT IN (SELECT `id` FROM `events`)',
    sql: 'DELETE FROM `offline_sync_ops` WHERE `event_id` NOT IN (SELECT `id` FROM `events`)',
  },
];

const CANONICAL_GUEST_CATEGORIES = [
  'REGULAR',
  'VIP',
  'VVIP',
  'FAMILY',
  'FAMILY_GROOM',
  'FAMILY_BRIDE',
  'FRIEND',
  'COLLEAGUE',
  'ON_THE_SPOT',
];

async function runSchemaReport({ prisma, logger = console }) {
  logger.log('====================================================');
  logger.log(' [Irvite] Schema & Data Integrity Report (READ-ONLY)');
  logger.log(' No database mutations are executed in report mode.');
  logger.log('====================================================');

  const queryCount = async (label, sql) => {
    const res = await prisma.$queryRawUnsafe(sql);
    const cnt = Array.isArray(res) && res[0] ? (res[0].cnt ?? res[0].count ?? 0) : 0;
    return Number(cnt);
  };

  const eventsMissingClientKey = await queryCount(
    'eventsMissingClientKey',
    "SELECT COUNT(*) AS cnt FROM `events` WHERE `content` IS NULL OR JSON_TYPE(`content`) != 'OBJECT' OR JSON_UNQUOTE(JSON_EXTRACT(`content`, '$.clientKey')) IS NULL OR TRIM(JSON_UNQUOTE(JSON_EXTRACT(`content`, '$.clientKey'))) = ''"
  );

  const enumListSql = CANONICAL_GUEST_CATEGORIES.map((c) => `'${c}'`).join(', ');
  const guestsInvalidCategory = await queryCount(
    'guestsInvalidCategory',
    `SELECT COUNT(*) AS cnt FROM \`guests\` WHERE \`category\` IS NULL OR BINARY \`category\` NOT IN (${enumListSql})`
  );

  const guestsOnTheSpotUnflaggedWalkIn = await queryCount(
    'guestsOnTheSpotUnflaggedWalkIn',
    "SELECT COUNT(*) AS cnt FROM `guests` g LEFT JOIN `invitations` i ON i.`guest_id` = g.`id` LEFT JOIN `attendances` a ON a.`invitation_id` = i.`id` WHERE UPPER(TRIM(g.`category`)) IN ('ON_THE_SPOT', 'ON THE SPOT') AND (g.`is_walk_in` = 0 OR g.`is_walk_in` IS NULL) AND (a.`id` IS NULL OR (SELECT COUNT(*) FROM `attendance_check_ins` aci WHERE aci.`attendance_id` = a.`id`) = 0)"
  );

  const ordersNullEventId = await queryCount(
    'ordersNullEventId',
    'SELECT COUNT(*) AS cnt FROM `orders` WHERE `event_id` IS NULL'
  );

  logger.log(`  1. events without content.clientKey                          : ${eventsMissingClientKey}`);
  logger.log(`  2. guests with category outside canonical enum               : ${guestsInvalidCategory}`);
  logger.log(`  3. guests ON_THE_SPOT without attendance_check_ins (!walk_in): ${guestsOnTheSpotUnflaggedWalkIn}`);
  logger.log(`  4. orders with event_id IS NULL                              : ${ordersNullEventId}`);
  logger.log('====================================================');

  return {
    mode: 'REPORT',
    eventsMissingClientKey,
    guestsInvalidCategory,
    guestsOnTheSpotUnflaggedWalkIn,
    ordersNullEventId,
  };
}

function isAlreadyAppliedError(err) {
  const msg = err && err.message ? err.message : String(err);
  return (
    msg.includes('Duplicate column') ||
    msg.includes('1060') ||
    msg.includes('already exists') ||
    msg.includes('1050') ||
    msg.includes('Duplicate key name') ||
    msg.includes('1061')
  );
}

function parseMysqlEnumValues(columnType) {
  if (!columnType || typeof columnType !== 'string') return [];
  const trimmed = columnType.trim();
  if (!/^enum\s*\(/i.test(trimmed)) return [];
  const values = [];
  const regex = /'((?:[^'\\]|\\.|'')*)'/g;
  let match;
  while ((match = regex.exec(trimmed)) !== null) {
    values.push(match[1].replace(/''/g, "'"));
  }
  return values;
}

function buildModifyEnumSql(step, columnMeta) {
  if (!columnMeta || !Array.isArray(step.baseEnumValues)) {
    return step.sql;
  }
  const existingValues = parseMysqlEnumValues(columnMeta.columnType);
  const mergedValues = [];
  for (const val of [...existingValues, ...step.baseEnumValues]) {
    if (val && !mergedValues.includes(val)) {
      mergedValues.push(val);
    }
  }
  const enumSql = mergedValues
    .map((v) => `'${String(v).replace(/'/g, "''")}'`)
    .join(', ');
  const isNullable =
    typeof columnMeta.isNullable === 'boolean'
      ? columnMeta.isNullable
      : Boolean(step.defaultNullable);
  const nullClause = isNullable ? 'NULL' : 'NOT NULL';

  let defaultClause = '';
  const rawDefault = columnMeta.columnDefault;
  if (
    rawDefault !== undefined &&
    rawDefault !== null &&
    String(rawDefault).toUpperCase() !== 'NULL'
  ) {
    const cleanDefault = String(rawDefault).replace(/^'|'$/g, '').replace(/'/g, "''");
    if (mergedValues.includes(cleanDefault)) {
      defaultClause = ` DEFAULT '${cleanDefault}'`;
    }
  }

  return `ALTER TABLE \`${step.table}\` MODIFY COLUMN \`${step.column}\` ENUM(${enumSql}) ${nullClause}${defaultClause}`;
}

async function inspectSchemaState(prisma, logger = console) {
  const existingTables = new Set();
  const existingColumns = new Set();
  const columnNullability = new Map();
  const columnMetadata = new Map();

  try {
    const tableRows = await prisma.$queryRawUnsafe(
      'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
    );
    if (Array.isArray(tableRows)) {
      for (const r of tableRows) {
        const t = r.TABLE_NAME || r.table_name;
        if (t) existingTables.add(String(t).toLowerCase());
      }
    }

    const columnRows = await prisma.$queryRawUnsafe(
      'SELECT TABLE_NAME, COLUMN_NAME, IS_NULLABLE, COLUMN_TYPE, COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()'
    );
    if (Array.isArray(columnRows)) {
      for (const r of columnRows) {
        const t = r.TABLE_NAME || r.table_name;
        const c = r.COLUMN_NAME || r.column_name;
        const isNull = (r.IS_NULLABLE || r.is_nullable) === 'YES';
        const colType = r.COLUMN_TYPE ?? r.column_type ?? null;
        const colDefault =
          r.COLUMN_DEFAULT !== undefined ? r.COLUMN_DEFAULT : r.column_default;
        if (t && c) {
          const key = `${String(t).toLowerCase()}.${String(c).toLowerCase()}`;
          existingColumns.add(key);
          columnNullability.set(key, isNull);
          columnMetadata.set(key, {
            isNullable: isNull,
            columnType: colType !== null ? String(colType) : null,
            columnDefault: colDefault !== undefined ? colDefault : null,
          });
        }
      }
    }
  } catch (err) {
    if (logger && typeof logger.warn === 'function') {
      logger.warn(`  [WARN] Unable to inspect information_schema (${err && err.message ? err.message : String(err)}). Dry-run may display existing elements as WOULD APPLY.`);
    }
  }

  return { existingTables, existingColumns, columnNullability, columnMetadata };
}

async function syncOrdersForeignKey({ prisma, apply, logger = console }) {
  let existingFk = null;
  try {
    const fks = await prisma.$queryRawUnsafe(
      "SELECT CONSTRAINT_NAME, DELETE_RULE, UPDATE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND CONSTRAINT_NAME = 'orders_event_id_fkey'"
    );
    if (Array.isArray(fks) && fks.length > 0) {
      existingFk = fks[0];
    }
  } catch {
    // If information_schema cannot be queried
  }

  const deleteRule = existingFk ? (existingFk.DELETE_RULE || existingFk.delete_rule) : null;
  const updateRule = existingFk ? (existingFk.UPDATE_RULE || existingFk.update_rule || 'CASCADE') : 'CASCADE';

  if (existingFk && deleteRule === 'SET NULL') {
    logger.log('  [ALREADY EXIST] FK orders.event_id -> events.id ON DELETE SET NULL');
    return { status: 'SKIPPED', message: 'FK already ON DELETE SET NULL' };
  }

  // Before dropping or modifying FK, check for orphaned orders (event_id not in events)
  let orphanOrders = [];
  let orphanOrdersCount = 0;
  try {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT `id`, `reference_code`, `event_id` FROM `orders` WHERE `event_id` IS NOT NULL AND `event_id` NOT IN (SELECT `id` FROM `events`)'
    );
    if (Array.isArray(rows)) {
      if (
        rows.length === 1 &&
        (rows[0].cnt !== undefined || rows[0].count !== undefined) &&
        rows[0].id === undefined
      ) {
        orphanOrdersCount = Number(rows[0].cnt ?? rows[0].count ?? 0);
      } else {
        orphanOrders = rows;
        orphanOrdersCount = rows.length;
      }
    }
  } catch (err) {
    logger.warn(`  [FK CHECK WARN] Could not query orphaned orders before FK sync: ${err.message}`);
  }

  if (orphanOrdersCount > 0) {
    const guidance = apply
      ? 'Please re-run schema-sync with --clean-orphans --apply first to set orphaned orders event_id = NULL.'
      : 'Re-run with --clean-orphans first before applying FK.';
    logger.warn(
      `  [BLOCKED] Found ${orphanOrdersCount} orphaned order(s) (event_id not in events). Will NOT drop existing FK. ${guidance}`
    );
    for (const o of orphanOrders.slice(0, 10)) {
      if (o && o.id) {
        const ref = o.reference_code || o.referenceCode || '-';
        const evId = o.event_id || o.eventId;
        logger.warn(`    - Order ID: ${o.id} (ref: ${ref}, invalid event_id: ${evId})`);
      }
    }
    if (orphanOrders.length > 10) {
      logger.warn(`    ... and ${orphanOrders.length - 10} more orphaned order(s)`);
    }
    return {
      status: 'BLOCKED',
      orphanOrdersCount,
      orphanOrderIds: orphanOrders.map((o) => o.id).filter(Boolean),
      message: `Blocked by ${orphanOrdersCount} orphaned order(s). ${guidance}`,
    };
  }

  if (!apply) {
    logger.log('  [DRY-RUN: WOULD APPLY] FK orders.event_id -> events.id ON DELETE SET NULL');
    return { status: 'WOULD_APPLY' };
  }

  let droppedOldFk = false;
  const previousDeleteRule = deleteRule || 'RESTRICT';
  const previousUpdateRule = updateRule || 'CASCADE';

  if (existingFk && deleteRule !== 'SET NULL') {
    try {
      await prisma.$executeRawUnsafe('ALTER TABLE `orders` DROP FOREIGN KEY `orders_event_id_fkey`');
      droppedOldFk = true;
      logger.log(`  [DROPPED] Existing FK orders_event_id_fkey (previous DELETE_RULE: ${previousDeleteRule})`);
    } catch (err) {
      logger.error(`  [FAILED] Failed to drop existing FK orders_event_id_fkey: ${err.message}`);
      return {
        status: 'FAILED',
        restored: false,
        previousDeleteRule,
        message: `Failed to drop existing FK: ${err.message}`,
      };
    }
  }

  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE `orders` ADD CONSTRAINT `orders_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE SET NULL ON UPDATE CASCADE'
    );
    logger.log('  [APPLIED] FK orders.event_id -> events.id ON DELETE SET NULL added');
    return { status: 'APPLIED' };
  } catch (err) {
    if (isAlreadyAppliedError(err)) {
      logger.log('  [ALREADY EXIST] FK orders.event_id -> events.id already present');
      return { status: 'SKIPPED' };
    }
    logger.error(`  [FAILED] FK orders_event_id_fkey ADD CONSTRAINT failed: ${err.message}`);

    let restored = false;
    if (droppedOldFk) {
      const validRules = ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'];
      const safeDeleteRule = validRules.includes(String(previousDeleteRule).toUpperCase())
        ? String(previousDeleteRule).toUpperCase()
        : 'RESTRICT';
      const safeUpdateRule = validRules.includes(String(previousUpdateRule).toUpperCase())
        ? String(previousUpdateRule).toUpperCase()
        : 'CASCADE';
      try {
        await prisma.$executeRawUnsafe(
          `ALTER TABLE \`orders\` ADD CONSTRAINT \`orders_event_id_fkey\` FOREIGN KEY (\`event_id\`) REFERENCES \`events\`(\`id\`) ON DELETE ${safeDeleteRule} ON UPDATE ${safeUpdateRule}`
        );
        restored = true;
        logger.warn(
          `  [RESTORED] Restored previous FK orders_event_id_fkey with ON DELETE ${safeDeleteRule} ON UPDATE ${safeUpdateRule}`
        );
      } catch (restoreErr) {
        logger.error(
          `  [RESTORE FAILED] Could not restore previous FK orders_event_id_fkey: ${restoreErr.message}`
        );
      }
    }

    return {
      status: 'FAILED',
      restored,
      previousDeleteRule: droppedOldFk ? previousDeleteRule : null,
      message: err.message,
    };
  }
}

function normalizePhoneForComparison(raw) {
  if (raw === null || raw === undefined) return '';
  let cleaned = String(raw).trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+62')) {
    cleaned = '62' + cleaned.slice(3);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  }
  return cleaned;
}

async function syncGuestUniqueIndex({ prisma, apply, logger = console }) {
  let guestRows = [];
  try {
    guestRows = await prisma.$queryRawUnsafe(
      "SELECT `id`, `event_id`, `phone_number` FROM `guests` WHERE `phone_number` IS NOT NULL AND TRIM(`phone_number`) != ''"
    );
  } catch (err) {
    logger.warn(`  [GUEST UNIQUE] Duplicate check query failed: ${err.message}`);
  }

  const groups = new Map();
  if (Array.isArray(guestRows)) {
    for (const row of guestRows) {
      const eid = row.event_id || row.eventId;
      const rawPhone = row.phone_number ?? row.phoneNumber ?? '';
      const normalizedPhone = normalizePhoneForComparison(rawPhone);
      if (!eid || !normalizedPhone) continue;

      const rowWeight =
        row.cnt !== undefined || row.count !== undefined
          ? Number(row.cnt ?? row.count ?? 1)
          : 1;

      const key = `${eid}::${normalizedPhone}`;
      if (!groups.has(key)) {
        groups.set(key, {
          event_id: eid,
          phone_number: normalizedPhone,
          normalizedPhone,
          rawPhones: [],
          guestIds: [],
          cnt: 0,
        });
      }
      const entry = groups.get(key);
      entry.cnt += rowWeight;
      if (rawPhone && !entry.rawPhones.includes(String(rawPhone))) {
        entry.rawPhones.push(String(rawPhone));
      }
      if (row.id && !entry.guestIds.includes(String(row.id))) {
        entry.guestIds.push(String(row.id));
      }
    }
  }

  const duplicates = Array.from(groups.values()).filter((g) => g.cnt > 1);

  if (duplicates.length > 0) {
    logger.warn(`  [GUEST UNIQUE DUPLICATES] Found ${duplicates.length} duplicate (event_id, normalized phone_number) set(s):`);
    for (const d of duplicates.slice(0, 10)) {
      const rawInfo = d.rawPhones.length > 0 ? ` [raw: ${d.rawPhones.join(', ')}]` : '';
      logger.warn(`    - Event ${d.event_id}, Normalized Phone: ${d.normalizedPhone} (${d.cnt} duplicates)${rawInfo}`);
    }
    if (duplicates.length > 10) {
      logger.warn(`    ... and ${duplicates.length - 10} more duplicate sets`);
    }
    logger.warn('  [GUEST UNIQUE REJECTED] Cannot create UNIQUE index while duplicate phone numbers exist. NO DATA WAS MODIFIED OR DELETED. Operators must resolve duplicates manually.');
    return { status: 'REJECTED_DUPLICATES', duplicatesCount: duplicates.length, duplicates };
  }

  logger.log('  [GUEST UNIQUE] 0 duplicate phone numbers found across events (after read-side normalization).');

  let indexExists = false;
  try {
    const idx = await prisma.$queryRawUnsafe(
      "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'guests' AND INDEX_NAME = 'guests_event_id_phone_number_key'"
    );
    indexExists = Array.isArray(idx) && idx.length > 0;
  } catch {
    // fallback
  }

  if (indexExists) {
    logger.log('  [ALREADY EXIST] Unique index guests_event_id_phone_number_key');
    return { status: 'SKIPPED', message: 'Index already exists' };
  }

  if (!apply) {
    logger.log('  [DRY-RUN: WOULD APPLY] CREATE UNIQUE INDEX `guests_event_id_phone_number_key` ON `guests`(`event_id`, `phone_number`)');
    return { status: 'WOULD_APPLY' };
  }

  try {
    await prisma.$executeRawUnsafe(
      'CREATE UNIQUE INDEX `guests_event_id_phone_number_key` ON `guests`(`event_id`, `phone_number`)'
    );
    logger.log('  [APPLIED] CREATE UNIQUE INDEX `guests_event_id_phone_number_key` ON `guests`(`event_id`, `phone_number`)');
    return { status: 'APPLIED' };
  } catch (err) {
    if (isAlreadyAppliedError(err)) {
      logger.log('  [ALREADY EXIST] Unique index guests_event_id_phone_number_key already present');
      return { status: 'SKIPPED' };
    }
    logger.error(`  [FAILED] guests_event_id_phone_number_key: ${err.message}`);
    throw err;
  }
}

async function importLegacyMasterPricingConfig({ prisma, apply, logger = console }) {
  let tableExists = true;
  let countRows = 0;

  try {
    const res = await prisma.$queryRawUnsafe('SELECT COUNT(*) AS cnt FROM `master_pricing_configs`');
    const cnt = Array.isArray(res) && res[0] ? (res[0].cnt ?? res[0].count ?? 0) : 0;
    countRows = Number(cnt);
  } catch {
    tableExists = false;
  }

  if (tableExists && countRows > 0) {
    logger.log(`  [IMPORT SKIPPED] master_pricing_configs already contains ${countRows} record(s).`);
    return { status: 'SKIPPED', reason: 'ALREADY_POPULATED', count: countRows };
  }

  let legacyLog = null;
  try {
    const logs = await prisma.$queryRawUnsafe(
      "SELECT `id`, `actor_user_id`, `metadata`, `created_at` FROM `activity_logs` WHERE `action` = 'PRICING_MASTER_CONFIG' ORDER BY `created_at` DESC LIMIT 1"
    );
    if (Array.isArray(logs) && logs.length > 0) {
      legacyLog = logs[0];
    }
  } catch {
    // activity_logs table query failed or empty
  }

  if (!legacyLog || !legacyLog.metadata) {
    logger.log('  [IMPORT SKIPPED] No legacy ActivityLog record with action PRICING_MASTER_CONFIG found.');
    return { status: 'SKIPPED', reason: 'NO_LEGACY_LOG' };
  }

  let configObj = legacyLog.metadata;
  if (typeof configObj === 'string') {
    try {
      configObj = JSON.parse(configObj);
    } catch {
      // keep as string
    }
  }
  if (configObj && typeof configObj === 'object' && configObj.config && typeof configObj.config === 'object') {
    configObj = configObj.config;
  }

  const configJson = typeof configObj === 'string' ? configObj : JSON.stringify(configObj);
  const author = legacyLog.actor_user_id || legacyLog.actorUserId || null;
  const createdAt = legacyLog.created_at || legacyLog.createdAt || new Date();

  if (!apply) {
    logger.log(`  [DRY-RUN: WOULD IMPORT] Found latest PRICING_MASTER_CONFIG in activity_logs (log ID: ${legacyLog.id}). Would insert into master_pricing_configs (version: 1).`);
    return { status: 'WOULD_IMPORT', sourceLogId: legacyLog.id };
  }

  const newId = crypto.randomUUID ? crypto.randomUUID() : `cfg_${Date.now()}`;

  if (!prisma.masterPricingConfig || typeof prisma.masterPricingConfig.create !== 'function') {
    const err = new Error(
      'Gagal mengimpor konfigurasi harga: Model database MasterPricingConfig belum ter-generate di Prisma Client. Jalankan "npx prisma generate" sebelum sinkronisasi.',
    );
    logger.error(`  [IMPORT ERROR] ${err.message}`);
    throw err;
  }

  await prisma.masterPricingConfig.create({
    data: {
      id: newId,
      version: 1,
      config: typeof configObj === 'object' ? configObj : JSON.parse(configJson),
      createdBy: author,
      createdAt: createdAt instanceof Date ? createdAt : new Date(createdAt),
    },
  });

  logger.log(`  [IMPORTED] Imported latest PRICING_MASTER_CONFIG (${legacyLog.id}) into master_pricing_configs (id: ${newId}, version: 1).`);
  return { status: 'IMPORTED', id: newId, sourceLogId: legacyLog.id };
}

async function cleanOrphansWithSafety({ prisma, apply, force, logger = console }) {
  let eventCount = 0;
  try {
    const res = await prisma.$queryRawUnsafe('SELECT COUNT(*) AS cnt FROM `events`');
    const cnt = Array.isArray(res) && res[0] ? (res[0].cnt ?? res[0].count ?? 0) : 0;
    eventCount = Number(cnt);
  } catch (err) {
    logger.error(`  [CLEAN ERROR] Failed to query events count: ${err.message}`);
    throw err;
  }

  if (eventCount === 0) {
    const msg = 'REJECTED: Refusing to clean orphans because COUNT(events) is 0. Safety guard against empty/unpopulated events table.';
    logger.error(`  [SAFETY REJECT] ${msg}`);
    throw new Error(msg);
  }

  // 1. Orphaned orders: NEVER deleted. Only reported (count + IDs) and set event_id = NULL on apply.
  let orphanedOrders = [];
  try {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT `id`, `reference_code`, `event_id` FROM `orders` WHERE `event_id` IS NOT NULL AND `event_id` NOT IN (SELECT `id` FROM `events`)'
    );
    if (Array.isArray(rows)) {
      orphanedOrders = rows;
    }
  } catch (err) {
    logger.warn(`  [ORPHAN ORDERS WARN] Could not query orphaned orders: ${err.message}`);
  }

  const orphanedOrdersCount = orphanedOrders.length;
  const orphanedOrderIds = orphanedOrders.map((o) => o.id || o.ID);

  if (orphanedOrdersCount > 0) {
    logger.warn(`  [ORPHANED ORDERS PRESERVED] Found ${orphanedOrdersCount} order(s) pointing to non-existent events. ORDERS ARE NEVER DELETED.`);
    for (const o of orphanedOrders.slice(0, 10)) {
      const ref = o.reference_code || o.referenceCode || '-';
      const evId = o.event_id || o.eventId;
      logger.warn(`    - Order ID: ${o.id} (ref: ${ref}, invalid event_id: ${evId})`);
    }
    if (orphanedOrdersCount > 10) {
      logger.warn(`    ... and ${orphanedOrdersCount - 10} more orphaned order(s)`);
    }

    if (apply) {
      try {
        const updated = await prisma.$executeRawUnsafe(
          'UPDATE `orders` SET `event_id` = NULL WHERE `event_id` IS NOT NULL AND `event_id` NOT IN (SELECT `id` FROM `events`)'
        );
        logger.log(`  [PRESERVED] Set event_id = NULL for ${updated} orphaned order(s). No order data deleted.`);
      } catch (err) {
        logger.error(`  [PRESERVE ERROR] Failed to set event_id = NULL for orphaned orders: ${err.message}`);
        throw err;
      }
    } else {
      logger.log(`  [DRY-RUN] Would set event_id = NULL for ${orphanedOrdersCount} orphaned order(s) (NEVER deleted).`);
    }
  } else {
    logger.log('  [ORPHANED ORDERS] 0 orphaned orders found.');
  }

  // 2. Count candidates for wishes & offline_sync_ops
  const tableCounts = {};
  let totalCandidates = 0;

  for (const step of ORPHAN_CLEANUP_STEPS) {
    try {
      const res = await prisma.$queryRawUnsafe(step.countSql);
      const cnt = Array.isArray(res) && res[0] ? (res[0].cnt ?? res[0].count ?? 0) : 0;
      const count = Number(cnt);
      tableCounts[step.table] = count;
      totalCandidates += count;
    } catch (err) {
      tableCounts[step.table] = 0;
      logger.warn(`  [COUNT WARN] Could not count candidates for ${step.table}: ${err.message}`);
    }
  }

  logger.log('  [ORPHAN CANDIDATES COUNT (wishes, offline_sync_ops)]:\n' +
    Object.entries(tableCounts).map(([t, c]) => `    - ${t}: ${c} orphaned row(s)`).join('\n'));
  logger.log(`    Total deletion candidates: ${totalCandidates}`);

  if (totalCandidates === 0) {
    logger.log('  [CLEAN] No orphaned records found in wishes/offline_sync_ops. Nothing to delete.');
    return {
      status: 'CLEAN',
      totalCandidates: 0,
      tableCounts,
      orphanedOrdersCount,
      orphanedOrderIds,
    };
  }

  if (totalCandidates > 50 && !force) {
    const msg = `REJECTED: Orphan candidate count (${totalCandidates}) exceeds safety limit of 50. Pass --force to execute deletion.`;
    logger.error(`  [SAFETY REJECT] ${msg}`);
    throw new Error(msg);
  }

  if (!apply) {
    logger.log(`  [DRY-RUN] Safety checks passed. Would delete ${totalCandidates} orphaned record(s) across tables. Run with --apply to execute.`);
    return {
      status: 'WOULD_DELETE',
      totalCandidates,
      tableCounts,
      orphanedOrdersCount,
      orphanedOrderIds,
    };
  }

  const deletedPerTable = {};
  for (const step of ORPHAN_CLEANUP_STEPS) {
    try {
      const rows = await prisma.$executeRawUnsafe(step.sql);
      deletedPerTable[step.table] = Number(rows);
      logger.log(`  [CLEANED] ${step.name} (${step.table}: ${rows} rows deleted)`);
    } catch (err) {
      logger.error(`  [CLEAN ERROR] ${step.name}: ${err.message}`);
      throw err;
    }
  }

  return {
    status: 'DELETED',
    totalDeleted: totalCandidates,
    deletedPerTable,
    tableCounts,
    orphanedOrdersCount,
    orphanedOrderIds,
  };
}

async function backfillTemplateVersions({ prisma, apply, logger = console }) {
  let unversionedTemplates = [];
  let unmappedEventsCount = 0;

  try {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT t.`id`, t.`config`, t.`created_at`, t.`updated_at` FROM `templates` t LEFT JOIN `template_versions` tv ON tv.`template_id` = t.`id` AND tv.`version_no` = 1 WHERE tv.`id` IS NULL',
    );
    if (Array.isArray(rows)) {
      unversionedTemplates = rows.filter((r) => r && typeof r.id === 'string');
    }
  } catch {
    // Table may not exist yet in dry-run before DDL
  }

  try {
    const countRows = await prisma.$queryRawUnsafe(
      'SELECT COUNT(*) AS unmapped_events_cnt FROM `events` e WHERE e.`template_id` IS NOT NULL AND e.`template_version_id` IS NULL',
    );
    const rawCnt =
      Array.isArray(countRows) && countRows[0]
        ? countRows[0].unmapped_events_cnt
        : 0;
    unmappedEventsCount = Number(rawCnt || 0);
  } catch {
    // Column may not exist yet in dry-run before DDL
  }

  if (unversionedTemplates.length === 0 && unmappedEventsCount === 0) {
    logger.log('  [BACKFILL SKIPPED] All templates have version 1 and all events are mapped.');
    return { status: 'SKIPPED', templatesBackfilled: 0, eventsMapped: 0 };
  }

  if (!apply) {
    logger.log(
      `  [DRY-RUN: WOULD BACKFILL] Would create version 1 PUBLISHED for ${unversionedTemplates.length} template(s) and map ${unmappedEventsCount} event(s).`,
    );
    return {
      status: 'WOULD_BACKFILL',
      templatesBackfilled: unversionedTemplates.length,
      eventsMapped: unmappedEventsCount,
    };
  }

  let insertedCount = 0;
  for (const tpl of unversionedTemplates) {
    const versionId = crypto.randomUUID ? crypto.randomUUID() : `tv_${Date.now()}_${insertedCount}`;
    const configJson =
      tpl.config === null || tpl.config === undefined
        ? JSON.stringify({ version: 1 })
        : typeof tpl.config === 'string'
          ? tpl.config
          : JSON.stringify(tpl.config);
    const createdAt = tpl.created_at || new Date();
    const publishedAt = tpl.updated_at || createdAt;

    await prisma.$executeRawUnsafe(
      'INSERT IGNORE INTO `template_versions` (`id`, `template_id`, `version_no`, `status`, `config`, `created_by`, `created_at`, `updated_at`, `published_at`, `changelog`) VALUES (?, ?, 1, ?, ?, NULL, ?, CURRENT_TIMESTAMP(3), ?, ?)',
      versionId,
      tpl.id,
      'PUBLISHED',
      configJson,
      createdAt,
      publishedAt,
      'Initial backfill from templates.config',
    );
    insertedCount += 1;
  }

  let updatedEvents = 0;
  if (unmappedEventsCount > 0 || insertedCount > 0) {
    const affected = await prisma.$executeRawUnsafe(
      'UPDATE `events` e INNER JOIN `template_versions` tv ON tv.`template_id` = e.`template_id` AND tv.`version_no` = 1 SET e.`template_version_id` = tv.`id` WHERE e.`template_id` IS NOT NULL AND e.`template_version_id` IS NULL',
    );
    updatedEvents = Number(affected || 0);
  }

  logger.log(
    `  [BACKFILLED] Created ${insertedCount} PUBLISHED v1 template_versions and mapped ${updatedEvents} event(s).`,
  );
  return {
    status: 'APPLIED',
    templatesBackfilled: insertedCount,
    eventsMapped: updatedEvents,
  };
}

async function runSchemaSync({
  prisma,
  apply = false,
  cleanOrphans = false,
  force = false,
  withGuestUnique = false,
  logger = console,
}) {
  const mode = apply ? 'APPLY' : 'DRY-RUN';
  logger.log('====================================================');
  logger.log(` [Irvite] Schema Synchronization (${mode} MODE)`);
  if (!apply) {
    logger.log(' Default mode is DRY-RUN. No mutations will be executed.');
    logger.log(' To apply changes to the database, run with --apply');
  } else {
    logger.log(' Executing schema mutations (--apply specified).');
  }
  logger.log('====================================================\n');

  const results = [];
  const {
    existingTables,
    existingColumns,
    columnNullability,
    columnMetadata,
  } = await inspectSchemaState(prisma, logger);

  for (const step of SCHEMA_STATEMENTS) {
    let alreadyExists = false;
    let statementSql = step.sql;
    if (step.checkEnumValue && step.column && step.table) {
      const colKey = `${step.table.toLowerCase()}.${step.column.toLowerCase()}`;
      const meta = columnMetadata ? columnMetadata.get(colKey) : null;
      if (meta && meta.columnType) {
        const values = parseMysqlEnumValues(meta.columnType);
        if (values.includes(step.checkEnumValue)) {
          alreadyExists = true;
        } else {
          statementSql = buildModifyEnumSql(step, meta);
        }
      }
    } else if (step.checkNullable && step.column && step.table) {
      const isNull = columnNullability.get(`${step.table.toLowerCase()}.${step.column.toLowerCase()}`);
      if (isNull === true) {
        alreadyExists = true;
      }
    } else if (step.column && step.table) {
      alreadyExists = existingColumns.has(`${step.table.toLowerCase()}.${step.column.toLowerCase()}`);
    } else if (step.table && !step.column) {
      alreadyExists = existingTables.has(step.table.toLowerCase());
    }

    if (!apply) {
      if (alreadyExists) {
        results.push({ name: step.name, status: 'SKIPPED', message: 'Already present in database' });
        logger.log(`  [DRY-RUN: ALREADY EXIST] ${step.name}`);
      } else {
        results.push({ name: step.name, status: 'WOULD_APPLY', message: 'Would execute DDL' });
        logger.log(`  [DRY-RUN: WOULD APPLY]   ${step.name}`);
      }
    } else {
      if (alreadyExists) {
        results.push({ name: step.name, status: 'SKIPPED', message: 'Already present in database' });
        logger.log(`  [ALREADY EXIST] ${step.name}`);
      } else {
        try {
          await prisma.$executeRawUnsafe(statementSql);
          results.push({ name: step.name, status: 'APPLIED', message: 'Executed successfully' });
          logger.log(`  [APPLIED]       ${step.name}`);
        } catch (err) {
          if (isAlreadyAppliedError(err)) {
            results.push({ name: step.name, status: 'SKIPPED', message: 'Already present/created' });
            logger.log(`  [ALREADY EXIST] ${step.name}`);
          } else {
            results.push({ name: step.name, status: 'FAILED', message: err.message });
            logger.error(`  [FAILED]        ${step.name}: ${err.message}`);
          }
        }
      }
    }
  }

  let orphanResult = null;
  if (cleanOrphans) {
    logger.log('\n--- Orphaned Records Safety & Cleanup ---');
    try {
      orphanResult = await cleanOrphansWithSafety({ prisma, apply, force, logger });
    } catch (err) {
      results.push({ name: 'clean_orphans', status: 'FAILED', message: err.message });
    }
  }

  logger.log('\n--- Syncing orders foreign key (ON DELETE SET NULL) ---');
  let fkResult = null;
  try {
    fkResult = await syncOrdersForeignKey({ prisma, apply, logger });
    if (fkResult && fkResult.status === 'FAILED') {
      results.push({ name: 'orders_event_id_fkey', status: 'FAILED', message: fkResult.message });
    } else if (fkResult && fkResult.status === 'BLOCKED') {
      results.push({ name: 'orders_event_id_fkey', status: 'BLOCKED', message: fkResult.message });
    }
  } catch (err) {
    fkResult = { status: 'FAILED', message: err.message };
    results.push({ name: 'orders_event_id_fkey', status: 'FAILED', message: err.message });
  }

  if (withGuestUnique) {
    logger.log('\n--- Syncing guests(event_id, phone_number) unique index (--with-guest-unique) ---');
    try {
      await syncGuestUniqueIndex({ prisma, apply, logger });
    } catch (err) {
      results.push({ name: 'guests_event_id_phone_number_key', status: 'FAILED', message: err.message });
    }
  }

  logger.log('\n--- Checking Master Pricing Config Migration ---');
  let pricingImportResult = null;
  try {
    pricingImportResult = await importLegacyMasterPricingConfig({ prisma, apply, logger });
    if (pricingImportResult && pricingImportResult.status === 'FAILED') {
      results.push({
        name: 'import_legacy_master_pricing_config',
        status: 'FAILED',
        message: pricingImportResult.message || 'Legacy master pricing import failed',
      });
    }
  } catch (err) {
    const errMsg = err && err.message ? err.message : String(err);
    pricingImportResult = { status: 'FAILED', message: errMsg };
    if (apply) {
      logger.error(`  [FAILED] import_legacy_master_pricing_config: ${errMsg}`);
      results.push({
        name: 'import_legacy_master_pricing_config',
        status: 'FAILED',
        message: errMsg,
      });
    } else {
      logger.warn(`  [IMPORT ERROR] ${errMsg}`);
    }
  }

  logger.log('\n--- Checking Template Versions Backfill ---');
  let templateVersionsBackfillResult = null;
  try {
    templateVersionsBackfillResult = await backfillTemplateVersions({ prisma, apply, logger });
  } catch (err) {
    const errMsg = err && err.message ? err.message : String(err);
    templateVersionsBackfillResult = { status: 'FAILED', message: errMsg };
    if (apply) {
      logger.error(`  [FAILED] backfill_template_versions: ${errMsg}`);
      results.push({
        name: 'backfill_template_versions',
        status: 'FAILED',
        message: errMsg,
      });
    } else {
      logger.warn(`  [BACKFILL WARN] ${errMsg}`);
    }
  }

  logger.log('\n====================================================');
  logger.log(` Synchronization Summary (${mode}):`);
  const appliedCount = results.filter((r) => r.status === 'APPLIED').length;
  const wouldApplyCount = results.filter((r) => r.status === 'WOULD_APPLY').length;
  const skippedCount = results.filter((r) => r.status === 'SKIPPED').length;
  const blockedCount = results.filter((r) => r.status === 'BLOCKED').length;
  const failedCount = results.filter((r) => r.status === 'FAILED').length;

  logger.log(`  Total Statements : ${SCHEMA_STATEMENTS.length}`);
  if (!apply) {
    logger.log(`  Would Apply      : ${wouldApplyCount}`);
    logger.log(`  Already Existing : ${skippedCount}`);
    if (blockedCount > 0) {
      logger.log(`  Blocked          : ${blockedCount}`);
    }
    logger.log('  * No mutations were written to database (DRY-RUN).');
  } else {
    logger.log(`  Applied          : ${appliedCount}`);
    logger.log(`  Already Existing : ${skippedCount}`);
    if (blockedCount > 0) {
      logger.log(`  Blocked          : ${blockedCount}`);
    }
    logger.log(`  Failed           : ${failedCount}`);
  }
  logger.log('====================================================');

  return {
    mode,
    results,
    fkResult,
    pricingImportResult,
    templateVersionsBackfillResult,
    orphanResult,
    success: failedCount === 0 && (apply ? blockedCount === 0 : true),
  };
}

async function main(argv = process.argv.slice(2)) {
  loadEnvironment();

  if (process.env.DATABASE_URL) {
    let cleanUrl = process.env.DATABASE_URL.trim();
    if (
      (cleanUrl.startsWith('"') && cleanUrl.endsWith('"')) ||
      (cleanUrl.startsWith("'") && cleanUrl.endsWith("'"))
    ) {
      cleanUrl = cleanUrl.slice(1, -1).trim();
    }
    process.env.DATABASE_URL = cleanUrl;
  }

  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL is not set. Please provide it in .env or environment variables.');
    process.exit(1);
  }

  const reportOnly = argv.includes('--report');
  const apply = !reportOnly && argv.includes('--apply');
  const cleanOrphans = argv.includes('--clean-orphans');
  const force = argv.includes('--force');
  const withGuestUnique = argv.includes('--with-guest-unique');

  const url = process.env.DATABASE_URL;
  const allowProdSync = (process.env.ALLOW_PROD_SCHEMA_SYNC || '').trim() === 'true';
  const isLocalOrDirect =
    url.includes('localhost') ||
    url.includes('127.0.0.1') ||
    allowProdSync;

  if (!isLocalOrDirect && apply) {
    console.warn('⚠ Note: Non-localhost database detected. Operator confirmation required via ALLOW_PROD_SCHEMA_SYNC=true.');
    if (!allowProdSync) {
      console.error('❌ Refusing to run --apply on non-localhost database without ALLOW_PROD_SCHEMA_SYNC=true.');
      process.exit(1);
    }
  }

  const prisma = new PrismaClient();

  try {
    await prisma.$connect();
    console.log(' Connected to database successfully.\n');

    if (reportOnly) {
      await runSchemaReport({ prisma, logger: console });
      return;
    }

    const outcome = await runSchemaSync({
      prisma,
      apply,
      cleanOrphans,
      force,
      withGuestUnique,
      logger: console,
    });

    if (!outcome.success) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('❌ Unexpected database error during schema sync:', err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  SCHEMA_STATEMENTS,
  ORPHAN_CLEANUP_STEPS,
  CANONICAL_GUEST_CATEGORIES,
  inspectSchemaState,
  syncOrdersForeignKey,
  syncGuestUniqueIndex,
  normalizePhoneForComparison,
  importLegacyMasterPricingConfig,
  backfillTemplateVersions,
  cleanOrphansWithSafety,
  runSchemaReport,
  runSchemaSync,
  isAlreadyAppliedError,
  main,
};
