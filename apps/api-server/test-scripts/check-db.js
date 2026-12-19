const { PrismaClient } = require('@prisma/client');
// Hard guard: this script WRITES to the database. It only runs against a
// local DB (localhost/127.0.0.1) with CONFIRM_LOCAL_DB=yes. See local-db-guard.cjs.
const { assertLocalDatabase } = require(require('path').resolve(__dirname, '../../../packages/database/scripts/local-db-guard.cjs'));
try {
  assertLocalDatabase({ scriptName: 'check-db.js' });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const events = await prisma.event.findMany();
  console.log('Events in DB:', events);
  if (events.length > 0) {
    await prisma.event.deleteMany();
    console.log('Deleted orphaned events');
  }
}
main().catch(console.error).finally(() => prisma.$disconnect());
