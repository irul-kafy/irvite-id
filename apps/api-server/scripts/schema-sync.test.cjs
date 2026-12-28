const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  SCHEMA_STATEMENTS,
  ORPHAN_CLEANUP_STEPS,
  CANONICAL_GUEST_CATEGORIES,
  inspectSchemaState,
  syncOrdersForeignKey,
  syncGuestUniqueIndex,
  importLegacyMasterPricingConfig,
  backfillTemplateVersions,
  cleanOrphansWithSafety,
  runSchemaReport,
  runSchemaSync,
} = require(path.resolve(__dirname, '../../../scripts/schema-sync.cjs'));

const silentLogger = {
  log: () => {},
  warn: () => {},
  error: () => {},
};

test('schema-sync exports required idempotent DDL statements including master_pricing_configs', () => {
  assert.ok(Array.isArray(SCHEMA_STATEMENTS));
  assert.ok(SCHEMA_STATEMENTS.length >= 13);

  const statementNames = SCHEMA_STATEMENTS.map((s) => s.name);
  assert.ok(statementNames.some((n) => n.includes('guests.table_number')));
  assert.ok(statementNames.some((n) => n.includes('wishes table')));
  assert.ok(statementNames.some((n) => n.includes('offline_sync_ops table')));
  assert.ok(statementNames.some((n) => n.includes('events.active_until')));
  assert.ok(statementNames.some((n) => n.includes('orders table')));
  assert.ok(statementNames.some((n) => n.includes('activity_logs table')));
  assert.ok(statementNames.some((n) => n.includes('invitations.first_opened_at')));
  assert.ok(statementNames.some((n) => n.includes('guests.is_walk_in')));
  assert.ok(statementNames.some((n) => n.includes('orders.options')));
  assert.ok(statementNames.some((n) => n.includes('orders.pricing_version')));
  assert.ok(statementNames.some((n) => n.includes('orders.event_id nullability')));
  assert.ok(statementNames.some((n) => n.includes('master_pricing_configs table')));
  assert.ok(statementNames.some((n) => n.includes('hero_showcase_configs table')));
  assert.ok(statementNames.some((n) => n.includes('hero_showcase_assets table')));

  const masterConfigStep = SCHEMA_STATEMENTS.find((s) => s.id === 'master_pricing_configs_table');
  assert.ok(masterConfigStep);
  assert.ok(masterConfigStep.sql.includes('CREATE TABLE IF NOT EXISTS `master_pricing_configs`'));
  assert.ok(masterConfigStep.sql.includes('`version` INT NOT NULL DEFAULT 1'));
  assert.ok(masterConfigStep.sql.includes('`config` JSON NOT NULL'));

  const heroConfigStep = SCHEMA_STATEMENTS.find((s) => s.id === 'hero_showcase_configs_table');
  assert.ok(heroConfigStep);
  assert.ok(heroConfigStep.sql.includes('CREATE TABLE IF NOT EXISTS `hero_showcase_configs`'));
  assert.ok(heroConfigStep.sql.includes('`version` INT NOT NULL DEFAULT 1'));
  assert.ok(heroConfigStep.sql.includes('`config` JSON NOT NULL'));

  const heroAssetsStep = SCHEMA_STATEMENTS.find((s) => s.id === 'hero_showcase_assets_table');
  assert.ok(heroAssetsStep);
  assert.ok(heroAssetsStep.sql.includes('CREATE TABLE IF NOT EXISTS `hero_showcase_assets`'));
  assert.ok(heroAssetsStep.sql.includes('`storage_key` VARCHAR(191) NOT NULL'));

  for (const step of SCHEMA_STATEMENTS) {
    assert.ok(typeof step.name === 'string');
    assert.ok(typeof step.sql === 'string');
    assert.ok(
      step.sql.startsWith('ALTER TABLE') || step.sql.startsWith('CREATE TABLE IF NOT EXISTS'),
      `Statement ${step.name} should be additive`,
    );
  }
});

test('schema-sync exports orphan cleanup steps with count queries', () => {
  assert.ok(Array.isArray(ORPHAN_CLEANUP_STEPS));
  assert.equal(ORPHAN_CLEANUP_STEPS.length, 2);
  for (const step of ORPHAN_CLEANUP_STEPS) {
    assert.ok(step.sql.startsWith('DELETE FROM'));
    assert.ok(step.countSql.startsWith('SELECT COUNT(*)'));
    assert.ok(typeof step.table === 'string');
  }
});

