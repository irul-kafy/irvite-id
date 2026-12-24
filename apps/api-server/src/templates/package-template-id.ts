import { createHash } from 'crypto';
import { Prisma } from 'database';

/**
 * Stable template id (UUID shape, version 5 bits) for a package themeCode.
 *
 * Two simultaneous imports of the same themeCode both pass the "is it taken?"
 * read, so the insert itself has to pick the winner. TiDB has no SERIALIZABLE
 * isolation, and theme_code cannot be unique because GENERIC is shared by many
 * templates. The primary key is the one constraint that works on MySQL and TiDB.
 */
export function packageTemplateId(themeCode: string): string {
  const hash = createHash('sha256')
    .update(`irvite:template-package:${themeCode.trim().toUpperCase()}`)
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex', 0, 16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

/** Duplicate primary key: the other import committed first. */
export function isPrimaryKeyViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code !== 'P2002') return false;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const targets = Array.isArray(target) ? target : [target];
  return targets.some(
    (entry) =>
      typeof entry === 'string' &&
      (entry === 'id' || /(^|\.)PRIMARY$/i.test(entry)),
  );
}
