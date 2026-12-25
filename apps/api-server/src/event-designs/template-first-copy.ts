import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from 'database';
import {
  lockDesignAssets,
  parseJson,
  type DesignContentRow,
} from './design-rows';
import { designConfig, lockTemplateFiles } from './event-design-copy';

const UNAVAILABLE = 'Template ini tidak tersedia.';

/**
 * Stores a studio template as the first copy of a new design: a version that was never live
 * and is never edited, to go back to later. Files the event already has are used again. The
 * caller holds the template and event locks.
 */
export async function addTemplateFirstCopy(
  tx: Prisma.TransactionClient,
  input: {
    eventId: string;
    templateId: string;
    versionNo: number;
    createdBy: string;
  },
): Promise<DesignContentRow> {
  const { eventId, templateId, versionNo, createdBy } = input;
  const [template] = await tx.$queryRaw<
    { renderer: string; status: string; config: unknown }[]
  >`SELECT renderer, status, config FROM templates WHERE id = ${templateId} FOR UPDATE`;
  if (template?.renderer !== 'GENERIC' || template.status !== 'AVAILABLE') {
    throw new BadRequestException(UNAVAILABLE);
  }
  const [version] = await tx.$queryRaw<
    { id: string; config: unknown }[]
  >`SELECT id, config FROM template_versions WHERE template_id = ${templateId} AND status = 'PUBLISHED' ORDER BY version_no DESC LIMIT 1 FOR UPDATE`;
  const files = await lockTemplateFiles(tx, templateId);

  const owned = new Map(
    (await lockDesignAssets(tx, eventId)).map((asset) => [
      asset.storageKey,
      asset.id,
    ]),
  );
  const missing = files.filter((file) => !owned.has(file.storage_key));
  for (const file of missing) owned.set(file.storage_key, randomUUID());
  if (missing.length > 0) {
    await tx.eventDesignAsset.createMany({
      data: missing.map((file) => ({
        id: owned.get(file.storage_key),
        eventId,
        slot: file.slot,
        storageKey: file.storage_key,
        mimeType: file.mime_type,
      })),
    });
  }

  const id = randomUUID();
  const content: DesignContentRow = {
    config: designConfig(parseJson(version?.config ?? template.config)),
    assets: files.map((file) => ({
      slot: file.slot,
      order: Number(file.order),
      assetId: owned.get(file.storage_key) as string,
    })),
    originVersionId: id,
    sourceTemplateId: templateId,
    sourceTemplateVersionId: version?.id ?? null,
  };
  await tx.eventDesignVersion.create({
    data: {
      ...content,
      config: content.config as Prisma.InputJsonObject,
      assets: content.assets as unknown as Prisma.InputJsonValue,
      id,
      eventId,
      versionNo,
      status: 'ARCHIVED',
      createdBy,
    },
  });
  return content;
}
