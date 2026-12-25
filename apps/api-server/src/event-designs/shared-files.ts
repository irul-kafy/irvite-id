import { Prisma } from 'database';

/**
 * Storage keys among `keys` that a template asset or an event design references.
 * Several events can point at one file, so check this before deleting any of them.
 */
export async function findReferencedKeys(
  prisma: Prisma.TransactionClient,
  keys: string[],
): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const query = {
    where: { storageKey: { in: keys } },
    select: { storageKey: true },
  };
  const [templateFiles, designFiles] = await Promise.all([
    prisma.templateAsset.findMany(query),
    prisma.eventDesignAsset.findMany(query),
  ]);
  const wanted = new Set(keys);
  return new Set(
    [...templateFiles, ...designFiles]
      .map((row) => row.storageKey)
      .filter((key) => wanted.has(key)),
  );
}

/**
 * Deletes the stored files nothing references any more. Call it after the commit.
 * If the check itself fails, nothing is deleted: an orphan is cheaper than an
 * invitation with a missing picture.
 */
export async function deleteUnreferencedFiles(
  prisma: Prisma.TransactionClient,
  storage: { deleteFile(key: string): Promise<void> },
  keys: string[],
  logger: { warn(message: string): void },
): Promise<void> {
  if (keys.length === 0) return;
  let referenced: Set<string>;
  try {
    referenced = await findReferencedKeys(prisma, keys);
  } catch (error) {
    logger.warn(
      `Skipped cleanup of ${keys.length} file(s): ${(error as Error)?.message ?? 'unknown error'}`,
    );
    return;
  }
  const results = await Promise.allSettled(
    [...new Set(keys)]
      .filter((key) => !referenced.has(key))
      .map((key) => storage.deleteFile(key)),
  );
  const failed = results.filter((r) => r.status === 'rejected').length;
  if (failed > 0) {
    logger.warn(`${failed} unused file(s) could not be removed from storage`);
  }
}
