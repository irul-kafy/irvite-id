import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, Role, TemplateVersionStatus } from 'database';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { validateTemplateConfig } from './utils/config-validator';
import type { TemplateConfigDto } from './dto/template-config.dto';
import type {
  CreateDraftVersionDto,
  PublishTemplateVersionDto,
  RollbackTemplateVersionDto,
  SaveDraftVersionDto,
} from './dto/template-version.dto';

@Injectable()
export class TemplateVersionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly activityLogs?: ActivityLogsService,
  ) {}

  private getActorId(actor?: AuthenticatedUser): string | null {
    if (!actor) return null;
    return actor.id || null;
  }

  private assertStoredConfigValid(rawConfig: Prisma.JsonValue) {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
      throw new BadRequestException('Konfigurasi versi template tidak valid.');
    }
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

  async listVersions(templateId: string) {
    await this.ensureTemplateExists(templateId);
    return this.prisma.templateVersion.findMany({
      where: { templateId },
      orderBy: { versionNo: 'desc' },
    });
  }

  async createDraftFromPublished(
    templateId: string,
    dto: CreateDraftVersionDto,
    actor?: AuthenticatedUser,
  ) {
    const template = await this.ensureTemplateExists(templateId);

    const [latestPublished, maxVersionAgg] = await Promise.all([
      this.prisma.templateVersion.findFirst({
        where: { templateId, status: TemplateVersionStatus.PUBLISHED },
        orderBy: { versionNo: 'desc' },
      }),
      this.prisma.templateVersion.aggregate({
        where: { templateId },
        _max: { versionNo: true },
      }),
    ]);

    const nextVersionNo = (maxVersionAgg._max.versionNo ?? 0) + 1;
    const baseConfig =
      latestPublished?.config ?? template.config ?? { version: 1 };

    const created = await this.prisma.templateVersion.create({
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

    void this.activityLogs?.record({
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

  async saveDraft(
    templateId: string,
    versionId: string,
    dto: SaveDraftVersionDto,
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
        'Versi PUBLISHED bersifat immutable dan tidak dapat diubah. Buat draf versi baru.',
      );
    }
    if (version.status !== TemplateVersionStatus.DRAFT) {
      throw new BadRequestException(
        `Versi dengan status ${version.status} tidak dapat diedit secara langsung.`,
      );
    }

    const expectedMs = new Date(dto.expectedUpdatedAt).getTime();
    const actualMs = version.updatedAt.getTime();
    if (!Number.isFinite(expectedMs) || expectedMs !== actualMs) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message:
          'Draf ini telah diperbarui dari sesi lain. Silakan muat ulang versi terbaru.',
        currentUpdatedAt: version.updatedAt.toISOString(),
      });
    }

    validateTemplateConfig(dto.config);

    const updated = await this.prisma.templateVersion.update({
      where: { id: version.id },
      data: {
        config: dto.config as unknown as Prisma.InputJsonValue,
        ...(dto.changelog !== undefined
          ? { changelog: dto.changelog.trim() || null }
          : {}),
      },
    });

    void this.activityLogs?.record({
      actorUserId: this.getActorId(actor) ?? undefined,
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

    void this.activityLogs?.record({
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

    void this.activityLogs?.record({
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

    void this.activityLogs?.record({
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
