import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from 'database';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import {
  checkUploadFiles,
  cleanupAfterFailedRegistration,
  issueStagedTickets,
  prepareStagedAssets,
  prepareUploadedFiles,
  requireUploadTicketSecret,
  type PreparedAsset,
  type UploadDeps,
} from '../templates/staged-asset-upload';
import { parseStagedAssetRefs } from '../templates/staged-assets';
import { UPLOAD_TICKET_ERROR } from '../templates/upload-tickets';
import {
  assertClientTrialDesignAssets,
  assertDesignEditable,
  findAccessibleEvent,
  toDesignActor,
  type DesignActorInput,
} from './design-access';
import { asVersionConflict, lockEditableEvent } from './design-rows';
import type { DesignAssetView } from './design-view';
import type { DesignUploadTicketsDto } from './dto/event-design.dto';
import { DESIGN_COPY_TX_OPTIONS, parseDesignAssets } from './event-design-copy';

type UploadTickets =
  | { mode: 'direct' }
  | {
      mode: 'blob';
      files: Awaited<ReturnType<typeof issueStagedTickets>>;
    };

function assertNoThumbnail(files: readonly { slot: string }[]): void {
  if (files.some((file) => file.slot === 'thumbnail')) {
    throw new BadRequestException('Desain acara tidak memakai thumbnail.');
  }
}

/**
 * Files for an event design. An upload only adds rows: a design starts using them when
 * the draft that lists them is saved, so guests see nothing of it before a publish.
 */
@Injectable()
export class EventDesignUploadsService {
  private readonly logger = new Logger(EventDesignUploadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  async issueTickets(
    eventId: string,
    dto: DesignUploadTicketsDto,
    actorInput: DesignActorInput,
  ): Promise<UploadTickets> {
    const actor = toDesignActor(actorInput);
    const event = await findAccessibleEvent(this.prisma, eventId, actor);
    assertDesignEditable(event, actor);
    assertNoThumbnail(dto.files);
    await this.assertTrialUploadLimit(event, actor, dto.files);
    if (!this.storage.blobEnabled) return { mode: 'direct' };
    const files = checkUploadFiles(dto.files);
    return {
      mode: 'blob',
      files: await issueStagedTickets(
        this.storage,
        requireUploadTicketSecret(this.logger),
        files,
        { templateId: null, eventId },
      ),
    };
  }

  /** Files the browser already sent to the file store, proven by their tickets. */
  async registerStaged(
    eventId: string,
    refsJson: string,
    actorInput: DesignActorInput,
  ): Promise<{ assets: DesignAssetView[] }> {
    const actor = toDesignActor(actorInput);
    const event = await findAccessibleEvent(this.prisma, eventId, actor);
    const refs = parseStagedAssetRefs(refsJson);
    if (refs.length === 0) {
      throw new BadRequestException('No asset files uploaded');
    }
    const { prepared, cleanupKeys } = await prepareStagedAssets(
      this.deps(),
      refs,
      { templateId: null, eventId },
      {
        // Inside, so a refusal also removes what was just uploaded
        validate: async () => {
          assertDesignEditable(event, actor);
          assertNoThumbnail(refs);
          await this.assertTrialUploadLimit(event, actor, refs);
        },
      },
    );
    return this.register(event, actor, prepared, cleanupKeys);
  }

  /** Files in the request itself: local development without the online file store. */
  async registerFiles(
    eventId: string,
    metadataRaw: string,
    files: Express.Multer.File[],
    actorInput: DesignActorInput,
  ): Promise<{ assets: DesignAssetView[] }> {
    const actor = toDesignActor(actorInput);
    const event = await findAccessibleEvent(this.prisma, eventId, actor);
    assertDesignEditable(event, actor);
    const prepared = prepareUploadedFiles(this.storage, metadataRaw, files);
    assertNoThumbnail(prepared);
    await this.assertTrialUploadLimit(event, actor, prepared);
    return this.register(event, actor, prepared, []);
  }

  private async assertTrialUploadLimit(
    event: Awaited<ReturnType<typeof findAccessibleEvent>>,
    actor: ReturnType<typeof toDesignActor>,
    incoming: ReadonlyArray<{ slot: string; order: number }>,
  ): Promise<void> {
    if (actor.kind !== 'client') return;
    const draft = await this.prisma.eventDesignVersion.findFirst({
      where: { eventId: event.id, status: 'DRAFT' },
      select: { assets: true },
    });
    const slots = new Map<string, { slot: string }>();
    for (const item of parseDesignAssets(draft?.assets)) {
      slots.set(`${item.slot}:${item.order}`, { slot: item.slot });
    }
    for (const item of incoming) {
      slots.set(`${item.slot}:${item.order}`, { slot: item.slot });
    }
    assertClientTrialDesignAssets(event, actor, [...slots.values()]);
  }

  private async register(
    event: Awaited<ReturnType<typeof findAccessibleEvent>>,
    actor: ReturnType<typeof toDesignActor>,
    prepared: PreparedAsset[],
    stagedKeys: string[],
  ): Promise<{ assets: DesignAssetView[] }> {
    const newKeys = [...stagedKeys];
    try {
      for (const asset of prepared) {
        if (!asset.buffer) continue;
        newKeys.push(asset.storageKey);
        await this.storage.writeFile(asset.storageKey, asset.buffer);
      }
      await this.prisma.$transaction(async (tx) => {
        await lockEditableEvent(tx, event, actor);
        await tx.eventDesignAsset.createMany({
          data: prepared.map((asset) => ({
            id: asset.id,
            eventId: event.id,
            slot: asset.slot,
            storageKey: asset.storageKey,
            mimeType: asset.mimeType,
          })),
        });
      }, DESIGN_COPY_TX_OPTIONS);
    } catch (error) {
      await cleanupAfterFailedRegistration(
        this.deps(),
        error,
        prepared,
        newKeys,
      );
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BadRequestException(UPLOAD_TICKET_ERROR);
      }
      throw asVersionConflict(error);
    }
    return {
      assets: prepared.map(({ id, slot, order, mimeType }) => ({
        id,
        slot,
        order,
        mimeType,
      })),
    };
  }

  private deps(): UploadDeps {
    return {
      prisma: this.prisma,
      storage: this.storage,
      logger: this.logger,
    };
  }
}
