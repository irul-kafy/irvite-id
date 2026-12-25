import { Prisma } from 'database';
import {
  lockDesignAssets,
  lockDesignVersions,
  type DesignRow,
} from './design-rows';

/** Versions that were live and stay available in the history. */
export const DESIGN_HISTORY_LIMIT = 5;

const UNUSED_FILE_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Ids of the versions to delete: those that fall out of the history, and first copies that
 * were never live. Drafts, the live version and first copies still in use stay.
 */
export function versionsToPrune(rows: DesignRow[]): string[] {
  const history = rows
    .filter((row) => row.publishedAt && row.status !== 'DRAFT')
    .sort((a, b) => b.versionNo - a.versionNo);
  const spare = [
    ...history.slice(DESIGN_HISTORY_LIMIT),
    ...rows.filter((row) => !row.publishedAt && row.status === 'ARCHIVED'),
  ];
  const spareIds = new Set(spare.map((row) => row.id));
  const origins = new Set(
    rows
      .filter((row) => !spareIds.has(row.id))
      .map((row) => row.originVersionId),
  );
  return spare
    .filter((row) => row.status !== 'PUBLISHED' && !origins.has(row.id))
    .map((row) => row.id);
}

/**
 * Deletes the file rows no version uses and returns their storage keys, to check with
 * `deleteUnreferencedFiles` after the commit. Nothing records when a file fell out of
 * use, so it must be old itself and every version must have been untouched for a day
 * before this request (`rowsBefore`), none of them using it: then it has been unused for
 * at least that long and no open studio tab still expects it.
 */
export async function removeUnusedAssets(
  tx: Prisma.TransactionClient,
  eventId: string,
  rowsBefore: DesignRow[],
  now: Date,
): Promise<string[]> {
  const limit = now.getTime() - UNUSED_FILE_AGE_MS;
  if (rowsBefore.some((row) => row.updatedAt.getTime() > limit)) return [];
  const rows = [...rowsBefore, ...(await lockDesignVersions(tx, eventId))];
  const used = new Set(
    rows.flatMap((row) => row.assets.map((asset) => asset.assetId)),
  );
  const unused = (await lockDesignAssets(tx, eventId)).filter(
    (asset) => !used.has(asset.id) && asset.createdAt.getTime() <= limit,
  );
  if (unused.length > 0) {
    await tx.eventDesignAsset.deleteMany({
      where: { id: { in: unused.map((asset) => asset.id) } },
    });
  }
  return unused.map((asset) => asset.storageKey);
}