test('runSchemaSync defaults to dry-run mode and executes no DDL statements', async () => {
  let executedSql = [];
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('TABLES')) return [{ TABLE_NAME: 'events' }];
      if (sql.includes('COLUMNS')) return [];
      if (sql.includes('master_pricing_configs')) return [{ cnt: 1 }];
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };

  const outcome = await runSchemaSync({
    prisma: mockPrisma,
    apply: false,
    cleanOrphans: false,
    logger: silentLogger,
  });

  assert.equal(outcome.mode, 'DRY-RUN');
  assert.equal(executedSql.length, 0, 'Dry-run must not execute DDL mutations');
  assert.ok(outcome.results.some((r) => r.status === 'WOULD_APPLY'));
});

test('runSchemaSync with apply=true executes statements', async () => {
  let executedSql = [];
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'SET NULL' }];
      }
      if (sql.includes('FROM `orders` WHERE `event_id` IS NOT NULL')) {
        return [];
      }
      return [{ cnt: 1 }];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };

  const outcome = await runSchemaSync({
    prisma: mockPrisma,
    apply: true,
    cleanOrphans: false,
    logger: silentLogger,
  });

  assert.equal(outcome.mode, 'APPLY');
  assert.ok(executedSql.length >= SCHEMA_STATEMENTS.length);
  assert.ok(outcome.success);
});

test('runSchemaSync with apply=true skips statements that already exist in database', async () => {
  let executedSql = [];
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('TABLES')) {
        return [{ TABLE_NAME: 'events' }, { TABLE_NAME: 'wishes' }, { TABLE_NAME: 'orders' }];
      }
      if (sql.includes('COLUMNS')) {
        return [
          { TABLE_NAME: 'guests', COLUMN_NAME: 'table_number', IS_NULLABLE: 'YES' },
          { TABLE_NAME: 'orders', COLUMN_NAME: 'event_id', IS_NULLABLE: 'YES' },
        ];
      }
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'SET NULL' }];
      }
      if (sql.includes('FROM `orders` WHERE `event_id` IS NOT NULL')) {
        return [];
      }
      if (sql.includes('master_pricing_configs')) return [{ cnt: 1 }];
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };

  const outcome = await runSchemaSync({
    prisma: mockPrisma,
    apply: true,
    cleanOrphans: false,
    logger: silentLogger,
  });

  assert.equal(outcome.mode, 'APPLY');
  const wishesStep = outcome.results.find((r) => r.name === 'wishes table');
  assert.ok(wishesStep);
  assert.equal(wishesStep.status, 'SKIPPED');
  const guestColStep = outcome.results.find((r) => r.name.includes('guests.table_number'));
  assert.ok(guestColStep);
  assert.equal(guestColStep.status, 'SKIPPED');
  assert.ok(!executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS `wishes`')));
  assert.ok(outcome.success);
});

test('ORPHAN_CLEANUP_STEPS excludes orders (orders are never deleted)', () => {
  assert.equal(ORPHAN_CLEANUP_STEPS.length, 2);
  const tables = ORPHAN_CLEANUP_STEPS.map((s) => s.table);
  assert.ok(!tables.includes('orders'), 'orders must not be in ORPHAN_CLEANUP_STEPS');
  assert.deepEqual(tables.sort(), ['offline_sync_ops', 'wishes'].sort());
});

test('cleanOrphansWithSafety rejects when COUNT(events) is 0', async () => {
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('COUNT(*) AS cnt FROM `events`')) {
        return [{ cnt: 0 }];
      }
      return [{ cnt: 10 }];
    },
    $executeRawUnsafe: async () => {
      assert.fail('Should not execute delete when events is 0');
    },
  };

  await assert.rejects(
    async () => {
      await cleanOrphansWithSafety({ prisma: mockPrisma, apply: true, force: false, logger: silentLogger });
    },
    /COUNT\(events\) is 0/,
  );
});

test('cleanOrphansWithSafety preserves orphaned orders by setting event_id NULL instead of deleting', async () => {
  let executedQueries = [];
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('COUNT(*) AS cnt FROM `events`')) return [{ cnt: 10 }];
      if (sql.includes('FROM `orders` WHERE `event_id` IS NOT NULL')) {
        return [
          { id: 'order-orphan-1', reference_code: 'REF001', event_id: 'missing-event-1' },
          { id: 'order-orphan-2', reference_code: 'REF002', event_id: 'missing-event-2' },
        ];
      }
      return [{ cnt: 0 }];
    },
    $executeRawUnsafe: async (sql) => {
      executedQueries.push(sql);
      return 2;
    },
  };

  // Case 1: dry run does not execute UPDATE or DELETE
  const dryRes = await cleanOrphansWithSafety({
    prisma: mockPrisma,
    apply: false,
    force: false,
    logger: silentLogger,
  });
  assert.equal(dryRes.orphanedOrdersCount, 2);
  assert.deepEqual(dryRes.orphanedOrderIds, ['order-orphan-1', 'order-orphan-2']);
  assert.equal(executedQueries.length, 0);

  // Case 2: apply=true executes UPDATE orders SET event_id = NULL, never DELETE FROM orders
  const applyRes = await cleanOrphansWithSafety({
    prisma: mockPrisma,
    apply: true,
    force: false,
    logger: silentLogger,
  });
  assert.equal(applyRes.orphanedOrdersCount, 2);
  assert.equal(executedQueries.length, 1);
  assert.ok(executedQueries[0].includes('UPDATE `orders` SET `event_id` = NULL'));
  assert.ok(!executedQueries.some((q) => q.includes('DELETE FROM `orders`')));
});

