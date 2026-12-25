import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'database';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { recordActivitySafely } from '../common/safe-activity-log';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import { storedFileSizes } from '../templates/staged-asset-upload';
import {
  maxAssetOrder,
  TEMPLATE_PACKAGE_LIMITS,
} from '../templates/template-package';
import { assertDesignConfigValid } from '../templates/utils/assert-design-config';
import { assertDesignEditable, findAccessibleEvent } from './design-access';
import { removeUnusedAssets } from './design-cleanup';
import {
  asVersionConflict,
  expectDraft,
  lockDesignAssets,
  lockDesignConfig,
  lockDesignVersions,
  lockEditableEvent,
  nextUpdatedAt,
  versionConflict,
  type DesignRow,
} from './design-rows';
import { sameAssets, versionView, type DesignVersionView } from './design-view';
import {
  DESIGN_ASSET_SLOTS,
  type CreateDesignDraftDto,
  type DesignAssetSlot,
  type SaveDesignDraftDto,
} from './dto/event-design.dto';
import {
  copyTemplateDesignToEvent,
  DESIGN_COPY_TX_OPTIONS,
  lockTemplateRow,
  parseDesignAssets,
  type DesignAssetRef,
} from './event-design-copy';
import { deleteUnreferencedFiles } from './shared-files';

const UNKNOWN_ASSET =
  'Ada berkas desain yang tidak dikenal. Muat ulang lalu unggah lagi.';

const DESIGN_TOO_LARGE = 'Total berkas desain melebihi 150 MB.';

/** One file per position, every position inside its slot's range. */
function assertAssetPositions(assets: readonly DesignAssetRef[]): void {
  const positions = new Set<string>();
  for (const { slot, order } of assets) {
    if (
      !DESIGN_ASSET_SLOTS.includes(slot as DesignAssetSlot) ||
      order > maxAssetOrder(slot as DesignAssetSlot)
    ) {
      throw new BadRequestException(
        `Posisi berkas ${slot} ${order} tidak valid.`,
      );
    }
    positions.add(`${slot}:${order}`);
  }
  if (positions.size !== assets.length) {
    throw new BadRequestException('Ada dua berkas di posisi yang sama.');
  }
}

