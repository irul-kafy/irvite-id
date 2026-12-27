import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, type TemplateVersionStatus } from 'database';
import { isTransactionConflict } from '../templates/staged-asset-upload';
import type { DesignActorInput, DesignEvent } from './design-access';
import { assertDesignEditable } from './design-access';
import { parseDesignAssets, type DesignAssetRef } from './event-design-copy';

/** A design version without its config, which can be large. */
export interface DesignRow {
  id: string;
  versionNo: number;
  status: TemplateVersionStatus;
  assets: DesignAssetRef[];
  originVersionId: string | null;
  sourceTemplateId: string | null;
  sourceTemplateVersionId: string | null;
  updatedAt: Date;
  publishedAt: Date | null;
}

/** What a new draft starts with. */
export interface DesignContentRow {
  config: unknown;
  assets: DesignAssetRef[];
  originVersionId: string | null;
  sourceTemplateId: string | null;
  sourceTemplateVersionId: string | null;
}

export interface DesignAssetRow {
  id: string;
  slot: string;
  storageKey: string;
  createdAt: Date;
}

/** MariaDB returns JSON columns of a raw query as text, TiDB as a value. */
export function parseJson(value: unknown): unknown {
  return typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
}

/**
 * Serialises every change to one event's design. The lock order everywhere is
 * template, event, design rows.
 */
export async function lockEventRow(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<{ status: string; templateId: string | null }> {
  const [row] = await tx.$queryRaw<
    { status: string; template_id: string | null }[]
  >`SELECT status, template_id FROM events WHERE id = ${eventId} FOR UPDATE`;
  if (!row) throw new NotFoundException('Event not found');
  return { status: row.status, templateId: row.template_id };
}

/** Locks the event and checks again what was read before the lock. */
export async function lockEditableEvent(
  tx: Prisma.TransactionClient,
  event: DesignEvent,
  actor?: DesignActorInput,
): Promise<void> {
  const locked = await lockEventRow(tx, event.id);
  assertDesignEditable({ ...event, status: locked.status }, actor);
  if (locked.templateId !== event.templateId) {
    throw versionConflict('Template acara ini baru saja diganti.');
  }
}

/** Every version of an event, read with FOR UPDATE because TiDB's plain reads can be stale. */
export async function lockDesignVersions(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<DesignRow[]> {
  const rows = await tx.$queryRaw<
    {
      id: string;
      version_no: number;
      status: TemplateVersionStatus;
      assets: unknown;
      origin_version_id: string | null;
      source_template_id: string | null;
      source_template_version_id: string | null;
      updated_at: Date;
      published_at: Date | null;
    }[]
  >`SELECT id, version_no, status, assets, origin_version_id, source_template_id, source_template_version_id, updated_at, published_at FROM event_design_versions WHERE event_id = ${eventId} FOR UPDATE`;
  return rows.map((row) => ({
    id: row.id,
    versionNo: Number(row.version_no),
    status: row.status,
    assets: parseDesignAssets(parseJson(row.assets)),
    originVersionId: row.origin_version_id,
    sourceTemplateId: row.source_template_id,
    sourceTemplateVersionId: row.source_template_version_id,
    updatedAt: new Date(row.updated_at),
    publishedAt: row.published_at ? new Date(row.published_at) : null,
  }));
}

export async function lockDesignConfig(
  tx: Prisma.TransactionClient,
  versionId: string,
): Promise<unknown> {
  const [row] = await tx.$queryRaw<
    { config: unknown }[]
  >`SELECT config FROM event_design_versions WHERE id = ${versionId} FOR UPDATE`;
  return parseJson(row?.config);
}

export async function lockDesignAssets(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<DesignAssetRow[]> {
  const rows = await tx.$queryRaw<
    { id: string; slot: string; storage_key: string; created_at: Date }[]
  >`SELECT id, slot, storage_key, created_at FROM event_design_assets WHERE event_id = ${eventId} FOR UPDATE`;
  return rows.map((row) => ({
    id: row.id,
    slot: row.slot,
    storageKey: row.storage_key,
    createdAt: new Date(row.created_at),
  }));
}

/** `updatedAt` is the save token, so it must change even within one millisecond. */
export function nextUpdatedAt(previous: Date, now = new Date()): Date {
  return new Date(Math.max(now.getTime(), previous.getTime() + 1));
}

export function versionConflict(
  message = 'Desain ini telah diubah dari sesi lain. Silakan muat ulang versi terbaru.',
  current?: DesignRow,
): ConflictException {
  return new ConflictException({
    code: 'VERSION_CONFLICT',
    message,
    ...(current ? { currentUpdatedAt: current.updatedAt.toISOString() } : {}),
  });
}

/** The draft the caller has open, or a conflict when it changed or is gone. */
export function expectDraft(
  rows: DesignRow[],
  expectedUpdatedAt: string | undefined,
): DesignRow {
  const draft = rows.find((row) => row.status === 'DRAFT');
  if (!draft) {
    throw versionConflict(
      'Draf ini sudah ditayangkan atau dihapus dari sesi lain. Silakan muat ulang.',
    );
  }
  if (
    expectedUpdatedAt === undefined ||
    new Date(expectedUpdatedAt).getTime() !== draft.updatedAt.getTime()
  ) {
    throw versionConflict(undefined, draft);
  }
  return draft;
}

/** Two requests at once: the loser sees a conflict instead of a server error. */
export function asVersionConflict(error: unknown): unknown {
  const duplicate =
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002';
  return duplicate || isTransactionConflict(error) ? versionConflict() : error;
}
