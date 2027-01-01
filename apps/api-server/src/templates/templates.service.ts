import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
  PayloadTooLargeException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { validateTemplateConfig } from './utils/config-validator';
import { assertBlocksAllowed } from './utils/studio-feature-flag';
import { resolveTemplateDefinition } from './definitions';
import { TEMPLATE_STATUS } from './template-status';
import {
  APPROVED_TEMPLATE_SEEDS,
  isBuiltInTemplate,
  syncTemplateIdentities,
} from './sync-templates';
import { Prisma } from 'database';
import { MediaStorageService } from '../media/media-storage.service';
import {
  openStoredAsset,
  type StoredAssetFile,
} from '../media/stored-asset-file';
import {
  assertManifestAssetDeclarationsMatch,
  parseTemplateAssetMetadata,
  parseTemplatePackageManifest,
  TEMPLATE_PACKAGE_LIMITS,
  TemplateAssetSlot,
  TemplatePackageManifest,
} from './template-package';
import { randomUUID } from 'crypto';
import { UPLOAD_TICKET_ERROR } from './upload-tickets';
import type { UploadTicketsDto } from './dto/upload-tickets.dto';
import {
  isPrimaryKeyViolation,
  packageTemplateId,
} from './package-template-id';
import {
  assetByteLimit,
  checkUploadFiles,
  cleanupAfterFailedRegistration,
  detectTemplateAsset,
  isTransactionConflict,
  issueStagedTickets,
  prepareStagedAssets,
  prepareUploadedFiles,
  requireUploadTicketSecret,
  storedFileSizes,
  type PreparedAsset,
  type UploadDeps,
} from './staged-asset-upload';
import { parseStagedAssetRefs } from './staged-assets';
import {
  copyDesignForUncopiedEvents,
  DESIGN_COPY_TX_OPTIONS,
  lockTemplateRow,
} from '../event-designs/event-design-copy';
import { deleteUnreferencedFiles } from '../event-designs/shared-files';

const TOTAL_ASSET_BYTES_MESSAGE = 'template assets exceed 150 MB in total';
/**
 * The insert hit the unique index on template_assets.storage_key: another request
 * registered the same staged key first. InnoDB makes a duplicate insert wait for the
 * other transaction, so the winner has committed by the time this error is raised.
 */
function isStorageKeyUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code !== 'P2002') return false;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const targets = Array.isArray(target) ? target : [target];
  return targets.some(
    (entry) =>
      typeof entry === 'string' &&
      (entry.includes('storage_key') || entry === 'storageKey'),
  );
}

