import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { EVENT_STATUS } from '../events/event-status';
import { isPublicInvitationExpired } from '../invitations/public-invitation-expiry';
import { MediaStorageService } from '../media/media-storage.service';
import {
  openStoredAsset,
  type StoredAssetFile,
} from '../media/stored-asset-file';
import { parseDesignAssets } from './event-design-copy';

const NOT_FOUND = 'Design asset not found';

@Injectable()
export class PublicDesignAssetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  /**
   * Opens a design file for guests: only while its event is public, and only when a
   * version that has been published uses it, so files of a draft stay private.
   */
  async open(assetId: string): Promise<StoredAssetFile> {
    const asset = await this.prisma.eventDesignAsset.findUnique({
      where: { id: assetId },
      select: {
        storageKey: true,
        mimeType: true,
        event: {
          select: {
            status: true,
            eventDate: true,
            activeUntil: true,
            designVersions: {
              where: { publishedAt: { not: null } },
              select: { assets: true },
            },
          },
        },
      },
    });
    if (
      !asset ||
      asset.event.status !== EVENT_STATUS.PUBLISHED ||
      isPublicInvitationExpired(
        asset.event.eventDate,
        new Date(),
        asset.event.activeUntil,
      ) ||
      !asset.event.designVersions.some((version) =>
        parseDesignAssets(version.assets).some(
          (ref) => ref.assetId === assetId,
        ),
      )
    ) {
      throw new NotFoundException(NOT_FOUND);
    }
    return openStoredAsset(this.storage, asset, NOT_FOUND);
  }
}
