import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'database';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { recordClientActivity } from '../client-events/client-activity';
import { recordActivitySafely } from '../common/safe-activity-log';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import { storedFileSizes } from '../templates/staged-asset-upload';
import {
  maxAssetOrder,
  TEMPLATE_PACKAGE_LIMITS,
} from '../templates/template-package';
import { assertDesignConfigValid } from '../templates/utils/assert-design-config';
import {
  assertClientTrialDesignAssets,
  assertDesignEditable,
  findAccessibleEvent,
  toDesignActor,
  type DesignActorInput,
} from './design-access';
import { removeUnusedAssets, versionsToPrune } from './design-cleanup';
import {
  asVersionConflict,
  expectDraft,
  lockDesignAssets,
  lockDesignConfig,
  lockDesignVersions,
  lockEditableEvent,
  nextUpdatedAt,
  versionConflict,
  type DesignContentRow,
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
  designConfig,
  lockTemplateRow,
  parseDesignAssets,
  type DesignAssetRef,
} from './event-design-copy';
import { deleteUnreferencedFiles } from './shared-files';
import { addTemplateFirstCopy } from './template-first-copy';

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

const DRAFT_ACTIONS: Record<CreateDesignDraftDto['from'], string> = {
  current: 'EVENT_DESIGN_DRAFT_CREATE',
  origin: 'EVENT_DESIGN_RESTORE',
  version: 'EVENT_DESIGN_RESTORE',
  template: 'EVENT_DESIGN_CHANGE',
  blank: 'EVENT_DESIGN_CHANGE',
};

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
    actorInput: DesignActorInput,
  ): Promise<DesignVersionView> {
    const actor = toDesignActor(actorInput);
    const event = await findAccessibleEvent(this.prisma, eventId, actor);
    assertDesignEditable(event, actor);
    if (dto.from === 'blank') {
      assertDesignConfigValid(dto.config, {
        allowBlocks: actor.kind === 'client',
      });
    }
    const hasDesign = await this.prisma.eventDesignVersion.findFirst({
      where: { eventId },
      select: { id: true },
    });
    const templateToCopy = hasDesign ? null : event.templateId;

    const { version, fromVersionNo, unusedKeys } = await this.prisma
      .$transaction(async (tx) => {
        // Always in the same order, so two events that swap templates cannot deadlock.
        const templateIds = [
          templateToCopy,
          dto.from === 'template' ? dto.templateId : null,
        ].flatMap((id) => id ?? []);
        for (const id of [...new Set(templateIds)].sort()) {
          await lockTemplateRow(tx, id);
        }
        await lockEditableEvent(tx, event, actor);
        if (templateToCopy) {
          await copyTemplateDesignToEvent(tx, {
            eventId,
            templateId: templateToCopy,
            templateVersionId: event.templateVersionId,
            createdBy: actor.id,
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
          dto.expectedPublishedId !== from?.id
        ) {
          throw versionConflict();
        }

        let versionNo = Math.max(0, ...rows.map((row) => row.versionNo)) + 1;
        let source: DesignContentRow;
        if (from) {
          source = { ...from, config: await lockDesignConfig(tx, from.id) };
        } else if (dto.from === 'template') {
          source = await addTemplateFirstCopy(tx, {
            eventId,
            templateId: dto.templateId as string,
            versionNo: versionNo++,
            createdBy: actor.id,
          });
        } else {
          source = {
            config: designConfig(dto.config),
            assets: [],
            originVersionId: null,
            sourceTemplateId: null,
            sourceTemplateVersionId: null,
          };
        }
        const content = {
          config: source.config as Prisma.InputJsonValue,
          assets: source.assets as unknown as Prisma.InputJsonValue,
          originVersionId: source.originVersionId,
          sourceTemplateId: source.sourceTemplateId,
          sourceTemplateVersionId: source.sourceTemplateVersionId,
          createdBy: actor.id,
        };
        const saved = draft
          ? await tx.eventDesignVersion.update({
              where: { id: draft.id },
              data: { ...content, updatedAt: nextUpdatedAt(draft.updatedAt) },
            })
          : await tx.eventDesignVersion.create({
              data: { ...content, eventId, versionNo, status: 'DRAFT' },
            });
        // The first copy of the draft that was replaced may have no use left.
        if (draft) {
          const pruned = versionsToPrune(await lockDesignVersions(tx, eventId));
          if (pruned.length > 0) {
            await tx.eventDesignVersion.deleteMany({
              where: { id: { in: pruned } },
            });
          }
        }
        return {
          version: saved,
          fromVersionNo: from?.versionNo,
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
    const activityMetadata = {
      versionNo: version.versionNo,
      ...(fromVersionNo === undefined
        ? { templateId: version.sourceTemplateId }
        : { fromVersionNo }),
    };
    if (actor.kind === 'client') {
      await recordClientActivity(
        this.activityLogs,
        { id: actor.id, name: actor.name },
        eventId,
        DRAFT_ACTIONS[dto.from],
        activityMetadata,
      );
    } else {
      await recordActivitySafely(this.activityLogs, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: DRAFT_ACTIONS[dto.from],
        entityType: 'event_design',
        entityId: version.id,
        eventId,
        metadata: activityMetadata,
      });
    }
    return this.view(eventId, version);
  }

  /** The version of this event to start from; null for a template or an empty design. */
  private findSource(
    rows: DesignRow[],
    dto: CreateDesignDraftDto,
  ): DesignRow | null {
    if (dto.from === 'template' || dto.from === 'blank') return null;
    const live = rows.find((row) => row.status === 'PUBLISHED');
    let source = live;
    if (dto.from === 'version') {
      source = rows.find((row) => row.id === dto.versionId && row.publishedAt);
    } else if (dto.from === 'origin') {
      const open = rows.find((row) => row.status === 'DRAFT') ?? live;
      source = rows.find((row) => row.id === open?.originVersionId);
    }
    if (!source) throw new NotFoundException('Versi desain tidak ditemukan.');
    return source;
  }

  async saveDraft(
    eventId: string,
    dto: SaveDesignDraftDto,
    actorInput: DesignActorInput,
  ): Promise<DesignVersionView> {
    const actor = toDesignActor(actorInput);
    const event = await findAccessibleEvent(this.prisma, eventId, actor);
    assertDesignEditable(event, actor);
    assertDesignConfigValid(dto.config, {
      allowBlocks: actor.kind === 'client',
    });
    const assets = dto.assets.map(({ slot, order, assetId }) => ({
      slot,
      order,
      assetId,
    }));
    assertAssetPositions(assets);
    assertClientTrialDesignAssets(event, actor, assets);
    await this.assertAssetBudget(eventId, assets);

    const config = designConfig(dto.config);
    const version = await this.prisma
      .$transaction(async (tx) => {
        await lockEditableEvent(tx, event, actor);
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
            config,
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