test('cleanOrphansWithSafety rejects when candidates > 50 without --force and allows with --force', async () => {
  let deletedCount = 0;
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('COUNT(*) AS cnt FROM `events`')) return [{ cnt: 15 }];
      if (sql.includes('FROM `orders`')) return [];
      if (sql.includes('wishes')) return [{ cnt: 35 }];
      if (sql.includes('offline_sync_ops')) return [{ cnt: 20 }];
      return [{ cnt: 0 }];
    },
    $executeRawUnsafe: async () => {
      deletedCount++;
      return 10;
    },
  };

  // 1. Without force (total: 35+20 = 55 > 50) -> must reject
  await assert.rejects(
    async () => {
      await cleanOrphansWithSafety({ prisma: mockPrisma, apply: true, force: false, logger: silentLogger });
    },
    /exceeds safety limit of 50/,
  );
  assert.equal(deletedCount, 0);

  // 2. With force=true -> must proceed and delete wishes + offline_sync_ops
  const res = await cleanOrphansWithSafety({
    prisma: mockPrisma,
    apply: true,
    force: true,
    logger: silentLogger,
  });
  assert.equal(res.status, 'DELETED');
  assert.equal(res.totalDeleted, 55);
  assert.equal(deletedCount, 2);
});

test('importLegacyMasterPricingConfig: Case A: imports once when table is empty and ActivityLog has config', async () => {
  let createdRecords = [];
  const mockConfig = { rates: { petugasUnit: 85000 } };
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('COUNT(*) AS cnt FROM `master_pricing_configs`')) {
        return [{ cnt: 0 }];
      }
      if (sql.includes('PRICING_MASTER_CONFIG')) {
        return [
          {
            id: 'log-123',
            actor_user_id: 'user-admin',
            metadata: JSON.stringify(mockConfig),
            created_at: new Date('2026-11-20T10:00:00Z'),
          },
        ];
      }
      return [];
    },
    masterPricingConfig: {
      create: async ({ data }) => {
        createdRecords.push(data);
        return data;
      },
    },
  };

  // In dry-run
  const dryResult = await importLegacyMasterPricingConfig({
    prisma: mockPrisma,
    apply: false,
    logger: silentLogger,
  });
  assert.equal(dryResult.status, 'WOULD_IMPORT');
  assert.equal(createdRecords.length, 0);

  // In apply
  const applyResult = await importLegacyMasterPricingConfig({
    prisma: mockPrisma,
    apply: true,
    logger: silentLogger,
  });
  assert.equal(applyResult.status, 'IMPORTED');
  assert.equal(createdRecords.length, 1);
  assert.equal(createdRecords[0].version, 1);
  assert.deepEqual(createdRecords[0].config, mockConfig);
  assert.equal(createdRecords[0].createdBy, 'user-admin');
});

test('importLegacyMasterPricingConfig: Case B: skips import when table already contains records', async () => {
  let createdCount = 0;
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('COUNT(*) AS cnt FROM `master_pricing_configs`')) {
        return [{ cnt: 3 }];
      }
      return [];
    },
    masterPricingConfig: {
      create: async () => {
        createdCount++;
      },
    },
  };

  const res = await importLegacyMasterPricingConfig({
    prisma: mockPrisma,
    apply: true,
    logger: silentLogger,
  });

  assert.equal(res.status, 'SKIPPED');
  assert.equal(res.reason, 'ALREADY_POPULATED');
  assert.equal(createdCount, 0);
});

