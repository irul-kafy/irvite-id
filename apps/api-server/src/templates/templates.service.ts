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
import {
  GENERIC_TEMPLATE_DEFINITION,
  getTemplateDefinition,
} from './definitions';
import { TEMPLATE_STATUS } from './template-status';
import {
  APPROVED_TEMPLATE_SEEDS,
  isBuiltInTemplate,
  syncTemplateIdentities,
} from './sync-templates';
import { Prisma } from 'database';
import { MediaStorageService } from '../media/media-storage.service';
import { detectSignature } from '../media/media-signature';
import {
  parseTemplateAssetMetadata,
  parseTemplatePackageManifest,
  TEMPLATE_PACKAGE_LIMITS,
  TemplateAssetSlot,
} from './template-package';
import { randomUUID } from 'crypto';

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
    const expectedSlots: Array<{ slot: string; order: number }> = [];
    if (manifest.assets?.thumbnail)
      expectedSlots.push({ slot: 'thumbnail', order: 0 });
    if (manifest.assets?.background)
      expectedSlots.push({ slot: 'background', order: 0 });
    manifest.assets?.ornaments?.forEach((_, order) =>
      expectedSlots.push({ slot: 'ornament', order }),
    );
    manifest.assets?.images?.forEach((_, order) =>
      expectedSlots.push({ slot: 'image', order }),
    );
    if (manifest.assets?.music) expectedSlots.push({ slot: 'music', order: 0 });
    if (
      expectedSlots.length !== metadata.length ||
      expectedSlots.some(
        (expected, index) =>
          !metadata.some(
            (item) =>
              item.fieldName === `asset_${index}` &&
              item.slot === expected.slot &&
              item.order === expected.order,
          ),
      )
    ) {
      throw new BadRequestException(
        'Uploaded assets must match the manifest declarations',
      );
    }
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
      throw new PayloadTooLargeException(
        'Template assets exceed the 30MB package limit',
      );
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
    const prepared = files.map((file) => {
      const meta = metadataByField.get(file.fieldname);
      if (!meta)
        throw new BadRequestException('An undeclared asset was uploaded');
      const detected = this.detectTemplateAsset(file.buffer, meta.slot);
      const limit =
        meta.slot === 'music'
          ? TEMPLATE_PACKAGE_LIMITS.audioBytes
          : detected.mimeType.startsWith('video/')
            ? TEMPLATE_PACKAGE_LIMITS.videoBytes
            : TEMPLATE_PACKAGE_LIMITS.imageBytes;
      if (file.size > limit)
        throw new PayloadTooLargeException(
          `${meta.slot} asset exceeds its size limit`,
        );
      const id = randomUUID();
      return {
        id,
        slot: meta.slot,
        order: meta.order,
        mimeType: detected.mimeType,
        storageKey: this.storage.generateKey(detected.extension),
        buffer: file.buffer,
      };
    });

    const thumbnail = prepared.find((asset) => asset.slot === 'thumbnail');
    const writtenKeys: string[] = [];
    try {
      for (const asset of prepared) {
        writtenKeys.push(asset.storageKey);
        await this.storage.writeFile(asset.storageKey, asset.buffer);
      }

      return await this.prisma.$transaction(
        async (tx) => {
          // Serializable predicate reads prevent simultaneous imports of the same
          // themeCode without changing legacy templates' identity constraints.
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
          const template = await tx.template.create({
            data: {
              name: manifest.name,
              themeCode: manifest.themeCode,
              renderer: 'GENERIC',
              status: TEMPLATE_STATUS.HIDDEN,
              config: {
                version: manifest.config.version,
                theme: { ...manifest.config.theme },
                typography: { ...manifest.config.typography },
                sections: manifest.config.sections.map((section) => ({
                  ...section,
                })),
              },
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
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      await Promise.allSettled(
        writtenKeys.map((key) => this.storage.deleteFile(key)),
      );
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Another template import is in progress. Check the catalog before retrying.',
        );
      }
      throw error;
    }
  }

  async deleteAsset(templateId: string, assetId: string) {
    const asset = await this.prisma.templateAsset.findFirst({
      where: { id: assetId, templateId },
      select: { id: true, slot: true, storageKey: true },
    });
    if (!asset) {
      throw new NotFoundException('Template asset not found');
    }
    await this.prisma.templateAsset.delete({ where: { id: asset.id } });
    if (asset.slot === 'thumbnail') {
      await this.prisma.template.update({
        where: { id: templateId },
        data: { previewImageUrl: null },
      });
    }
    await this.storage.deleteFile(asset.storageKey).catch(() => undefined);
    return { deleted: true, id: asset.id };
  }

  async getAssetFile(assetId: string) {
    const asset = await this.prisma.templateAsset.findUnique({
      where: { id: assetId },
      select: { storageKey: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException('Template asset not found');
    const stat = await this.storage
      .getFileStat(asset.storageKey)
      .catch(() => null);
    if (!stat) throw new NotFoundException('Template asset file not found');
    return {
      stream: this.storage.createReadStream(asset.storageKey),
      size: stat.size,
      mimeType: asset.mimeType,
    };
  }

  private detectTemplateAsset(buffer: Buffer, slot: TemplateAssetSlot) {
    const detected = detectSignature(buffer);
    if (!detected)
      throw new BadRequestException(
        'Unsupported or unrecognized asset file signature',
      );
    if (slot === 'music' && detected.mime !== 'audio/mpeg') {
      throw new BadRequestException('The music slot only accepts MP3 audio');
    }
    if (slot === 'background') {
      if (!['PNG', 'JPEG', 'WEBP', 'MP4', 'WEBM'].includes(detected.kind)) {
        throw new BadRequestException(
          'background only accepts PNG, JPEG, WebP images or MP4/WebM videos',
        );
      }
      return { mimeType: detected.mime, extension: detected.extension };
    }
    if (slot !== 'music' && !['PNG', 'JPEG', 'WEBP'].includes(detected.kind)) {
      throw new BadRequestException(
        `${slot} only accepts PNG, JPEG, or WebP images`,
      );
    }
    return { mimeType: detected.mime, extension: detected.extension };
  }

  async replaceAssets(
    id: string,
    assetMetadataRaw: string,
    files: Express.Multer.File[],
  ) {
    const template = await this.findOne(id);
    if (files.length === 0) {
      throw new BadRequestException('No asset files uploaded');
    }
    if (files.length > TEMPLATE_PACKAGE_LIMITS.files) {
      throw new BadRequestException('Too many asset files uploaded');
    }
    const metadata = parseTemplateAssetMetadata(assetMetadataRaw ?? '[]');
    if (metadata.length !== files.length) {
      throw new BadRequestException(
        'Asset metadata entries must match uploaded files',
      );
    }
    const metadataByField = new Map(
      metadata.map((item) => [item.fieldName, item]),
    );
    const prepared = files.map((file) => {
      const meta = metadataByField.get(file.fieldname);
      if (!meta) {
        throw new BadRequestException('An undeclared asset was uploaded');
      }
      const detected = this.detectTemplateAsset(file.buffer, meta.slot);
      const limit =
        meta.slot === 'music'
          ? TEMPLATE_PACKAGE_LIMITS.audioBytes
          : detected.mimeType.startsWith('video/')
            ? TEMPLATE_PACKAGE_LIMITS.videoBytes
            : TEMPLATE_PACKAGE_LIMITS.imageBytes;
      if (file.size > limit) {
        throw new PayloadTooLargeException(
          `${meta.slot} asset exceeds its size limit`,
        );
      }
      return {
        id: randomUUID(),
        slot: meta.slot,
        order: meta.order,
        mimeType: detected.mimeType,
        storageKey: this.storage.generateKey(detected.extension),
        buffer: file.buffer,
      };
    });

    const writtenKeys: string[] = [];
    const oldKeysToDelete: string[] = [];
    try {
      for (const asset of prepared) {
        writtenKeys.push(asset.storageKey);
        await this.storage.writeFile(asset.storageKey, asset.buffer);
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        for (const asset of prepared) {
          const existing = await tx.templateAsset.findUnique({
            where: {
              templateId_slot_order: {
                templateId: template.id,
                slot: asset.slot,
                order: asset.order,
              },
            },
            select: { id: true, storageKey: true },
          });
          if (existing) {
            oldKeysToDelete.push(existing.storageKey);
            await tx.templateAsset.delete({ where: { id: existing.id } });
          }
          await tx.templateAsset.create({
            data: {
              id: asset.id,
              templateId: template.id,
              slot: asset.slot,
              order: asset.order,
              mimeType: asset.mimeType,
              storageKey: asset.storageKey,
            },
          });
        }
        const newThumb = prepared.find((a) => a.slot === 'thumbnail');
        return tx.template.update({
          where: { id: template.id },
          data: newThumb
            ? { previewImageUrl: `/api/v1/templates/assets/${newThumb.id}/file` }
            : {},
          include: {
            assets: {
              select: { id: true, slot: true, order: true, mimeType: true },
              orderBy: { order: 'asc' },
            },
          },
        });
      });

      await Promise.allSettled(
        oldKeysToDelete.map((key) => this.storage.deleteFile(key)),
      );
      return updated;
    } catch (error) {
      await Promise.allSettled(
        writtenKeys.map((key) => this.storage.deleteFile(key)),
      );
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

      if (this.storage && template.assets.length > 0) {
        const cleanup = await Promise.allSettled(
          template.assets.map((asset) =>
            this.storage.deleteFile(asset.storageKey),
          ),
        );
        if (cleanup.some((result) => result.status === 'rejected')) {
          this.logger.error(
            `One or more asset files for template ${id} could not be removed`,
          );
        }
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

    const definition =
      template.renderer === 'GENERIC'
        ? GENERIC_TEMPLATE_DEFINITION
        : getTemplateDefinition(template.themeCode);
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
    return this.prisma.template.findMany({
      where: { renderer: 'GENERIC', status: TEMPLATE_STATUS.AVAILABLE },
      select: { id: true, name: true, themeCode: true, previewImageUrl: true },
      orderBy: { createdAt: 'desc' },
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
