'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BLOCK_LIMITS } from '../../utils/studio-blocks';
import { friendlyPackageError } from '../../utils/package-assets';
import { AssetUploadError, AssetUploadUnauthorizedError, stageAssets } from '../../utils/asset-upload';
import {
  POSTER_FAILED_MESSAGE,
  VIDEO_BUSY_MESSAGE,
  VIDEO_LIMIT_MESSAGE,
  VideoUploadError,
  capturePoster,
  nextFreeVideoOrder,
  takenVideoOrders,
  videoSourceError,
  videoTotalError,
  videoUploadErrorMessage,
} from '../../utils/video-poster';
import type { StudioEndpoints } from '../../utils/studio-target';
import type { LocalAssetBlob, StudioAssetItem } from './use-studio-assets';
import type { StudioPersistence } from './use-studio-persistence';

export interface StudioVideoAsset {
  order: number;
  blob: Blob;
  /** First-frame poster (`videoPoster` at the same order); missing only while it still loads. */
  poster?: Blob;
  name?: string;
}

/** A stored video: its order and the poster captured for it. */
export interface UploadedVideo {
  order: number;
  poster: Blob;
}

interface UseVideoAssetsOptions {
  endpoints: StudioEndpoints;
  initialAssets?: StudioAssetItem[];
  persistence: Pick<
    StudioPersistence,
    'previewAssets' | 'upsertLocalAsset' | 'upsertSavedAsset' | 'removeLocalAsset' | 'setErrorMessage' | 'showToast'
  >;
  onUnauthorized: () => void;
}

function pickVideos(assets: LocalAssetBlob[]): StudioVideoAsset[] {
  return assets
    .filter((a) => a.slot === 'video')
    .map((a) => ({
      order: a.order,
      blob: a.blob,
      name: a.name,
      poster: assets.find((p) => p.slot === 'videoPoster' && p.order === a.order)?.blob,
    }))
    .sort((a, b) => a.order - b.order);
}

function posterName(name: string, type: string): string {
  const base = name.replace(/\.[^./\\]*$/, '') || 'video';
  return `${base}-sampul.${type === 'image/webp' ? 'webp' : 'jpg'}`;
}

/**
 * Template `video` assets (orders 0..2) with their `videoPoster`, twin of useImageAssets.
 * Every video gets a poster captured from its first frame; the upload stops when that fails,
 * because the package export pairs posters with videos by position. Edit mode uploads the
 * video and its poster right away in one request; create mode keeps both locally until save.
 */