test('importLegacyMasterPricingConfig: Case C: throws clear error if Prisma Client model is missing', async () => {
  const mockConfig = { rates: { petugasUnit: 85000 } };
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('COUNT(*) AS cnt FROM `master_pricing_configs`')) {
        return [{ cnt: 0 }];
      }
      if (sql.includes('PRICING_MASTER_CONFIG')) {
        return [
          {
            id: 'log-123',
            actor_user_id: 'user-admin',
            metadata: JSON.stringify(mockConfig),
            created_at: new Date('2026-11-20T10:00:00Z'),
          },
        ];
      }
      return [];
    },
    // No masterPricingConfig model on prisma
  };

  await assert.rejects(
    async () => {
      await importLegacyMasterPricingConfig({
        prisma: mockPrisma,
        apply: true,
        logger: silentLogger,
      });
    },
    /Model database MasterPricingConfig belum ter-generate di Prisma Client/,
  );
});

test('runSchemaSync records FAILED (success=false, exit code 1) when importLegacyMasterPricingConfig fails on --apply', async () => {
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('information_schema.TABLES')) return [];
      if (sql.includes('information_schema.COLUMNS')) return [];
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'SET NULL' }];
      }
      if (sql.includes('COUNT(*) AS cnt FROM `master_pricing_configs`')) {
        return [{ cnt: 0 }];
      }
      if (sql.includes('PRICING_MASTER_CONFIG')) {
        return [
          {
            id: 'log-err-1',
            actor_user_id: 'admin-1',
            metadata: JSON.stringify({ serviceRates: { petugasUnit: 85000 } }),
            created_at: new Date('2026-11-20T10:00:00Z'),
          },
        ];
      }
      return [];
    },
    $executeRawUnsafe: async () => 1,
    // Missing masterPricingConfig.create causes importLegacyMasterPricingConfig to fail on apply=true
  };

  const outcome = await runSchemaSync({
    prisma: mockPrisma,
    apply: true,
    cleanOrphans: false,
    logger: silentLogger,
  });

  assert.equal(outcome.success, false, 'runSchemaSync must report success=false when legacy pricing import fails');
  assert.equal(outcome.pricingImportResult.status, 'FAILED');
  const failedStep = outcome.results.find((r) => r.name === 'import_legacy_master_pricing_config');
  assert.ok(failedStep, 'results must include import_legacy_master_pricing_config entry');
  assert.equal(failedStep.status, 'FAILED');
});

test('syncOrdersForeignKey: skips when already SET NULL, applies drop & add when different', async () => {
  // Case A: already SET NULL
  const mockPrismaSetNull = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'SET NULL' }];
      }
      return [];
    },
  };
  const resAlready = await syncOrdersForeignKey({ prisma: mockPrismaSetNull, apply: true, logger: silentLogger });
  assert.equal(resAlready.status, 'SKIPPED');

  // Case B: dry-run when not SET NULL
  const mockPrismaDiff = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'RESTRICT' }];
      }
      return [];
    },
  };
  const resDry = await syncOrdersForeignKey({ prisma: mockPrismaDiff, apply: false, logger: silentLogger });
  assert.equal(resDry.status, 'WOULD_APPLY');

  // Case C: apply when RESTRICT and 0 orphan orders
  let executedSql = [];
  const mockPrismaApply = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'RESTRICT' }];
      }
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };
  const resApply = await syncOrdersForeignKey({ prisma: mockPrismaApply, apply: true, logger: silentLogger });
  assert.equal(resApply.status, 'APPLIED');
  assert.ok(executedSql.some((s) => s.includes('DROP FOREIGN KEY `orders_event_id_fkey`')));
  assert.ok(executedSql.some((s) => s.includes('ON DELETE SET NULL')));
});

test('syncOrdersForeignKey: blocks without dropping FK when orphaned orders exist', async () => {
  let executedSql = [];
  const mockPrismaOrphan = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'RESTRICT' }];
      }
      if (sql.includes('FROM `orders` WHERE `event_id` IS NOT NULL')) {
        return [
          { id: 'ord-orphan-1', reference_code: 'IRV-ORP1', event_id: 'deleted-ev-1' },
        ];
      }
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };

  const resBlocked = await syncOrdersForeignKey({
    prisma: mockPrismaOrphan,
    apply: true,
    logger: silentLogger,
  });

  assert.equal(resBlocked.status, 'BLOCKED');
  assert.equal(resBlocked.orphanOrdersCount, 1);
  assert.deepEqual(resBlocked.orphanOrderIds, ['ord-orphan-1']);
  assert.ok(resBlocked.message.includes('--clean-orphans'));
  assert.equal(executedSql.length, 0, 'Must NOT execute DROP FOREIGN KEY when orphaned orders exist');
});