@Injectable()
export class EventDesignDraftsService {
  private readonly logger = new Logger(EventDesignDraftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  async createDraft(
    eventId: string,
    dto: CreateDesignDraftDto,
    user: AuthenticatedUser,
  ): Promise<DesignVersionView> {
    const event = await findAccessibleEvent(this.prisma, eventId, user);
    assertDesignEditable(event);
    const hasDesign = await this.prisma.eventDesignVersion.findFirst({
      where: { eventId },
      select: { id: true },
    });

    const { version, source, unusedKeys } = await this.prisma
      .$transaction(async (tx) => {
        const templateId = event.templateId;
        if (!hasDesign && templateId) await lockTemplateRow(tx, templateId);
        await lockEditableEvent(tx, event);
        if (!hasDesign && templateId) {
          await copyTemplateDesignToEvent(tx, {
            eventId,
            templateId,
            templateVersionId: event.templateVersionId,
            createdBy: user.id,
          });
        }
        const rows = await lockDesignVersions(tx, eventId);
        const draft = rows.find((row) => row.status === 'DRAFT');
        const from = this.findSource(rows, dto);
        if (draft) {
          if (dto.from === 'current') throw versionConflict(undefined, draft);
          expectDraft(rows, dto.expectedUpdatedAt);
        }
        if (
          dto.from === 'current' &&
          dto.expectedPublishedId &&
          dto.expectedPublishedId !== from.id
        ) {
          throw versionConflict();
        }

        const content = {
          config: (await lockDesignConfig(
            tx,
            from.id,
          )) as Prisma.InputJsonValue,
          assets: from.assets as unknown as Prisma.InputJsonValue,
          originVersionId: from.originVersionId,
          sourceTemplateId: from.sourceTemplateId,
          sourceTemplateVersionId: from.sourceTemplateVersionId,
          createdBy: user.id,
        };
        const saved = draft
          ? await tx.eventDesignVersion.update({
              where: { id: draft.id },
              data: { ...content, updatedAt: nextUpdatedAt(draft.updatedAt) },
            })
          : await tx.eventDesignVersion.create({
              data: {
                ...content,
                eventId,
                versionNo: Math.max(...rows.map((row) => row.versionNo)) + 1,
                status: 'DRAFT',
              },
            });
        return {
          version: saved,
          source: from,
          unusedKeys: await removeUnusedAssets(tx, eventId, rows, new Date()),
        };
      }, DESIGN_COPY_TX_OPTIONS)
      .catch((error: unknown) => {
        throw asVersionConflict(error);
      });

    await deleteUnreferencedFiles(
      this.prisma,
      this.storage,
      unusedKeys,
      this.logger,
    );
    const restored = dto.from === 'version';
    await recordActivitySafely(this.activityLogs, {
      actorUserId: user.id,
      actorRole: user.role,
      action: restored ? 'EVENT_DESIGN_RESTORE' : 'EVENT_DESIGN_DRAFT_CREATE',
      entityType: 'event_design',
      entityId: version.id,
      eventId,
      metadata: {
        versionNo: version.versionNo,
        fromVersionNo: source.versionNo,
      },
    });
    return this.view(eventId, version);
  }

  private findSource(rows: DesignRow[], dto: CreateDesignDraftDto): DesignRow {
    const source =
      dto.from === 'version'
        ? rows.find((row) => row.id === dto.versionId && row.publishedAt)
        : rows.find((row) => row.status === 'PUBLISHED');
    if (!source) throw new NotFoundException('Versi desain tidak ditemukan.');
    return source;
  }

  async saveDraft(
    eventId: string,
    dto: SaveDesignDraftDto,
    user: AuthenticatedUser,
  ): Promise<DesignVersionView> {
    const event = await findAccessibleEvent(this.prisma, eventId, user);
    assertDesignEditable(event);
    assertDesignConfigValid(dto.config);
    const assets = dto.assets.map(({ slot, order, assetId }) => ({
      slot,
      order,
      assetId,
    }));
    assertAssetPositions(assets);
    await this.assertAssetBudget(eventId, assets);

    const config: Record<string, unknown> = { ...dto.config };
    delete config.sampleData;
    const version = await this.prisma
      .$transaction(async (tx) => {
        await lockEditableEvent(tx, event);
        const draft = expectDraft(
          await lockDesignVersions(tx, eventId),
          dto.expectedUpdatedAt,
        );
        if (!sameAssets(assets, draft.assets)) {
          const slots = new Map(
            (await lockDesignAssets(tx, eventId)).map((a) => [a.id, a.slot]),
          );
          if (assets.some((asset) => slots.get(asset.assetId) !== asset.slot)) {
            throw new BadRequestException(UNKNOWN_ASSET);
          }
        }
        return tx.eventDesignVersion.update({
          where: { id: draft.id },
          data: {
            config: config as Prisma.InputJsonValue,
            assets,
            updatedAt: nextUpdatedAt(draft.updatedAt),
          },
        });
      }, DESIGN_COPY_TX_OPTIONS)
      .catch((error: unknown) => {
        throw asVersionConflict(error);
      });
    return this.view(eventId, version);
  }

  /** Runs outside the transaction (it asks the file store) and only for a changed list. */
  private async assertAssetBudget(
    eventId: string,
    assets: DesignAssetRef[],
  ): Promise<void> {
    const draft = await this.prisma.eventDesignVersion.findFirst({
      where: { eventId, status: 'DRAFT' },
      select: { assets: true },
    });
    if (!draft || sameAssets(assets, parseDesignAssets(draft.assets))) return;
    const files = await this.prisma.eventDesignAsset.findMany({
      where: { eventId, id: { in: assets.map((asset) => asset.assetId) } },
      select: { storageKey: true },
    });
    const sizes = await storedFileSizes(
      this.storage,
      files.map((file) => file.storageKey),
    );
    if (
      sizes.reduce((sum, size) => sum + size, 0) >
      TEMPLATE_PACKAGE_LIMITS.totalAssetBytes
    ) {
      throw new BadRequestException(DESIGN_TOO_LARGE);
    }
  }

  private async view(
    eventId: string,
    version: Parameters<typeof versionView>[0],
  ): Promise<DesignVersionView> {
    const files = await this.prisma.eventDesignAsset.findMany({
      where: { eventId },
      select: { id: true, mimeType: true },
    });
    return versionView(version, files);
  }
}
