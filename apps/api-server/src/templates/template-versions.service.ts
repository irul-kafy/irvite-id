import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, Role, TemplateVersionStatus } from 'database';
import { PrismaService } from '../database/prisma.service';
import {
  ActivityLogsService,
  type RecordActivityLogParams,
} from '../activity-logs/activity-logs.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { validateTemplateConfig } from './utils/config-validator';
import { assertBlocksAllowed } from './utils/studio-feature-flag';
import type { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { TemplateConfigDto } from './dto/template-config.dto';
import type {
  CreateDraftVersionDto,
  PublishTemplateVersionDto,
  RollbackTemplateVersionDto,
  SaveDraftVersionDto,
} from './dto/template-version.dto';
import { lockTemplateRow } from '../event-designs/event-design-copy';

/** Autosave coalescing window for the draft-save activity-log row. */
const DRAFT_SAVE_LOG_WINDOW_MS = 10 * 60 * 1000;

@Injectable()
export class TemplateVersionsService {
  private readonly logger = new Logger(TemplateVersionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly activityLogs?: ActivityLogsService,
  ) {}

  private async recordActivitySafely(
    params: RecordActivityLogParams,
  ): Promise<void> {
    if (!this.activityLogs) {
      return;
    }
    try {
      await this.activityLogs.record(params);
    } catch (error: unknown) {
      this.logger.warn(
        `Failed to record activity log '${params.action}' on ${params.entityType}:${params.entityId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private getActorId(actor?: AuthenticatedUser): string | null {
    if (!actor) return null;
    return actor.id || null;
  }

  private assertStoredConfigValid(rawConfig: Prisma.JsonValue) {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
      throw new BadRequestException('Konfigurasi versi template tidak valid.');
    }
    assertBlocksAllowed(rawConfig as unknown as TemplateConfigDto);
    validateTemplateConfig(rawConfig as unknown as TemplateConfigDto);
  }

  private async ensureTemplateExists(templateId: string) {
    const template = await this.prisma.template.findUnique({
      where: { id: templateId },
      select: { id: true, name: true, config: true },
    });
    if (!template) {
      throw new NotFoundException(`Template '${templateId}' not found`);
    }
    return template;
  }

  async listVersions(templateId: string, query: PaginationQueryDto = {}) {
    await this.ensureTemplateExists(templateId);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.prisma.templateVersion.findMany({
        where: { templateId },
        skip,
        take: limit,
        orderBy: { versionNo: 'desc' },
        select: {
          id: true,
          templateId: true,
          versionNo: true,
          status: true,
          createdBy: true,
          createdAt: true,
          updatedAt: true,
          publishedAt: true,
          changelog: true,
        },
      }),
      this.prisma.templateVersion.count({
        where: { templateId },
      }),
    ]);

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

  async getVersion(templateId: string, versionId: string) {
    const version = await this.prisma.templateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) {
      throw new NotFoundException(`Template version '${versionId}' not found`);
    }
    return version;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return true;
    }
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }

  /**
   * 409 with the same code as a stale PATCH, so the studio treats "another tab already started a
   * draft" exactly like a version conflict (stop autosave, ask for a reload) instead of starting a
   * second draft that would hide the first one's work.
   */
  private async assertNoCurrentDraft(
    templateId: string,
    publishedVersionNo: number,
  ): Promise<void> {
    const currentDrafts = await this.prisma.templateVersion.count({
      where: {
        templateId,
        status: TemplateVersionStatus.DRAFT,
        versionNo: { gt: publishedVersionNo },
      },
    });
    if (currentDrafts > 0) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message:
          'Draf template ini sudah dibuat dari sesi lain. Silakan muat ulang versi terbaru.',
      });
    }
  }

  async createDraftFromPublished(
    templateId: string,
    dto: CreateDraftVersionDto,
    actor?: AuthenticatedUser,
  ) {
    const template = await this.ensureTemplateExists(templateId);
    const latestPublished = await this.prisma.templateVersion.findFirst({
      where: { templateId, status: TemplateVersionStatus.PUBLISHED },
      orderBy: { versionNo: 'desc' },
    });

    const baseConfig =
      latestPublished?.config ?? template.config ?? { version: 1 };

    const maxRetries = 3;
    let created: Awaited<
      ReturnType<typeof this.prisma.templateVersion.create>
    > | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const maxVersionAgg = await this.prisma.templateVersion.aggregate({
        where: { templateId },
        _max: { versionNo: true },
      });
      const nextVersionNo = (maxVersionAgg._max.versionNo ?? 0) + 1;

      // One current draft per template (the studio edits the latest DRAFT newer than the latest
      // PUBLISHED one; an older draft is stale and ignored). Checked after reading the max version
      // and on every retry: a draft committed by a concurrent request either is visible here, or was
      // inserted after our max read and so took the same versionNo, which makes our insert fail
      // with P2002; the retry then sees it and answers 409.
      await this.assertNoCurrentDraft(templateId, latestPublished?.versionNo ?? 0);

      try {
        created = await this.prisma.templateVersion.create({
          data: {
            templateId,
            versionNo: nextVersionNo,
            status: TemplateVersionStatus.DRAFT,
            config: baseConfig as Prisma.InputJsonValue,
            createdBy: this.getActorId(actor),
            changelog:
              dto?.changelog?.trim() ||
              (latestPublished
                ? `Draft created from v${latestPublished.versionNo}`
                : 'Initial draft'),
          },
        });
        break;
      } catch (error: unknown) {
        if (this.isUniqueConstraintError(error)) {
          if (attempt < maxRetries) {
            continue;
          }
          throw new ConflictException({
            code: 'VERSION_NUMBER_CONFLICT',
            message:
              'Terjadi konflik pembuatan nomor versi draf secara bersamaan. Silakan coba lagi.',
          });
        }
        throw error;
      }
    }

    if (!created) {
      throw new ConflictException({
        code: 'VERSION_NUMBER_CONFLICT',
        message:
          'Terjadi konflik pembuatan nomor versi draf secara bersamaan. Silakan coba lagi.',
      });
    }

    await this.recordActivitySafely({
      actorUserId: this.getActorId(actor) ?? undefined,
      actorRole: actor?.role,
      action: 'TEMPLATE_VERSION_DRAFT_CREATE',
      entityType: 'TemplateVersion',
      entityId: created.id,
      metadata: {
        templateId,
        versionNo: created.versionNo,
        fromVersionNo: latestPublished?.versionNo ?? null,
      },
    });

    return created;
  }

  /**
   * Autosave PATCHes every few seconds; one TEMPLATE_VERSION_DRAFT_SAVE row per draft per user per
   * DRAFT_SAVE_LOG_WINDOW_MS is enough for the audit trail. A failed lookup records anyway.
   */
  private async hasRecentDraftSaveLog(
    versionId: string,
    actorUserId: string,
  ): Promise<boolean> {
    try {
      const recent = await this.prisma.activityLog.findFirst({
        where: {
          action: 'TEMPLATE_VERSION_DRAFT_SAVE',
          entityType: 'TemplateVersion',
          entityId: versionId,
          actorUserId,
          createdAt: { gte: new Date(Date.now() - DRAFT_SAVE_LOG_WINDOW_MS) },
        },
        select: { id: true },
      });
      return recent !== null;
    } catch {
      return false;
    }
  }

  async saveDraft(
    templateId: string,
    versionId: string,
    dto: SaveDraftVersionDto,
    actor?: AuthenticatedUser,
  ) {
    const expectedDate = new Date(dto.expectedUpdatedAt);
    if (!Number.isFinite(expectedDate.getTime())) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'Penanda waktu expectedUpdatedAt tidak valid.',
      });
    }

    assertBlocksAllowed(dto.config);
    validateTemplateConfig(dto.config);

    const nextUpdatedAt = new Date();
    const updateResult = await this.prisma.templateVersion.updateMany({
      where: {
        id: versionId,
        templateId,
        status: TemplateVersionStatus.DRAFT,
        updatedAt: expectedDate,
      },
      data: {
        config: dto.config as unknown as Prisma.InputJsonValue,
        updatedAt: nextUpdatedAt,
        ...(dto.changelog !== undefined
          ? { changelog: dto.changelog.trim() || null }
          : {}),
      },
    });

    if (updateResult.count === 0) {
      const existing = await this.prisma.templateVersion.findFirst({
        where: { id: versionId, templateId },
      });
      if (!existing) {
        throw new NotFoundException(
          `Template version '${versionId}' not found`,
        );
      }
      if (existing.status === TemplateVersionStatus.PUBLISHED) {
        throw new BadRequestException(
          'Versi PUBLISHED bersifat immutable dan tidak dapat diubah. Buat draf versi baru.',
        );
      }
      if (existing.status !== TemplateVersionStatus.DRAFT) {
        throw new BadRequestException(
          `Versi dengan status ${existing.status} tidak dapat diedit secara langsung.`,
        );
      }
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message:
          'Draf ini telah diperbarui dari sesi lain. Silakan muat ulang versi terbaru.',
        currentUpdatedAt: existing.updatedAt.toISOString(),
      });
    }

    const updated = await this.prisma.templateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!updated) {
      throw new NotFoundException(`Template version '${versionId}' not found`);
    }

    const actorId = this.getActorId(actor);
    const coalesce =
      dto.autosave === true &&
      actorId !== null &&
      (await this.hasRecentDraftSaveLog(updated.id, actorId));
    if (coalesce) {
      return updated;
    }

    await this.recordActivitySafely({
      actorUserId: actorId ?? undefined,
      actorRole: actor?.role,
      action: 'TEMPLATE_VERSION_DRAFT_SAVE',
      entityType: 'TemplateVersion',
      entityId: updated.id,
      metadata: {
        templateId,
        versionNo: updated.versionNo,
      },
    });

    return updated;
  }

  async submitForReview(
    templateId: string,
    versionId: string,
    actor?: AuthenticatedUser,
  ) {
    const version = await this.prisma.templateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) {
      throw new NotFoundException(`Template version '${versionId}' not found`);
    }
    if (version.status === TemplateVersionStatus.PUBLISHED) {
      throw new BadRequestException(
        'Versi PUBLISHED bersifat immutable dan tidak dapat dikirim ulang ke tinjauan.',
      );
    }
    if (version.status !== TemplateVersionStatus.DRAFT) {
      throw new BadRequestException(
        'Hanya versi berstatus DRAFT yang dapat dikirim ke tinjauan.',
      );
    }

    this.assertStoredConfigValid(version.config);

    const updated = await this.prisma.templateVersion.update({
      where: { id: version.id },
      data: {
        status: TemplateVersionStatus.IN_REVIEW,
      },
    });

    await this.recordActivitySafely({
      actorUserId: this.getActorId(actor) ?? undefined,
      actorRole: actor?.role,
      action: 'TEMPLATE_VERSION_SUBMIT_REVIEW',
      entityType: 'TemplateVersion',
      entityId: updated.id,
      metadata: {
        templateId,
        versionNo: updated.versionNo,
      },
    });

    return updated;
  }

  async publishVersion(
    templateId: string,
    versionId: string,
    dto: PublishTemplateVersionDto,
    actor?: AuthenticatedUser,
  ) {
    if (actor?.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang diizinkan menerbitkan versi template.',
      );
    }

    const version = await this.prisma.templateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) {
      throw new NotFoundException(`Template version '${versionId}' not found`);
    }
    if (version.status === TemplateVersionStatus.PUBLISHED) {
      throw new BadRequestException(
        'Versi ini sudah berstatus PUBLISHED (immutable).',
      );
    }
    if (
      version.status !== TemplateVersionStatus.DRAFT &&
      version.status !== TemplateVersionStatus.IN_REVIEW
    ) {
      throw new BadRequestException(
        `Versi berstatus ${version.status} tidak dapat diterbitkan langsung; gunakan rollback.`,
      );
    }

    this.assertStoredConfigValid(version.config);

    const now = new Date();
    const published = await this.prisma.$transaction(async (tx) => {
      // Same order as a studio order: template row first, then its versions.
      await lockTemplateRow(tx, templateId);
      await tx.templateVersion.updateMany({
        where: {
          templateId,
          status: TemplateVersionStatus.PUBLISHED,
          id: { not: version.id },
        },
        data: {
          status: TemplateVersionStatus.ARCHIVED,
        },
      });

      const promoted = await tx.templateVersion.update({
        where: { id: version.id },
        data: {
          status: TemplateVersionStatus.PUBLISHED,
          publishedAt: now,
          ...(dto?.changelog?.trim()
            ? { changelog: dto.changelog.trim() }
            : {}),
        },
      });

      await tx.template.update({
        where: { id: templateId },
        data: {
          config: version.config as Prisma.InputJsonValue,
        },
      });

      return promoted;
    });

    await this.recordActivitySafely({
      actorUserId: this.getActorId(actor) ?? undefined,
      actorRole: actor?.role,
      action: 'TEMPLATE_VERSION_PUBLISH',
      entityType: 'TemplateVersion',
      entityId: published.id,
      metadata: {
        templateId,
        versionNo: published.versionNo,
      },
    });

    return published;
  }

  async rollbackToVersion(
    templateId: string,
    targetVersionId: string,
    dto: RollbackTemplateVersionDto,
    actor?: AuthenticatedUser,
  ) {
    if (actor?.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang diizinkan melakukan rollback versi template.',
      );
    }

    const target = await this.prisma.templateVersion.findFirst({
      where: { id: targetVersionId, templateId },
    });
    if (!target) {
      throw new NotFoundException(
        `Template version '${targetVersionId}' not found`,
      );
    }
    if (
      target.status !== TemplateVersionStatus.ARCHIVED &&
      target.status !== TemplateVersionStatus.PUBLISHED
    ) {
      throw new BadRequestException(
        'Rollback hanya dapat dilakukan ke versi yang pernah diterbitkan (PUBLISHED / ARCHIVED).',
      );
    }

    this.assertStoredConfigValid(target.config);

    const now = new Date();
    const rolledBack = await this.prisma.$transaction(async (tx) => {
      // Same order as a studio order: template row first, then its versions.
      await lockTemplateRow(tx, templateId);
      const maxVersionAgg = await tx.templateVersion.aggregate({
        where: { templateId },
        _max: { versionNo: true },
      });
      const nextVersionNo = (maxVersionAgg._max.versionNo ?? 0) + 1;

      await tx.templateVersion.updateMany({
        where: {
          templateId,
          status: TemplateVersionStatus.PUBLISHED,
        },
        data: {
          status: TemplateVersionStatus.ARCHIVED,
        },
      });

      const createdNewPublished = await tx.templateVersion.create({
        data: {
          templateId,
          versionNo: nextVersionNo,
          status: TemplateVersionStatus.PUBLISHED,
          config: target.config as Prisma.InputJsonValue,
          createdBy: this.getActorId(actor),
          publishedAt: now,
          changelog:
            dto?.changelog?.trim() ||
            `Rollback to v${target.versionNo}`,
        },
      });

      await tx.template.update({
        where: { id: templateId },
        data: {
          config: target.config as Prisma.InputJsonValue,
        },
      });

      return createdNewPublished;
    });

    await this.recordActivitySafely({
      actorUserId: this.getActorId(actor) ?? undefined,
      actorRole: actor?.role,
      action: 'TEMPLATE_VERSION_ROLLBACK',
      entityType: 'TemplateVersion',
      entityId: rolledBack.id,
      metadata: {
        templateId,
        newVersionNo: rolledBack.versionNo,
        rolledBackFromVersionId: target.id,
        rolledBackFromVersionNo: target.versionNo,
      },
    });

    return rolledBack;
  }
}
