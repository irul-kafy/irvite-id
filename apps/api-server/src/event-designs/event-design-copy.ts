import { randomUUID } from 'crypto';
import { Prisma } from 'database';

/** One entry of `EventDesignVersion.assets`: a file of that version. */
export interface DesignAssetRef {
  slot: string;
  order: number;
  assetId: string;
}

export interface TemplateAssetRow {
  slot: string;
  order: number;
  storage_key: string;
  mime_type: string;
}

interface CopyTarget {
  eventId: string;
  templateVersionId: string | null;
  createdBy: string | null;
}

/** Interactive transactions default to 5 s, too short for many events on a remote database. */
export const DESIGN_COPY_TX_OPTIONS = {
  timeout: 30000,
  maxWait: 5000,
} as const;

/**
 * Serialises everything that copies or replaces the files of one template. Take it
 * before inserting an event: the foreign key check locks the same row, and
 * upgrading that lock afterwards can deadlock.
 *
 * The reads that follow use FOR UPDATE as well. TiDB (production) takes the
 * snapshot of a transaction at BEGIN, so a plain SELECT after waiting for this
 * lock would still miss what the previous holder committed.
 */
export async function lockTemplateRow(
  tx: Prisma.TransactionClient,
  templateId: string,
): Promise<{ exists: boolean }> {
  const rows = await tx.$queryRaw<
    unknown[]
  >`SELECT id FROM templates WHERE id = ${templateId} FOR UPDATE`;
  return { exists: rows.length > 0 };
}

/** The design without the sample data that only the template preview needs. */
export function designConfig(config: unknown): Prisma.InputJsonObject {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { version: 1 };
  }
  const design = { ...(config as Record<string, unknown>) };
  delete design.sampleData;
  return design as Prisma.InputJsonObject;
}

/** Every file of a template that belongs to its design. */
export async function lockTemplateFiles(
  tx: Prisma.TransactionClient,
  templateId: string,
): Promise<TemplateAssetRow[]> {
  const files = await tx.$queryRaw<
    TemplateAssetRow[]
  >`SELECT slot, \`order\`, storage_key, mime_type FROM template_assets WHERE template_id = ${templateId} FOR UPDATE`;
  return files.filter((file) => file.slot !== 'thumbnail');
}

async function copyDesign(
  tx: Prisma.TransactionClient,
  templateId: string,
  templateConfig: unknown,
  targets: CopyTarget[],
): Promise<void> {
  const versionIds = targets.flatMap((t) => t.templateVersionId ?? []);
  const versions = await tx.templateVersion.findMany({
    where: { id: { in: [...new Set(versionIds)] } },
    select: { id: true, config: true },
  });
  const configs = new Map(versions.map((v) => [v.id, v.config]));
  const files = await lockTemplateFiles(tx, templateId);

  for (const target of targets) {
    const assets = files.map((file) => ({ id: randomUUID(), file }));
    if (assets.length > 0) {
      await tx.eventDesignAsset.createMany({
        data: assets.map(({ id, file }) => ({
          id,
          eventId: target.eventId,
          slot: file.slot,
          storageKey: file.storage_key,
          mimeType: file.mime_type,
        })),
      });
    }
    const id = randomUUID();
    const pinned = target.templateVersionId
      ? configs.get(target.templateVersionId)
      : undefined;
    await tx.eventDesignVersion.create({
      data: {
        id,
        eventId: target.eventId,
        versionNo: 1,
        status: 'PUBLISHED',
        config: designConfig(pinned ?? templateConfig),
        assets: assets.map(({ id: assetId, file }) => ({
          slot: file.slot,
          order: Number(file.order),
          assetId,
        })),
        originVersionId: id,
        sourceTemplateId: templateId,
        sourceTemplateVersionId: target.templateVersionId,
        createdBy: target.createdBy,
        publishedAt: new Date(),
      },
    });
  }
}

/**
 * Gives an event its own copy of a studio template: config plus references to the
 * same stored files. Returns false for a coded template or an event that already
 * has a design. The caller holds the template lock.
 */
export async function copyTemplateDesignToEvent(
  tx: Prisma.TransactionClient,
  input: {
    eventId: string;
    templateId: string;
    templateVersionId: string | null;
    createdBy?: string | null;
  },
): Promise<boolean> {
  const template = await tx.template.findUnique({
    where: { id: input.templateId },
    select: { renderer: true, config: true },
  });
  if (template?.renderer !== 'GENERIC') return false;
  // Not a locking read: on MySQL that would gap-lock the missing row and deadlock
  // parallel orders. The unique (event_id, version_no) is the final guard.
  const existing = await tx.eventDesignVersion.findFirst({
    where: { eventId: input.eventId },
    select: { id: true },
  });
  if (existing) return false;
  await copyDesign(tx, input.templateId, template.config, [
    {
      eventId: input.eventId,
      templateVersionId: input.templateVersionId,
      createdBy: input.createdBy ?? null,
    },
  ]);
  return true;
}

/**
 * Copies the design into every event of the template that has none yet, so a change
 * to the template's files cannot reach them. Returns how many events were copied.
 * The caller holds the template lock.
 */
export async function copyDesignForUncopiedEvents(
  tx: Prisma.TransactionClient,
  templateId: string,
): Promise<number> {
  const template = await tx.template.findUnique({
    where: { id: templateId },
    select: { renderer: true, config: true },
  });
  if (template?.renderer !== 'GENERIC') return 0;
  const events = await tx.$queryRaw<
    { id: string; template_version_id: string | null }[]
  >`SELECT id, template_version_id FROM events WHERE template_id = ${templateId} FOR UPDATE`;
  if (events.length === 0) return 0;
  const ids = events.map((event) => event.id);
  const designs = await tx.$queryRaw<
    { event_id: string }[]
  >`SELECT event_id FROM event_design_versions WHERE event_id IN (${Prisma.join(ids)}) FOR UPDATE`;
  const copied = new Set(designs.map((design) => design.event_id));
  const targets = events
    .filter((event) => !copied.has(event.id))
    .map((event) => ({
      eventId: event.id,
      templateVersionId: event.template_version_id,
      createdBy: null,
    }));
  if (targets.length > 0) {
    await copyDesign(tx, templateId, template.config, targets);
  }
  return targets.length;
}

/**
 * Deletes an event's design and returns its storage keys. Check them with
 * `deleteUnreferencedFiles` after the commit: other events may share the files.
 */
export async function removeEventDesign(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<string[]> {
  const files = await tx.$queryRaw<
    { storage_key: string }[]
  >`SELECT storage_key FROM event_design_assets WHERE event_id = ${eventId} FOR UPDATE`;
  await tx.eventDesignVersion.deleteMany({ where: { eventId } });
  await tx.eventDesignAsset.deleteMany({ where: { eventId } });
  return files.map((file) => file.storage_key);
}

/** The asset list of a stored design; anything malformed is left out. */
export function parseDesignAssets(value: unknown): DesignAssetRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const { slot, order, assetId } = item as Record<string, unknown>;
    return typeof slot === 'string' &&
      typeof order === 'number' &&
      typeof assetId === 'string'
      ? [{ slot, order, assetId }]
      : [];
  });
}