test('syncOrdersForeignKey: restores previous FK with previous DELETE_RULE and marks FAILED if ADD CONSTRAINT fails after DROP', async () => {
  let executedSql = [];
  const mockPrismaAddFails = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'CASCADE', UPDATE_RULE: 'CASCADE' }];
      }
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      if (sql.includes('ADD CONSTRAINT') && sql.includes('ON DELETE SET NULL')) {
        throw new Error('Error 1452: Cannot add or update a child row');
      }
      return 1;
    },
  };

  const resFailed = await syncOrdersForeignKey({
    prisma: mockPrismaAddFails,
    apply: true,
    logger: silentLogger,
  });

  assert.equal(resFailed.status, 'FAILED');
  assert.equal(resFailed.restored, true);
  assert.equal(resFailed.previousDeleteRule, 'CASCADE');
  assert.equal(executedSql.length, 3);
  assert.ok(executedSql[0].includes('DROP FOREIGN KEY `orders_event_id_fkey`'));
  assert.ok(executedSql[1].includes('ON DELETE SET NULL'));
  assert.ok(executedSql[2].includes('ON DELETE CASCADE ON UPDATE CASCADE'));
});

test('syncGuestUniqueIndex: normalizes phone numbers on read side (0->62, +62->62, spaces/hyphens) and reports duplicates without modifying data', async () => {
  // Case A: duplicates across different raw formats (0812-345-678 vs +62 812 345 678 vs 62812345678) -> must reject and not mutate anything
  let mutationExecuted = false;
  const mockPrismaDup = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('FROM `guests`')) {
        return [
          { id: 'g-1', event_id: 'ev-1', phone_number: '0812-3456-7890' },
          { id: 'g-2', event_id: 'ev-1', phone_number: '+62 812 3456 7890' },
          { id: 'g-3', event_id: 'ev-1', phone_number: '089911112222' },
        ];
      }
      return [];
    },
    $executeRawUnsafe: async () => {
      mutationExecuted = true;
      return 1;
    },
  };
  const resDup = await syncGuestUniqueIndex({ prisma: mockPrismaDup, apply: true, logger: silentLogger });
  assert.equal(resDup.status, 'REJECTED_DUPLICATES');
  assert.equal(resDup.duplicatesCount, 1);
  assert.equal(resDup.duplicates[0].normalizedPhone, '6281234567890');
  assert.equal(resDup.duplicates[0].cnt, 2);
  assert.deepEqual(resDup.duplicates[0].rawPhones, ['0812-3456-7890', '+62 812 3456 7890']);
  assert.equal(mutationExecuted, false, 'Must not modify or delete any data');

  // Case B: no duplicates after normalization, dry-run
  let executedSql = [];
  const mockPrismaClean = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('FROM `guests`')) {
        return [
          { id: 'g-1', event_id: 'ev-1', phone_number: '0812-3456-7890' },
          { id: 'g-2', event_id: 'ev-2', phone_number: '+62 812 3456 7890' }, // different event
        ];
      }
      if (sql.includes('STATISTICS')) return [];
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };
  const resCleanDry = await syncGuestUniqueIndex({ prisma: mockPrismaClean, apply: false, logger: silentLogger });
  assert.equal(resCleanDry.status, 'WOULD_APPLY');
  assert.equal(executedSql.length, 0);

  // Case C: no duplicates, apply
  const resCleanApply = await syncGuestUniqueIndex({ prisma: mockPrismaClean, apply: true, logger: silentLogger });
  assert.equal(resCleanApply.status, 'APPLIED');
  assert.ok(executedSql.some((s) => s.includes('CREATE UNIQUE INDEX `guests_event_id_phone_number_key`')));
});

test('runSchemaReport executes read-only count queries for all 4 data integrity metrics without any mutations', async () => {
  const executedQueries = [];
  const loggedLines = [];
  const captureLogger = {
    log: (msg) => loggedLines.push(msg),
    warn: (msg) => loggedLines.push(msg),
    error: (msg) => loggedLines.push(msg),
  };

  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      executedQueries.push(sql);
      if (sql.includes('$.clientKey')) return [{ cnt: 3 }];
      if (sql.includes('NOT IN') && sql.includes('REGULAR')) return [{ cnt: 7 }];
      if (sql.includes('ON_THE_SPOT') && sql.includes('attendance_check_ins')) return [{ cnt: 2 }];
      if (sql.includes('FROM `orders` WHERE `event_id` IS NULL')) return [{ cnt: 4 }];
      return [{ cnt: 0 }];
    },
    $executeRawUnsafe: async () => {
      assert.fail('runSchemaReport must NEVER execute mutations ($executeRawUnsafe)');
    },
  };

  const report = await runSchemaReport({ prisma: mockPrisma, logger: captureLogger });

  assert.equal(report.mode, 'REPORT');
  assert.equal(report.eventsMissingClientKey, 3);
  assert.equal(report.guestsInvalidCategory, 7);
  assert.equal(report.guestsOnTheSpotUnflaggedWalkIn, 2);
  assert.equal(report.ordersNullEventId, 4);
  assert.equal(executedQueries.length, 4);
  for (const q of executedQueries) {
    assert.ok(q.trim().toUpperCase().startsWith('SELECT COUNT(*)'), `Expected SELECT COUNT(*) query, got: ${q}`);
  }
  assert.ok(Array.isArray(CANONICAL_GUEST_CATEGORIES) && CANONICAL_GUEST_CATEGORIES.includes('ON_THE_SPOT'));
  const outputText = loggedLines.join('\n');
  assert.ok(outputText.includes('events without content.clientKey'));
  assert.ok(outputText.includes('guests with category outside canonical enum'));
  assert.ok(outputText.includes('guests ON_THE_SPOT without attendance_check_ins'));
  assert.ok(outputText.includes('orders with event_id IS NULL'));
});

