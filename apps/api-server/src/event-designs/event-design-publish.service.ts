import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { recordClientActivity } from '../client-events/client-activity';
import { recordActivitySafely } from '../common/safe-activity-log';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import { assertDesignConfigValid } from '../templates/utils/assert-design-config';
import { configAssetRefs, type ConfigAssetRef } from './config-asset-refs';
import {
  assertDesignEditable,
  findAccessibleEvent,
  toDesignActor,
  type DesignActorInput,
} from './design-access';
import { removeUnusedAssets, versionsToPrune } from './design-cleanup';
import {
  asVersionConflict,
  expectDraft,
  lockDesignConfig,
  lockDesignVersions,
  lockEditableEvent,
  nextUpdatedAt,
  versionConflict,
} from './design-rows';
import { versionView, type DesignVersionView } from './design-view';
import type { PublishDesignDto } from './dto/event-design.dto';
import {
  DESIGN_COPY_TX_OPTIONS,
  lockTemplateRow,
  type DesignAssetRef,
} from './event-design-copy';
import { deleteUnreferencedFiles } from './shared-files';

const FILE_NAMES: Record<ConfigAssetRef['slot'], string> = {
  image: 'foto',
  ornament: 'ornamen',
  video: 'video',
};

@Injectable()
export class EventDesignPublishService {
  private readonly logger = new Logger(EventDesignPublishService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  /** Guests see the draft from the next page load on. */
  async publish(
    eventId: string,
    dto: PublishDesignDto,
    actorInput: DesignActorInput,
  ): Promise<DesignVersionView & { eventStatus: string }> {
    const actor = toDesignActor(actorInput);
    const event = await findAccessibleEvent(this.prisma, eventId, actor);
    assertDesignEditable(event, actor);

    // Another template than the event has now: its row is locked before the event row.
    const pending = await this.prisma.eventDesignVersion.findFirst({
      where: { eventId, status: 'DRAFT' },
      select: { sourceTemplateId: true },
    });
    const newTemplateId =
      pending?.sourceTemplateId !== event.templateId
        ? (pending?.sourceTemplateId ?? null)
        : null;

    const { version, unusedKeys } = await this.prisma
      .$transaction(async (tx) => {
        const newTemplate = newTemplateId
          ? await lockTemplateRow(tx, newTemplateId)
          : null;
        await lockEditableEvent(tx, event, actor);
        const rows = await lockDesignVersions(tx, eventId);
        const draft = expectDraft(rows, dto.expectedUpdatedAt);
        if (draft.sourceTemplateId !== (pending?.sourceTemplateId ?? null)) {
          throw versionConflict(undefined, draft);
        }
        const config = await lockDesignConfig(tx, draft.id);
        assertDesignConfigValid(config, {
          allowBlocks: actor.kind === 'client',
        });
        this.assertFilesPresent(config, draft.assets);

        const now = new Date();
        await tx.eventDesignVersion.updateMany({
          where: { eventId, status: 'PUBLISHED' },
          data: { status: 'ARCHIVED' },
        });
        const published = await tx.eventDesignVersion.update({
          where: { id: draft.id },
          data: {
            status: 'PUBLISHED',
            publishedAt: now,
            updatedAt: nextUpdatedAt(draft.updatedAt, now),
          },
        });
        if (draft.sourceTemplateId !== event.templateId) {
          // Null for a design from nothing, or when the template was deleted meanwhile.
          const templateId = newTemplate?.exists ? newTemplateId : null;
          await tx.event.update({
            where: { id: eventId },
            data: {
              templateId,
              templateVersionId: templateId && draft.sourceTemplateVersionId,
            },
          });
        }
        const pruned = versionsToPrune(
          rows.map((row) => {
            if (row.id === draft.id) {
              return { ...row, status: 'PUBLISHED', publishedAt: now };
            }
            return row.status === 'PUBLISHED'
              ? { ...row, status: 'ARCHIVED' }
              : row;
          }),
        );
        if (pruned.length > 0) {
          await tx.eventDesignVersion.deleteMany({
            where: { id: { in: pruned } },
          });
        }
        return {
          version: published,
          unusedKeys: await removeUnusedAssets(tx, eventId, rows, now),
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
    if (actor.kind === 'client') {
      await recordClientActivity(
        this.activityLogs,
        { id: actor.id, name: actor.name },
        eventId,
        'EVENT_DESIGN_PUBLISH',
        { versionNo: version.versionNo },
      );
    } else {
      await recordActivitySafely(this.activityLogs, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'EVENT_DESIGN_PUBLISH',
        entityType: 'event_design',
        entityId: version.id,
        eventId,
        metadata: { versionNo: version.versionNo },
      });
    }
    const files = await this.prisma.eventDesignAsset.findMany({
      where: { eventId },
      select: { id: true, mimeType: true },
    });
    return { ...versionView(version, files), eventStatus: event.status };
  }

  /** A design whose file is missing would show guests an empty spot. */
  assertFilesPresent(
    config: unknown,
    assets: readonly Pick<DesignAssetRef, 'slot' | 'order'>[],
  ): void {
    const present = new Set(
      assets.map(({ slot, order }) => `${slot}:${order}`),
    );
    const missing = configAssetRefs(config).find(
      ({ slot, order }) => !present.has(`${slot}:${order}`),
    );
    if (missing) {
      const name = `${FILE_NAMES[missing.slot]} nomor ${missing.order + 1}`;
      throw new BadRequestException(
        `Desain memakai ${name}, tapi berkasnya tidak ada. Unggah berkasnya atau hapus elemennya dulu.`,
      );
    }
  }
}
