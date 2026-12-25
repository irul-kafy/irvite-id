import { Injectable, NotFoundException } from '@nestjs/common';
import { TemplateVersionStatus } from 'database';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { PrismaService } from '../database/prisma.service';
import { MediaStorageService } from '../media/media-storage.service';
import {
  openStoredAsset,
  type StoredAssetFile,
} from '../media/stored-asset-file';
import { resolveTemplateDefinition } from '../templates/definitions';
import {
  designLock,
  findAccessibleEvent,
  type DesignEvent,
} from './design-access';
import {
  sameDesign,
  versionView,
  type DesignSourceView,
  type EventDesignView,
} from './design-view';
import { parseDesignAssets } from './event-design-copy';
import { contentTemplateOf } from './own-design';

const ASSET_NOT_FOUND = 'Design asset not found';

export interface DesignHistoryItem {
  id: string;
  versionNo: number;
  status: TemplateVersionStatus;
  publishedAt: string | null;
  createdBy: string | null;
}

/** Read side of an event's own design. Nothing here writes. */
@Injectable()
export class EventDesignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  async getDesign(
    eventId: string,
    user: AuthenticatedUser,
  ): Promise<EventDesignView> {
    const event = await findAccessibleEvent(this.prisma, eventId, user);
    const [versions, files] = await Promise.all([
      this.prisma.eventDesignVersion.findMany({
        where: {
          eventId,
          status: {
            in: [TemplateVersionStatus.PUBLISHED, TemplateVersionStatus.DRAFT],
          },
        },
        orderBy: { versionNo: 'desc' },
      }),
      this.prisma.eventDesignAsset.findMany({
        where: { eventId },
        select: { id: true, mimeType: true },
      }),
    ]);
    const live = versions.find(
      (v) => v.status === TemplateVersionStatus.PUBLISHED,
    );
    const draft = versions.find(
      (v) => v.status === TemplateVersionStatus.DRAFT,
    );
    const originId = (draft ?? live)?.originVersionId;
    const [originVersion, templateNames] = await Promise.all([
      originId
        ? this.prisma.eventDesignVersion.findFirst({
            where: { id: originId, eventId },
          })
        : null,
      this.templateNames(event, [
        live?.sourceTemplateId,
        draft?.sourceTemplateId,
      ]),
    ]);
    const source = (
      templateId: string | null,
      empty: 'blank' | 'none',
    ): DesignSourceView => ({
      kind: templateId ? 'template' : empty,
      templateId,
      templateName: (templateId && templateNames.get(templateId)) || null,
    });
    const content = (version: { config: unknown; assets: unknown }) => ({
      config: version.config,
      assets: parseDesignAssets(version.assets),
    });
    return {
      eventStatus: event.status,
      lock: designLock(event),
      origin: live
        ? source(live.sourceTemplateId, 'blank')
        : source(event.templateId, 'none'),
      published: live ? versionView(live, files) : null,
      draft: draft
        ? {
            ...versionView(draft, files),
            changed: !live || !sameDesign(content(draft), content(live)),
            source: source(draft.sourceTemplateId, 'blank'),
          }
        : null,
      originDesign: originVersion
        ? {
            config: originVersion.config,
            assets: versionView(originVersion, files).assets,
          }
        : null,
      legacy: live ? null : await this.legacyDesign(event),
    };
  }

  private async templateNames(
    event: DesignEvent,
    ids: Array<string | null | undefined>,
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    if (event.templateId && event.template) {
      names.set(event.templateId, event.template.name);
    }
    const others = ids.flatMap((id) => (id && !names.has(id) ? [id] : []));
    if (others.length > 0) {
      const templates = await this.prisma.template.findMany({
        where: { id: { in: others } },
        select: { id: true, name: true },
      });
      for (const { id, name } of templates) names.set(id, name);
    }
    return names;
  }

  /** The content fields and photo slots of an event, also of one without a template. */
  async getDefinition(eventId: string, user: AuthenticatedUser) {
    const event = await findAccessibleEvent(this.prisma, eventId, user);
    const definition = resolveTemplateDefinition(
      await contentTemplateOf(this.prisma, event),
    );
    if (!definition) {
      throw new NotFoundException('Acara ini belum punya desain.');
    }
    const { themeCode, schemaVersion, contentFields, mediaSlots } = definition;
    return {
      templateId: event.templateId,
      themeCode,
      schemaVersion,
      contentFields,
      mediaSlots,
    };
  }

  /** Same choice as the guest page: the pinned version, else the template's config. */
  private async legacyDesign(
    event: DesignEvent,
  ): Promise<EventDesignView['legacy']> {
    if (!event.templateId || event.template?.renderer !== 'GENERIC') {
      return null;
    }
    const [template, pinned, files] = await Promise.all([
      this.prisma.template.findUnique({
        where: { id: event.templateId },
        select: { config: true },
      }),
      event.templateVersionId
        ? this.prisma.templateVersion.findUnique({
            where: { id: event.templateVersionId },
            select: { config: true },
          })
        : null,
      this.prisma.templateAsset.findMany({
        where: { templateId: event.templateId },
        select: { id: true, slot: true, order: true, mimeType: true },
        orderBy: [{ slot: 'asc' }, { order: 'asc' }],
      }),
    ]);
    return {
      config: pinned?.config ?? template?.config ?? null,
      assets: files
        .filter((file) => file.slot !== 'thumbnail')
        .map(({ id, slot, order, mimeType }) => ({
          id,
          slot,
          order,
          mimeType,
        })),
    };
  }

  async listVersions(
    eventId: string,
    user: AuthenticatedUser,
  ): Promise<DesignHistoryItem[]> {
    await findAccessibleEvent(this.prisma, eventId, user);
    const versions = await this.prisma.eventDesignVersion.findMany({
      where: { eventId, publishedAt: { not: null } },
      orderBy: { versionNo: 'desc' },
      select: {
        id: true,
        versionNo: true,
        status: true,
        publishedAt: true,
        createdBy: true,
      },
    });
    return versions
      .map(({ id, versionNo, status, publishedAt, createdBy }) => ({
        id,
        versionNo,
        status,
        publishedAt: publishedAt?.toISOString() ?? null,
        createdBy,
      }))
      .sort((a, b) => b.versionNo - a.versionNo);
  }

  async openAsset(
    eventId: string,
    assetId: string,
    user: AuthenticatedUser,
  ): Promise<StoredAssetFile> {
    await findAccessibleEvent(this.prisma, eventId, user);
    const asset = await this.prisma.eventDesignAsset.findFirst({
      where: { id: assetId, eventId },
      select: { storageKey: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException(ASSET_NOT_FOUND);
    return openStoredAsset(this.storage, asset, ASSET_NOT_FOUND);
  }
}
