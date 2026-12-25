import { isDeepStrictEqual } from 'util';
import type { DesignLock } from './design-access';
import { parseDesignAssets, type DesignAssetRef } from './event-design-copy';

export interface DesignAssetView {
  id: string;
  slot: string;
  order: number;
  mimeType: string;
}

export interface DesignVersionView {
  id: string;
  versionNo: number;
  updatedAt: string;
  publishedAt: string | null;
  config: unknown;
  assets: DesignAssetView[];
}

export interface EventDesignView {
  eventStatus: string;
  /** Null when the design can be edited. */
  lock: DesignLock | null;
  origin: { templateId: string | null; templateName: string | null };
  published: DesignVersionView | null;
  draft: (DesignVersionView & { changed: boolean }) | null;
  /** What guests see while an older event has no design of its own yet. */
  legacy: { config: unknown; assets: DesignAssetView[] } | null;
}

export interface DesignContent {
  config: unknown;
  assets: readonly DesignAssetRef[];
}

const byPosition = (
  a: { slot: string; order: number },
  b: { slot: string; order: number },
) => a.slot.localeCompare(b.slot) || a.order - b.order;

export function sameAssets(
  a: readonly DesignAssetRef[],
  b: readonly DesignAssetRef[],
): boolean {
  return isDeepStrictEqual([...a].sort(byPosition), [...b].sort(byPosition));
}

/** Same content; the order of JSON keys and of the asset list means nothing. */
export function sameDesign(a: DesignContent, b: DesignContent): boolean {
  return (
    sameAssets(a.assets, b.assets) && isDeepStrictEqual(a.config, b.config)
  );
}

export function versionView(
  version: {
    id: string;
    versionNo: number;
    updatedAt: Date;
    publishedAt: Date | null;
    config: unknown;
    assets: unknown;
  },
  files: ReadonlyArray<{ id: string; mimeType: string }>,
): DesignVersionView {
  const mimeTypes = new Map(files.map((file) => [file.id, file.mimeType]));
  return {
    id: version.id,
    versionNo: version.versionNo,
    updatedAt: version.updatedAt.toISOString(),
    publishedAt: version.publishedAt?.toISOString() ?? null,
    config: version.config,
    assets: parseDesignAssets(version.assets)
      .flatMap(({ slot, order, assetId }) => {
        const mimeType = mimeTypes.get(assetId);
        return mimeType ? [{ id: assetId, slot, order, mimeType }] : [];
      })
      .sort(byPosition),
  };
}
