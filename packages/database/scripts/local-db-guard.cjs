/**
 * Hard guard for ad-hoc scripts that WRITE to the database.
 *
 * A script that requires this guard aborts unless:
 *   1. DATABASE_URL is set explicitly in the environment (Prisma would
 *      otherwise silently load .env, which may point at production), and
 *   2. its host is exactly localhost or 127.0.0.1, and
 *   3. CONFIRM_LOCAL_DB=yes is set.
 *
 * Call it BEFORE `new PrismaClient()`.
 */
const ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1']);

function assertLocalDatabase({ env = process.env, scriptName = 'script ini' } = {}) {
  const raw = typeof env.DATABASE_URL === 'string' ? env.DATABASE_URL.trim() : '';
  if (!raw) {
    throw new Error(
      `[${scriptName}] Dibatalkan: DATABASE_URL harus di-set eksplisit ke database lokal (localhost/127.0.0.1).`,
    );
  }

  let hostname;
  try {
    hostname = new URL(raw).hostname.toLowerCase();
  } catch {
    throw new Error(`[${scriptName}] Dibatalkan: DATABASE_URL tidak valid.`);
  }

  if (!ALLOWED_HOSTS.has(hostname)) {
    throw new Error(
      `[${scriptName}] Dibatalkan: host database "${hostname}" bukan localhost/127.0.0.1. Script ini hanya boleh menulis ke database lokal.`,
    );
  }

  if (env.CONFIRM_LOCAL_DB !== 'yes') {
    throw new Error(
      `[${scriptName}] Dibatalkan: set CONFIRM_LOCAL_DB=yes untuk mengonfirmasi penulisan ke database lokal.`,
    );
  }
}

module.exports = { assertLocalDatabase, ALLOWED_HOSTS };
