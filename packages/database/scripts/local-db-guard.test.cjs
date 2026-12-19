const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { assertLocalDatabase } = require(path.resolve(__dirname, 'local-db-guard.cjs'));

const LOCAL_URL = 'mysql://dev:dev@localhost:3306/digital_invitation_platform';

test('allows localhost with explicit CONFIRM_LOCAL_DB=yes', () => {
  assert.doesNotThrow(() =>
    assertLocalDatabase({ env: { DATABASE_URL: LOCAL_URL, CONFIRM_LOCAL_DB: 'yes' } }),
  );
  assert.doesNotThrow(() =>
    assertLocalDatabase({
      env: { DATABASE_URL: 'mysql://dev:dev@127.0.0.1:4000/db', CONFIRM_LOCAL_DB: 'yes' },
    }),
  );
});

test('refuses when CONFIRM_LOCAL_DB is missing or not exactly yes', () => {
  assert.throws(() => assertLocalDatabase({ env: { DATABASE_URL: LOCAL_URL } }), /CONFIRM_LOCAL_DB=yes/);
  assert.throws(
    () => assertLocalDatabase({ env: { DATABASE_URL: LOCAL_URL, CONFIRM_LOCAL_DB: 'true' } }),
    /CONFIRM_LOCAL_DB=yes/,
  );
});

test('refuses a remote database host even with confirmation', () => {
  assert.throws(
    () =>
      assertLocalDatabase({
        env: {
          DATABASE_URL: 'mysql://u:p@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/db',
          CONFIRM_LOCAL_DB: 'yes',
        },
      }),
    /localhost/,
  );
  assert.throws(
    () =>
      assertLocalDatabase({
        env: { DATABASE_URL: 'mysql://u:p@localhost.evil.com:3306/db', CONFIRM_LOCAL_DB: 'yes' },
      }),
    /localhost/,
  );
});

test('refuses when DATABASE_URL is missing or unparseable', () => {
  assert.throws(() => assertLocalDatabase({ env: { CONFIRM_LOCAL_DB: 'yes' } }), /DATABASE_URL/);
  assert.throws(
    () => assertLocalDatabase({ env: { DATABASE_URL: 'not a url', CONFIRM_LOCAL_DB: 'yes' } }),
    /DATABASE_URL/,
  );
});

test('error message never echoes the connection string credentials', () => {
  try {
    assertLocalDatabase({
      env: { DATABASE_URL: 'mysql://user:s3cr3t@remote.example.com:4000/db', CONFIRM_LOCAL_DB: 'yes' },
    });
    assert.fail('expected throw');
  } catch (err) {
    assert.ok(!String(err.message).includes('s3cr3t'));
  }
});

test('every tracked DB write script calls the guard before creating PrismaClient', () => {
  const fs = require('node:fs');
  const repoRoot = path.resolve(__dirname, '../../..');
  const writeScripts = [
    'apps/api-server/test-scripts/check-db.js',
    'apps/api-server/test-scripts/smoke-7b1.js',
    'packages/database/scripts/cleanup-templates.cjs',
    'packages/database/scripts/delete-old-templates.cjs',
  ];
  for (const rel of writeScripts) {
    const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    const guardIdx = src.indexOf('assertLocalDatabase(');
    const clientIdx = src.indexOf('new PrismaClient(');
    assert.ok(guardIdx > -1, `${rel} must call assertLocalDatabase`);
    assert.ok(guardIdx < clientIdx, `${rel} must guard before new PrismaClient()`);
  }
});