test('runSchemaSync with apply=true fails (success=false) and logs blocked count when FK sync is BLOCKED', async () => {
  const loggedLines = [];
  const captureLogger = {
    log: (msg) => loggedLines.push(msg),
    warn: (msg) => loggedLines.push(msg),
    error: (msg) => loggedLines.push(msg),
  };

  const mockPrismaBlocked = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('TABLES')) return [{ TABLE_NAME: 'events' }, { TABLE_NAME: 'orders' }];
      if (sql.includes('COLUMNS')) return [{ TABLE_NAME: 'orders', COLUMN_NAME: 'event_id', IS_NULLABLE: 'YES' }];
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'RESTRICT' }];
      }
      if (sql.includes('FROM `orders` WHERE `event_id` IS NOT NULL')) {
        return [{ id: 'ord-1', reference_code: 'REF1', event_id: 'ev-deleted' }];
      }
      if (sql.includes('master_pricing_configs')) return [{ cnt: 1 }];
      return [];
    },
    $executeRawUnsafe: async () => 1,
  };

  const outcome = await runSchemaSync({
    prisma: mockPrismaBlocked,
    apply: true,
    cleanOrphans: false,
    logger: captureLogger,
  });

  assert.equal(outcome.success, false, 'apply=true with BLOCKED status must fail');
  assert.equal(outcome.fkResult.status, 'BLOCKED');
  const blockedStep = outcome.results.find((r) => r.name === 'orders_event_id_fkey');
  assert.ok(blockedStep);
  assert.equal(blockedStep.status, 'BLOCKED');
  const output = loggedLines.join('\n');
  assert.ok(output.includes('Blocked          : 1'));
});

test('runSchemaSync executes cleanOrphans before syncOrdersForeignKey so --clean-orphans --apply resolves orphans and syncs FK in one run', async () => {
  const executionOrder = [];
  let orphanedOrdersExist = true;

  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('TABLES')) return [{ TABLE_NAME: 'events' }, { TABLE_NAME: 'orders' }];
      if (sql.includes('COLUMNS')) return [{ TABLE_NAME: 'orders', COLUMN_NAME: 'event_id', IS_NULLABLE: 'YES' }];
      if (sql.includes('SELECT COUNT(*) AS cnt FROM `events`')) {
        return [{ cnt: 10 }];
      }
      if (sql.includes('FROM `wishes` WHERE `event_id` NOT IN')) return [{ cnt: 0 }];
      if (sql.includes('FROM `offline_sync_ops` WHERE `event_id` NOT IN')) return [{ cnt: 0 }];
      if (sql.includes('FROM `orders` WHERE `event_id` NOT IN')) {
        return orphanedOrdersExist ? [{ cnt: 1 }] : [{ cnt: 0 }];
      }
      if (sql.includes('FROM `orders` WHERE `event_id` IS NOT NULL')) {
        return orphanedOrdersExist ? [{ id: 'ord-1', reference_code: 'REF1', event_id: 'ev-deleted' }] : [];
      }
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [{ CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'RESTRICT' }];
      }
      if (sql.includes('master_pricing_configs')) return [{ cnt: 1 }];
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      if (sql.includes('UPDATE `orders` SET `event_id` = NULL')) {
        executionOrder.push('CLEAN_ORPHAN_ORDERS');
        orphanedOrdersExist = false;
        return 1;
      }
      if (sql.includes('DROP FOREIGN KEY `orders_event_id_fkey`')) {
        executionOrder.push('DROP_FK');
        return 1;
      }
      if (sql.includes('ADD CONSTRAINT `orders_event_id_fkey`')) {
        executionOrder.push('ADD_FK');
        return 1;
      }
      return 1;
    },
  };

  const outcome = await runSchemaSync({
    prisma: mockPrisma,
    apply: true,
    cleanOrphans: true,
    logger: silentLogger,
  });

  assert.equal(outcome.success, true);
  assert.equal(outcome.fkResult.status, 'APPLIED');
  assert.deepEqual(executionOrder, ['CLEAN_ORPHAN_ORDERS', 'DROP_FK', 'ADD_FK'], 'Orphans must be cleaned before FK drop and re-add');
});