@Injectable()
export class TemplatesService implements OnModuleInit {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  async onModuleInit() {
    try {
      await this.prisma.template.deleteMany({
        where: {
          themeCode: 'KUSUMA_PARAHYANGAN',
          events: { none: {} },
        },
      });
      await syncTemplateIdentities(this.prisma);
      this.logger.log('Template identities synchronized successfully');
    } catch (err) {
      this.logger.warn(
        `Template identity synchronization skipped or deferred: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async findAll(query: PaginationQueryDto) {
    const { page = 1, limit = 10 } = query;
    const skip = (page - 1) * limit;

    const [rawTemplates, total] = await Promise.all([
      this.prisma.template.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { events: true },
          },
        },
      }),
      this.prisma.template.count(),
    ]);

    const data = rawTemplates.map(({ _count, ...rest }) => ({
      ...rest,
      eventUsageCount: _count?.events ?? 0,
    }));

    return {
      data,
      meta: {
        total,
        page,
        limit,
        lastPage: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const template = await this.prisma.template.findUnique({
      where: { id },
      include: {
        assets: {
          select: { id: true, slot: true, order: true, mimeType: true },
        },
        _count: {
          select: { events: true },
        },
      },
    });

    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    const { _count, ...rest } = template;
    return {
      ...rest,
      eventUsageCount: _count?.events ?? 0,
    };
  }

  async create(createTemplateDto: CreateTemplateDto) {
    if (createTemplateDto.config) {
      assertBlocksAllowed(createTemplateDto.config);
      validateTemplateConfig(createTemplateDto.config);
    }

    const newTemplate = await this.prisma.template.create({
      data: {
        name: createTemplateDto.name,
        themeCode: createTemplateDto.themeCode,
        config: createTemplateDto.config
          ? (createTemplateDto.config as object)
          : undefined,
        previewImageUrl: createTemplateDto.previewImageUrl,
        renderer:
          createTemplateDto.themeCode === 'GENERIC' ? 'GENERIC' : 'CODED',
      },
    });

    return newTemplate;
  }

  async importPackage(
    manifestJson: string,
    assetMetadataJson: string,
    files: Express.Multer.File[],
  ) {
    const manifest = parseTemplatePackageManifest(manifestJson);
    assertBlocksAllowed(manifest.config);
    const metadata = parseTemplateAssetMetadata(assetMetadataJson);
    assertManifestAssetDeclarationsMatch(manifest, metadata);
    if (
      files.length !== metadata.length ||
      new Set(files.map((file) => file.fieldname)).size !== files.length
    ) {
      throw new BadRequestException(
        'Every uploaded asset must be declared exactly once',
      );
    }
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
      throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
    }

    const existing = await this.prisma.template.findFirst({
      where: { themeCode: manifest.themeCode },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException(
        'themeCode is already used by another template',
      );

    const metadataByField = new Map(
      metadata.map((item) => [item.fieldName, item]),
    );
    const prepared: PreparedAsset[] = files.map((file) => {
      const meta = metadataByField.get(file.fieldname);
      if (!meta)
        throw new BadRequestException('An undeclared asset was uploaded');
      const detected = detectTemplateAsset(file.buffer, meta.slot);
      if (file.size > assetByteLimit(meta.slot, detected.mimeType))
        throw new PayloadTooLargeException(
          `${meta.slot} asset exceeds its size limit`,
        );
      return {
        id: randomUUID(),
        slot: meta.slot,
        order: meta.order,
        mimeType: detected.mimeType,
        storageKey: this.storage.generateKey(detected.extension),
        size: file.size,
        buffer: file.buffer,
      };
    });

    return this.persistPackageAssets(manifest, prepared, []);
  }

  async importPackageStaged(manifestJson: string, refsJson: string) {
    // Refs first: the tickets say which staged keys belong to this request, so a
    // rejected manifest below can still delete them (refs that do not parse cannot).
    const refs = parseStagedAssetRefs(refsJson);

    let parsedManifest: TemplatePackageManifest | undefined;
    const { prepared, cleanupKeys } = await prepareStagedAssets(
      this.uploadDeps(),
      refs,
      { templateId: null, eventId: null },
      {
        allowSourceCopy: true,
        validate: () => {
          const candidate = parseTemplatePackageManifest(manifestJson);
          assertBlocksAllowed(candidate.config);
          assertManifestAssetDeclarationsMatch(candidate, refs);
          parsedManifest = candidate;
        },
      },
    );
    const manifest = parsedManifest!;
    try {
      const videoCount = prepared.filter((a) => a.slot === 'video').length;
      if (videoCount > TEMPLATE_PACKAGE_LIMITS.maxVideos) {
        throw new BadRequestException(
          `A template can hold at most ${TEMPLATE_PACKAGE_LIMITS.maxVideos} videos`,
        );
      }
      const totalBytes = prepared.reduce((sum, a) => sum + a.size, 0);
      if (totalBytes > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
        throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
      }

      const existing = await this.prisma.template.findFirst({
        where: { themeCode: manifest.themeCode },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          'themeCode is already used by another template',
        );
      }
    } catch (error) {
      await this.deleteUnregisteredKeys(cleanupKeys);
      throw error;
    }

    return this.persistPackageAssets(manifest, prepared, cleanupKeys);
  }

  /**
   * Deletes stored files, skipping any key a template or an invitation references
   * (for example one registered by a concurrent request).
   */
  private deleteUnregisteredKeys(keys: string[]): Promise<void> {
    return deleteUnreferencedFiles(
      this.prisma,
      this.storage,
      keys,
      this.logger,
    );
  }

  private uploadDeps(): UploadDeps {
    return {
      prisma: this.prisma,
      storage: this.storage,
      logger: this.logger,
    };
  }

  private async persistPackageAssets(
    manifest: TemplatePackageManifest,
    prepared: PreparedAsset[],
    initialCleanupKeys: string[],
  ) {
    const thumbnail = prepared.find(
      (asset) => asset.slot === 'thumbnail' && asset.order === 0,
    );
    const writtenKeys: string[] = [];
    try {
      for (const asset of prepared) {
        if (asset.buffer) {
          writtenKeys.push(asset.storageKey);
          await this.storage.writeFile(asset.storageKey, asset.buffer);
        }
      }

      return await this.prisma.$transaction(async (tx) => {
        if (
          await tx.template.findFirst({
            where: { themeCode: manifest.themeCode },
            select: { id: true },
          })
        ) {
          throw new ConflictException(
            'themeCode is already used by another template',
          );
        }
        // The id is derived from themeCode, so a simultaneous import of the same
        // package loses on the primary key. A template that was imported earlier
        // and then renamed still owns that id: fall back to a random one.
        const stableId = packageTemplateId(manifest.themeCode);
        const idTaken = await tx.template.findFirst({
          where: { id: stableId },
          select: { id: true },
        });
        const template = await tx.template.create({
          data: {
            id: idTaken ? randomUUID() : stableId,
            name: manifest.name,
            themeCode: manifest.themeCode,
            renderer: 'GENERIC',
            status: TEMPLATE_STATUS.HIDDEN,
            // Validated DTO (whitelisted, nested), so a JSON round trip keeps
            // layoutMode/blocks and every other allowed field.
            config: JSON.parse(JSON.stringify(manifest.config)) as object,
            previewImageUrl: thumbnail
              ? `/templates/assets/${thumbnail.id}/file`
              : undefined,
          },
        });
        if (prepared.length > 0) {
          await tx.templateAsset.createMany({
            data: prepared.map((asset) => ({
              id: asset.id,
              slot: asset.slot,
              order: asset.order,
              mimeType: asset.mimeType,
              storageKey: asset.storageKey,
              templateId: template.id,
            })),
          });
        }
        return { ...template, assetCount: prepared.length };
      });
    } catch (error) {
      await Promise.allSettled(
        writtenKeys.map((key) => this.storage.deleteFile(key)),
      );
      await cleanupAfterFailedRegistration(
        this.uploadDeps(),
        error,
        prepared,
        initialCleanupKeys,
      );
      if (isTransactionConflict(error) || isPrimaryKeyViolation(error)) {
        throw new ConflictException(
          'Another template import is in progress. Check the catalog before retrying.',
        );
      }
      if (isStorageKeyUniqueViolation(error)) {
        throw new BadRequestException(UPLOAD_TICKET_ERROR);
      }
      throw error;
    }
  }

  async deleteAsset(templateId: string, assetId: string) {
    const asset = await this.prisma.templateAsset.findFirst({
      where: { id: assetId, templateId },
      select: { id: true, slot: true, order: true, storageKey: true },
    });
    if (!asset) {
      throw new NotFoundException('Template asset not found');
    }
    await this.prisma.$transaction(async (tx) => {
      await lockTemplateRow(tx, templateId);
      // Existing invitations keep the design they were ordered with
      await copyDesignForUncopiedEvents(tx, templateId);
      await tx.templateAsset.delete({ where: { id: asset.id } });
      if (asset.slot === 'thumbnail' && asset.order === 0) {
        await tx.template.update({
          where: { id: templateId },
          data: { previewImageUrl: null },
        });
      }
    }, DESIGN_COPY_TX_OPTIONS);
    await this.deleteUnregisteredKeys([asset.storageKey]);
    return { deleted: true, id: asset.id };
  }

  async getAssetFile(assetId: string): Promise<StoredAssetFile> {
    const asset = await this.prisma.templateAsset.findUnique({
      where: { id: assetId },
      select: { storageKey: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException('Template asset not found');
    return openStoredAsset(
      this.storage,
      asset,
      'Template asset file not found',
    );
  }

  /**
   * Enforces the per-template video count and the total size of every stored
   * asset after this upload. An asset replaced at the same slot and order no
   * longer counts. It runs outside the write transaction, so concurrent
   * uploads to one template can overshoot the total slightly.
   */
  private async assertAssetBudget(
    templateId: string,
    incoming: Array<{ slot: TemplateAssetSlot; order: number; size: number }>,
  ) {
    const incomingPositions = new Set(
      incoming.map((asset) => `${asset.slot}:${asset.order}`),
    );
    const kept = (
      await this.prisma.templateAsset.findMany({
        where: { templateId },
        select: { slot: true, order: true, storageKey: true },
      })
    ).filter((asset) => !incomingPositions.has(`${asset.slot}:${asset.order}`));

    const videoCount =
      kept.filter((asset) => asset.slot === 'video').length +
      incoming.filter((asset) => asset.slot === 'video').length;
    if (videoCount > TEMPLATE_PACKAGE_LIMITS.maxVideos) {
      throw new BadRequestException(
        `A template can hold at most ${TEMPLATE_PACKAGE_LIMITS.maxVideos} videos`,
      );
    }

    const keptSizes = await storedFileSizes(
      this.storage,
      kept.map((asset) => asset.storageKey),
    );
    const total =
      keptSizes.reduce((sum, size) => sum + size, 0) +
      incoming.reduce((sum, asset) => sum + asset.size, 0);
    if (total > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
      throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
    }
  }

  async issueUploadTickets(dto: UploadTicketsDto): Promise<
    | { mode: 'direct' }
    | {
        mode: 'blob';
        files: Array<{
          storageKey: string;
          clientToken: string;
          ticket: string;
        }>;
      }
  > {
    if (!this.storage.blobEnabled) {
      return { mode: 'direct' };
    }

    const files = dto.files ?? [];
    if (files.length === 0) {
      return { mode: 'blob', files: [] };
    }

    const secret = requireUploadTicketSecret(this.logger);
    const prepared = checkUploadFiles(files);

    if (dto.templateId) {
      await this.findOne(dto.templateId);
      await this.assertAssetBudget(dto.templateId, prepared);
    } else {
      const videoCount = prepared.filter((a) => a.slot === 'video').length;
      if (videoCount > TEMPLATE_PACKAGE_LIMITS.maxVideos) {
        throw new BadRequestException(
          `A template can hold at most ${TEMPLATE_PACKAGE_LIMITS.maxVideos} videos`,
        );
      }
      const total = prepared.reduce((sum, a) => sum + a.size, 0);
      if (total > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
        throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
      }
    }

    return {
      mode: 'blob',
      files: await issueStagedTickets(this.storage, secret, prepared, {
        templateId: dto.templateId ?? null,
        eventId: null,
      }),
    };
  }

  async replaceAssets(
    id: string,
    assetMetadataRaw: string,
    files: Express.Multer.File[],
  ) {
    const template = await this.findOne(id);
    const prepared = prepareUploadedFiles(
      this.storage,
      assetMetadataRaw,
      files,
    );
    await this.assertAssetBudget(template.id, prepared);
    return this.persistReplacedAssets(template.id, prepared, []);
  }

  async replaceAssetsStaged(id: string, refsJson: string) {
    const refs = parseStagedAssetRefs(refsJson ?? '[]');
    if (refs.length === 0) {
      throw new BadRequestException('No asset files uploaded');
    }

    // The template lookup runs inside the cleanup scope, so a template deleted in
    // another tab (404) still removes this request's staged uploads.
    const { prepared, cleanupKeys } = await prepareStagedAssets(
      this.uploadDeps(),
      refs,
      { templateId: id, eventId: null },
      {
        validate: async () => {
          await this.findOne(id);
        },
      },
    );
    try {
      await this.assertAssetBudget(id, prepared);
    } catch (error) {
      await this.deleteUnregisteredKeys(cleanupKeys);
      throw error;
    }
    return this.persistReplacedAssets(id, prepared, cleanupKeys);
  }

  private async persistReplacedAssets(
    templateId: string,
    prepared: PreparedAsset[],
    initialCleanupKeys: string[],
  ) {
    const writtenKeys: string[] = [];
    const oldKeysToDelete: string[] = [];
    const newKeys = new Set(prepared.map((asset) => asset.storageKey));
    try {
      for (const asset of prepared) {
        if (asset.buffer) {
          writtenKeys.push(asset.storageKey);
          await this.storage.writeFile(asset.storageKey, asset.buffer);
        }
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        await lockTemplateRow(tx, templateId);
        // Existing invitations keep the design they were ordered with
        await copyDesignForUncopiedEvents(tx, templateId);
        for (const asset of prepared) {
          const existing = await tx.templateAsset.findUnique({
            where: {
              templateId_slot_order: {
                templateId,
                slot: asset.slot,
                order: asset.order,
              },
            },
            select: { id: true, storageKey: true },
          });
          if (existing) {
            // A replaced row never takes a key that one of the new rows uses.
            if (!newKeys.has(existing.storageKey)) {
              oldKeysToDelete.push(existing.storageKey);
            }
            await tx.templateAsset.delete({ where: { id: existing.id } });
          }
          await tx.templateAsset.create({
            data: {
              id: asset.id,
              templateId,
              slot: asset.slot,
              order: asset.order,
              mimeType: asset.mimeType,
              storageKey: asset.storageKey,
            },
          });
        }
        const newThumb = prepared.find(
          (a) => a.slot === 'thumbnail' && a.order === 0,
        );
        return tx.template.update({
          where: { id: templateId },
          data: newThumb
            ? {
                previewImageUrl: `/templates/assets/${newThumb.id}/file`,
              }
            : {},
          include: {
            assets: {
              select: { id: true, slot: true, order: true, mimeType: true },
              orderBy: { order: 'asc' },
            },
          },
        });
      }, DESIGN_COPY_TX_OPTIONS);

      await this.deleteUnregisteredKeys(oldKeysToDelete);
      return updated;
    } catch (error) {
      await Promise.allSettled(
        writtenKeys.map((key) => this.storage.deleteFile(key)),
      );
      await cleanupAfterFailedRegistration(
        this.uploadDeps(),
        error,
        prepared,
        initialCleanupKeys,
      );
      if (isTransactionConflict(error)) {
        throw new ConflictException(
          'Another asset update for this template is in progress. Reload before retrying.',
        );
      }
      if (isStorageKeyUniqueViolation(error)) {
        throw new BadRequestException(UPLOAD_TICKET_ERROR);
      }
      throw error;
    }
  }

  async update(id: string, updateTemplateDto: UpdateTemplateDto) {
    // Check if exists
    const current = await this.findOne(id);
    if (
      current.renderer === 'GENERIC' &&
      updateTemplateDto.themeCode !== undefined &&
      updateTemplateDto.themeCode !== current.themeCode
    ) {
      throw new BadRequestException(
        'Imported template themeCode cannot be changed',
      );
    }

    const data: import('@prisma/client').Prisma.TemplateUpdateInput = {
      name: updateTemplateDto.name,
      themeCode: updateTemplateDto.themeCode,
      previewImageUrl: updateTemplateDto.previewImageUrl,
      status: updateTemplateDto.status,
    };
    if (updateTemplateDto.config !== undefined) {
      assertBlocksAllowed(updateTemplateDto.config);
      validateTemplateConfig(updateTemplateDto.config);
      data.config = updateTemplateDto.config as object;
    }

    const updatedTemplate = await this.prisma.template.update({
      where: { id },
      data,
    });

    return updatedTemplate;
  }

  async permanentDelete(id: string) {
    // 1. find template
    const template = await this.prisma.template.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        themeCode: true,
        status: true,
        assets: { select: { storageKey: true } },
      },
    });

    // 2. 404 if missing
    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    // 3. reject built-in template with ConflictException (409)
    if (isBuiltInTemplate(template.themeCode)) {
      throw new ConflictException(
        'Built-in system templates cannot be permanently deleted. Archive the template instead.',
      );
    }

    // 4. require status === ARCHIVED
    if (template.status !== TEMPLATE_STATUS.ARCHIVED) {
      throw new BadRequestException(
        `Only archived templates can be permanently deleted. Current status is ${template.status}. Archive the template first.`,
      );
    }

    // 5. verify zero event references (template or any of its versions) and delete inside a single transaction
    try {
      await this.prisma.$transaction(async (tx) => {
        const eventUsageCount = await tx.event.count({
          where: {
            OR: [{ templateId: id }, { templateVersion: { templateId: id } }],
          },
        });

        if (eventUsageCount > 0) {
          throw new ConflictException(
            `Cannot delete template: it is referenced by ${eventUsageCount} event(s). Templates with event references cannot be permanently deleted.`,
          );
        }

        if (template.assets.length > 0) {
          await tx.templateAsset.deleteMany({ where: { templateId: id } });
        }

        await tx.templateVersion.deleteMany({ where: { templateId: id } });
        await tx.template.delete({ where: { id } });
      });

      if (this.storage) {
        await this.deleteUnregisteredKeys(
          template.assets.map((asset) => asset.storageKey),
        );
      }

      return {
        status: 'success',
        message: `Template "${template.name}" permanently deleted successfully`,
        data: {
          id: template.id,
          name: template.name,
          themeCode: template.themeCode,
        },
      };
    } catch (error: unknown) {
      if (
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2003') ||
        (error &&
          typeof error === 'object' &&
          (error as { code?: string }).code === 'P2003')
      ) {
        throw new ConflictException(
          'Cannot delete template: it is referenced by one or more events.',
        );
      }
      throw error;
    }
  }

  async getDefinition(id: string) {
    const template = await this.prisma.template.findUnique({
      where: { id },
      select: { id: true, themeCode: true, renderer: true },
    });

    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    const definition = resolveTemplateDefinition(template);
    if (!definition) {
      throw new NotFoundException(
        `No structured definition found for template theme "${template.themeCode}"`,
      );
    }

    return {
      templateId: template.id,
      themeCode: definition.themeCode,
      schemaVersion: definition.schemaVersion,
      contentFields: definition.contentFields,
      mediaSlots: definition.mediaSlots,
    };
  }

  async getPublicAvailability() {
    const dbTemplates = await this.prisma.template.findMany({
      select: {
        themeCode: true,
        status: true,
      },
      orderBy: { themeCode: 'asc' },
    });

    const existingCodes = new Set(
      dbTemplates.map((t) => t.themeCode?.trim().toUpperCase()),
    );
    const missingApproved = APPROVED_TEMPLATE_SEEDS.filter(
      (seed) => !existingCodes.has(seed.themeCode.trim().toUpperCase()),
    ).map((seed) => ({
      themeCode: seed.themeCode,
      status: seed.initialStatus || 'AVAILABLE',
    }));

    return [...dbTemplates, ...missingApproved];
  }

  async getPublicPackages() {
    const rows = await this.prisma.template.findMany({
      where: { renderer: 'GENERIC', status: TEMPLATE_STATUS.AVAILABLE },
      select: {
        id: true,
        name: true,
        themeCode: true,
        previewImageUrl: true,
        config: true,
        assets: {
          where: { slot: { in: ['thumbnail', 'image', 'background'] } },
          select: { id: true, slot: true, order: true },
          orderBy: [{ order: 'asc' }],
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(({ assets, config, ...row }) => {
      const catalogMeta =
        config &&
        typeof config === 'object' &&
        !Array.isArray(config) &&
        (config as Record<string, unknown>).catalogMeta &&
        typeof (config as Record<string, unknown>).catalogMeta === 'object' &&
        !Array.isArray((config as Record<string, unknown>).catalogMeta)
          ? ((config as Record<string, unknown>).catalogMeta as Record<
              string,
              unknown
            >)
          : null;
      const category =
        typeof catalogMeta?.category === 'string' &&
        catalogMeta.category.trim().length > 0
          ? catalogMeta.category.trim().slice(0, 40)
          : null;
      const tagline =
        typeof catalogMeta?.tagline === 'string' &&
        catalogMeta.tagline.trim().length > 0
          ? catalogMeta.tagline.trim().slice(0, 140)
          : null;

      const storedCover =
        row.previewImageUrl?.replace(
          /^\/api\/v1(?=\/templates\/assets\/)/,
          '',
        ) ?? null;
      const thumb0 = assets.find(
        (asset) => asset.slot === 'thumbnail' && asset.order === 0,
      );
      const thumb1 = assets.find(
        (asset) => asset.slot === 'thumbnail' && asset.order === 1,
      );
      const firstAuto =
        assets.find((asset) => asset.slot === 'background') ??
        assets.find((asset) => asset.slot === 'image') ??
        null;
      const coverUrl = thumb0
        ? `/templates/assets/${thumb0.id}/file`
        : (storedCover ??
          (firstAuto ? `/templates/assets/${firstAuto.id}/file` : null));

      const candidates = assets
        .filter(
          (asset) => asset.slot === 'image' || asset.slot === 'background',
        )
        .map((asset) => ({
          slot: asset.slot,
          src: `/templates/assets/${asset.id}/file`,
        }))
        .filter((asset) => asset.src !== coverUrl);
      const autoInner =
        candidates.find((asset) => asset.slot === 'image') ??
        candidates.find((asset) => asset.slot === 'background') ??
        null;
      const innerUrl = thumb1
        ? `/templates/assets/${thumb1.id}/file`
        : (autoInner?.src ?? null);
      return {
        ...row,
        previewImageUrl: coverUrl,
        innerPreviewImageUrl: innerUrl,
        category,
        tagline,
      };
    });
  }

  async getPublicPackage(id: string) {
    const template = await this.prisma.template.findFirst({
      where: { id, renderer: 'GENERIC', status: TEMPLATE_STATUS.AVAILABLE },
      select: {
        name: true,
        themeCode: true,
        config: true,
        assets: {
          select: { id: true, slot: true, mimeType: true, order: true },
          orderBy: { order: 'asc' },
        },
      },
    });
    if (!template) throw new NotFoundException('Published template not found');
    return {
      ...template,
      assets: template.assets.map(({ id: assetId, ...asset }) => ({
        ...asset,
        src: `/templates/assets/${assetId}/file`,
      })),
    };
  }
}