export function useVideoAssets({ endpoints, initialAssets, persistence, onUnauthorized }: UseVideoAssetsOptions) {
  const { previewAssets, upsertLocalAsset, upsertSavedAsset, removeLocalAsset, setErrorMessage, showToast } = persistence;
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const busyRef = useRef(false);
  const claimedOrdersRef = useRef<Set<number>>(new Set());

  const videos = useMemo(() => pickVideos(previewAssets), [previewAssets]);

  // Stored videos still loading into the preview also hold their order.
  const [removedOrders, setRemovedOrders] = useState<ReadonlySet<number>>(() => new Set());
  const usedVideoOrders = useMemo(
    () => takenVideoOrders(videos.map((a) => a.order), initialAssets, removedOrders),
    [videos, initialAssets, removedOrders],
  );

  // A claimed order is released once the preview shows that video; removing it later frees it.
  useEffect(() => {
    for (const order of [...claimedOrdersRef.current]) {
      if (videos.some((v) => v.order === order)) claimedOrdersRef.current.delete(order);
    }
  }, [videos]);

  /** Validate, capture the poster and store a video; resolves to its order and poster, or null on failure. */
  const uploadVideo = useCallback(
    async (file: File): Promise<UploadedVideo | null> => {
      if (busyRef.current) {
        setErrorMessage(VIDEO_BUSY_MESSAGE);
        return null;
      }
      setErrorMessage(null);
      const sourceError = videoSourceError(file);
      if (sourceError) {
        setErrorMessage(sourceError);
        return null;
      }
      // Orders taken by uploads this render hasn't seen yet count too (a second call made
      // before React re-renders would otherwise reuse the same order and replace the first).
      const order = nextFreeVideoOrder(new Set([...usedVideoOrders, ...claimedOrdersRef.current]));
      if (order === null) {
        setErrorMessage(VIDEO_LIMIT_MESSAGE);
        return null;
      }
      busyRef.current = true;
      setUploading(true);
      try {
        let poster: Blob;
        try {
          poster = (await capturePoster(file)).poster;
        } catch {
          setErrorMessage(POSTER_FAILED_MESSAGE);
          return null;
        }
        const name = file.name || `video_${order}.${file.type === 'video/webm' ? 'webm' : 'mp4'}`;
        const pName = posterName(name, poster.type);

        // Refuse before storing anything; the server applies the same total in edit mode.
        const totalError = videoTotalError(previewAssets, order, file, poster);
        if (totalError) {
          setErrorMessage(totalError);
          return null;
        }

        const uploadUrl = endpoints.assets;
        if (!uploadUrl) {
          upsertLocalAsset('video', order, file, name);
          upsertLocalAsset('videoPoster', order, poster, pName);
          claimedOrdersRef.current.add(order);
          showToast('Video ditambahkan. Tersimpan ke server saat template disimpan.');
          return { order, poster };
        }

        let res: Response;
        try {
          const staged = await stageAssets(
            [
              { fieldName: 'asset_0', slot: 'video', order, blob: file, name },
              { fieldName: 'asset_1', slot: 'videoPoster', order, blob: poster, name: pName },
            ],
            {
              endpoints,
              onByteProgress: (pct) => setUploadPercent(pct),
            },
          );
          if (staged.mode === 'blob') {
            res = await fetch(uploadUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ assets: JSON.stringify(staged.refs) }),
            });
          } else {
            const form = new FormData();
            form.append('asset_0', file, name);
            form.append('asset_1', poster, pName);
            form.append(
              'assets',
              JSON.stringify([
                { fieldName: 'asset_0', slot: 'video', order },
                { fieldName: 'asset_1', slot: 'videoPoster', order },
              ]),
            );
            res = await fetch(uploadUrl, {
              method: 'POST',
              body: form,
            });
          }
        } catch (stageErr) {
          if (stageErr instanceof AssetUploadUnauthorizedError) {
            onUnauthorized();
            return null;
          }
          if (stageErr instanceof AssetUploadError) {
            throw new VideoUploadError(stageErr.message);
          }
          throw stageErr;
        }
        if (res.status === 401) {
          onUnauthorized();
          return null;
        }
        const data = (await res.json().catch(() => null)) as {
          message?: string;
          assets?: Array<{ id: string; slot: string; order: number }>;
        } | null;
        if (!res.ok) {
          console.error('[studio] video upload failed', data?.message);
          throw new VideoUploadError(friendlyPackageError(data?.message, 'Upload video gagal.'));
        }
        const storedVideo = data?.assets?.find((a) => a.slot === 'video' && a.order === order);
        const storedPoster = data?.assets?.find((a) => a.slot === 'videoPoster' && a.order === order);
        if (storedVideo && storedPoster) {
          upsertSavedAsset({ id: storedVideo.id, slot: 'video', order, blob: file, name });
          upsertSavedAsset({ id: storedPoster.id, slot: 'videoPoster', order, blob: poster, name: pName });
        } else {
          // Response without the asset list: keep both dirty so the next save uploads them again.
          upsertLocalAsset('video', order, file, name);
          upsertLocalAsset('videoPoster', order, poster, pName);
        }
        claimedOrdersRef.current.add(order);
        showToast('Video diunggah.');
        return { order, poster };
      } catch (err) {
        setErrorMessage(videoUploadErrorMessage(err));
        return null;
      } finally {
        busyRef.current = false;
        setUploading(false);
        setUploadPercent(null);
      }
    },
    [endpoints, usedVideoOrders, previewAssets, upsertLocalAsset, upsertSavedAsset, setErrorMessage, showToast, onUnauthorized],
  );

  /**
   * Removes a video and its poster. A video still played by an element or a section background
   * is refused (the caller passes `inUse`). In edit mode the stored copy is deleted on the
   * server right away, like edit-mode uploads are stored right away.
   */
  const removeVideo = useCallback(
    (order: number, inUse: boolean): boolean => {
      if (busyRef.current) {
        setErrorMessage(VIDEO_BUSY_MESSAGE);
        return false;
      }
      if (inUse) {
        setErrorMessage('Video ini masih dipakai elemen video atau latar bagian. Hapus atau ganti pemakaiannya dulu.');
        return false;
      }
      removeLocalAsset('video', order);
      removeLocalAsset('videoPoster', order);
      claimedOrdersRef.current.delete(order);
      setRemovedOrders((prev) => new Set(prev).add(order));
      showToast('Video dihapus.');
      return true;
    },
    [removeLocalAsset, setErrorMessage, showToast],
  );

  return { videos, uploading, uploadPercent, uploadVideo, removeVideo, full: usedVideoOrders.size >= BLOCK_LIMITS.maxVideoAssets };
}

export type VideoAssets = ReturnType<typeof useVideoAssets>;
