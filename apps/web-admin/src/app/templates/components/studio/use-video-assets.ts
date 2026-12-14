'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { BLOCK_LIMITS } from '../../utils/studio-blocks';
import { friendlyPackageError, packageAssetTotalError } from '../../utils/package-assets';
import {
  POSTER_FAILED_MESSAGE,
  VIDEO_LIMIT_MESSAGE,
  capturePoster,
  nextFreeVideoOrder,
  videoSourceError,
} from '../../utils/video-poster';
import type { LocalAssetBlob, StudioAssetItem, StudioPersistence } from './use-studio-persistence';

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
  mode: 'create' | 'edit';
  templateId?: string;
  initialAssets?: StudioAssetItem[];
  persistence: Pick<
    StudioPersistence,
    'previewAssets' | 'upsertLocalAsset' | 'upsertSavedAsset' | 'setErrorMessage' | 'showToast'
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
export function useVideoAssets({ mode, templateId, initialAssets, persistence, onUnauthorized }: UseVideoAssetsOptions) {
  const { previewAssets, upsertLocalAsset, upsertSavedAsset, setErrorMessage, showToast } = persistence;
  const [uploading, setUploading] = useState(false);
  const busyRef = useRef(false);

  const videos = useMemo(() => pickVideos(previewAssets), [previewAssets]);

  // Stored videos still loading into the preview also hold their order.
  const usedVideoOrders = useMemo(() => {
    const orders = new Set(videos.map((a) => a.order));
    for (const a of initialAssets ?? []) if (a.slot === 'video') orders.add(a.order);
    return orders;
  }, [videos, initialAssets]);

  /** Validate, capture the poster and store a video; resolves to its order and poster, or null on failure. */
  const uploadVideo = useCallback(
    async (file: File): Promise<UploadedVideo | null> => {
      if (busyRef.current) return null;
      setErrorMessage(null);
      const sourceError = videoSourceError(file);
      if (sourceError) {
        setErrorMessage(sourceError);
        return null;
      }
      const order = nextFreeVideoOrder(usedVideoOrders);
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

        if (mode !== 'edit' || !templateId) {
          upsertLocalAsset('video', order, file, name);
          upsertLocalAsset('videoPoster', order, poster, pName);
          const totalWarning = packageAssetTotalError([
            ...previewAssets.filter((a) => !((a.slot === 'video' || a.slot === 'videoPoster') && a.order === order)),
            { blob: file },
            { blob: poster },
          ]);
          if (totalWarning) showToast(totalWarning, 'error');
          else showToast('Video ditambahkan. Tersimpan ke server saat template disimpan.');
          return { order, poster };
        }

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
        const res = await fetch(`/api/templates/${encodeURIComponent(templateId)}/assets`, {
          method: 'POST',
          body: form,
        });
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
          throw new Error(friendlyPackageError(data?.message, 'Upload video gagal.'));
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
        showToast('Video diunggah.');
        return { order, poster };
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Upload video gagal.');
        return null;
      } finally {
        busyRef.current = false;
        setUploading(false);
      }
    },
    [mode, templateId, usedVideoOrders, previewAssets, upsertLocalAsset, upsertSavedAsset, setErrorMessage, showToast, onUnauthorized],
  );

  return { videos, uploading, uploadVideo, full: usedVideoOrders.size >= BLOCK_LIMITS.maxVideoAssets };
}

export type VideoAssets = ReturnType<typeof useVideoAssets>;