test('inspectSchemaState logs warning when information_schema query fails', async () => {
  const warnings = [];
  const captureLogger = {
    log: () => {},
    warn: (msg) => warnings.push(msg),
    error: () => {},
  };

  const mockPrismaFailing = {
    $queryRawUnsafe: async () => {
      throw new Error('Access denied for table information_schema');
    },
  };

  const state = await inspectSchemaState(mockPrismaFailing, captureLogger);
  assert.equal(state.existingTables.size, 0);
  assert.equal(state.existingColumns.size, 0);
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0].includes('Unable to inspect information_schema'));
});

test('schema-sync includes template_versions table and events.template_version_id column', () => {
  const tvTable = SCHEMA_STATEMENTS.find((s) => s.id === 'template_versions_table');
  assert.ok(tvTable, 'template_versions_table step must exist');
  assert.ok(tvTable.sql.includes('CREATE TABLE IF NOT EXISTS `template_versions`'));
  assert.ok(tvTable.sql.includes("ENUM('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED')"));

  const evCol = SCHEMA_STATEMENTS.find((s) => s.id === 'events_template_version_id');
  assert.ok(evCol, 'events_template_version_id step must exist');
  assert.ok(evCol.sql.includes('ALTER TABLE `events` ADD COLUMN `template_version_id` VARCHAR(191) NULL'));
});

test('backfillTemplateVersions executes no writes in dry-run and backfills v1 PUBLISHED + maps events on apply', async () => {
  const executed = [];
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('FROM `templates` t LEFT JOIN `template_versions`')) {
        return [
          {
            id: 'tpl-1',
            config: { version: 1, theme: { primaryColor: '#19382C' } },
            created_at: new Date('2026-01-01T00:00:00Z'),
            updated_at: new Date('2026-01-02T00:00:00Z'),
          },
        ];
      }
      if (sql.includes('unmapped_events_cnt')) {
        return [{ unmapped_events_cnt: 3 }];
      }
      return [];
    },
    $executeRawUnsafe: async (sql, ...params) => {
      executed.push({ sql, params });
      return sql.startsWith('UPDATE `events`') ? 3 : 1;
    },
  };

  const dry = await backfillTemplateVersions({
    prisma: mockPrisma,
    apply: false,
    logger: silentLogger,
  });
  assert.equal(dry.status, 'WOULD_BACKFILL');
  assert.equal(dry.templatesBackfilled, 1);
  assert.equal(dry.eventsMapped, 3);
  assert.equal(executed.length, 0);

  const applied = await backfillTemplateVersions({
    prisma: mockPrisma,
    apply: true,
    logger: silentLogger,
  });
  assert.equal(applied.status, 'APPLIED');
  assert.equal(applied.templatesBackfilled, 1);
  assert.equal(applied.eventsMapped, 3);
  assert.equal(executed.length, 2);
  assert.ok(executed[0].sql.includes('INSERT IGNORE INTO `template_versions`'));
  assert.equal(executed[0].params[1], 'tpl-1');
  assert.equal(executed[0].params[2], 'PUBLISHED');
  assert.ok(executed[1].sql.includes('UPDATE `events` e INNER JOIN `template_versions` tv'));
});

test('backfillTemplateVersions is idempotent when all templates and events are already backfilled', async () => {
  let writes = 0;
  const mockPrisma = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('unmapped_events_cnt')) return [{ unmapped_events_cnt: 0 }];
      return [];
    },
    $executeRawUnsafe: async () => {
      writes += 1;
      return 0;
    },
  };

  const res = await backfillTemplateVersions({
    prisma: mockPrisma,
    apply: true,
    logger: silentLogger,
  });
  assert.equal(res.status, 'SKIPPED');
  assert.equal(writes, 0);
});

test('schema-sync includes Role.TEMPLATE_EDITOR MODIFY COLUMN steps for users.role and activity_logs.actor_role', () => {
  const usersRoleStep = SCHEMA_STATEMENTS.find(
    (s) => s.id === 'users_role_template_editor',
  );
  assert.ok(usersRoleStep, 'users_role_template_editor step must exist');
  assert.equal(
    usersRoleStep.sql,
    "ALTER TABLE `users` MODIFY COLUMN `role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NOT NULL",
  );

  const activityRoleStep = SCHEMA_STATEMENTS.find(
    (s) => s.id === 'activity_logs_actor_role_template_editor',
  );
  assert.ok(
    activityRoleStep,
    'activity_logs_actor_role_template_editor step must exist',
  );
  assert.equal(
    activityRoleStep.sql,
    "ALTER TABLE `activity_logs` MODIFY COLUMN `actor_role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NULL",
  );

  const activityTableStep = SCHEMA_STATEMENTS.find(
    (s) => s.id === 'activity_logs_table',
  );
  assert.ok(
    activityTableStep.sql.includes(
      "ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NULL",
    ),
  );
});

test('runSchemaSync expands users.role ENUM with TEMPLATE_EDITOR preserving existing values/nullability/default and skips when already present', async () => {
  const executedSql = [];
  const mockPrismaMissingRole = {
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('information_schema.TABLES')) {
        return [{ TABLE_NAME: 'users' }, { TABLE_NAME: 'activity_logs' }];
      }
      if (sql.includes('information_schema.COLUMNS')) {
        return [
          {
            TABLE_NAME: 'users',
            COLUMN_NAME: 'role',
            IS_NULLABLE: 'NO',
            COLUMN_TYPE: "enum('SUPER_ADMIN','ADMIN','STAFF')",
            COLUMN_DEFAULT: null,
          },
          {
            TABLE_NAME: 'activity_logs',
            COLUMN_NAME: 'actor_role',
            IS_NULLABLE: 'YES',
            COLUMN_TYPE: "enum('SUPER_ADMIN','ADMIN','STAFF','TEMPLATE_EDITOR')",
            COLUMN_DEFAULT: 'NULL',
          },
        ];
      }
      if (sql.includes('REFERENTIAL_CONSTRAINTS')) {
        return [
          { CONSTRAINT_NAME: 'orders_event_id_fkey', DELETE_RULE: 'SET NULL' },
        ];
      }
      if (sql.includes('master_pricing_configs')) return [{ cnt: 1 }];
      if (sql.includes('unmapped_events_cnt')) return [{ unmapped_events_cnt: 0 }];
      return [];
    },
    $executeRawUnsafe: async (sql) => {
      executedSql.push(sql);
      return 1;
    },
  };

  // Dry-run executes nothing, marks users.role WOULD_APPLY and activity_logs.actor_role SKIPPED
  const dryOutcome = await runSchemaSync({
    prisma: mockPrismaMissingRole,
    apply: false,
    cleanOrphans: false,
    logger: silentLogger,
  });
  assert.equal(executedSql.length, 0);
  const dryUserRole = dryOutcome.results.find(
    (r) => r.name === 'users.role enum includes TEMPLATE_EDITOR',
  );
  const dryActorRole = dryOutcome.results.find(
    (r) => r.name === 'activity_logs.actor_role enum includes TEMPLATE_EDITOR',
  );
  assert.equal(dryUserRole.status, 'WOULD_APPLY');
  assert.equal(dryActorRole.status, 'SKIPPED');

  // Apply executes ALTER TABLE `users` MODIFY COLUMN `role` ENUM(...) NOT NULL, and skips activity_logs.actor_role
  const applyOutcome = await runSchemaSync({
    prisma: mockPrismaMissingRole,
    apply: true,
    cleanOrphans: false,
    logger: silentLogger,
  });
  assert.equal(applyOutcome.success, true);
  assert.ok(
    executedSql.includes(
      "ALTER TABLE `users` MODIFY COLUMN `role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NOT NULL",
    ),
  );
  assert.ok(
    !executedSql.some((s) =>
      s.includes('ALTER TABLE `activity_logs` MODIFY COLUMN `actor_role`'),
    ),
  );
});

test('schema-sync includes family scanner columns and nullable scanned_by_id (Tahap 5.1)', () => {
  const expectedIds = [
    'events_family_scanner_enabled',
    'events_family_scanner_opened_at',
    'events_family_scanner_closed_at',
    'events_family_scanner_updated_by_id',
    'attendances_scanned_by_id_nullable',
    'attendances_scanner_source',
    'attendance_check_ins_scanned_by_id_nullable',
    'attendance_check_ins_scanner_source',
  ];
  for (const id of expectedIds) {
    assert.ok(
      SCHEMA_STATEMENTS.some((s) => s.id === id),
      `Missing schema-sync statement: ${id}`,
    );
  }
});
