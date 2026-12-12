'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { nextFreeImageOrder } from '../../utils/studio-blocks';
import type { LocalAssetBlob, StudioAssetItem, StudioPersistence } from './use-studio-persistence';

export const IMAGE_UPLOAD_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const IMAGE_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TOO_BIG_MESSAGE = 'Foto maksimal 5 MB (PNG, JPG, WebP)';
export const IMAGE_LIMIT_MESSAGE = 'Maksimal 24 foto';

export interface StudioImageAsset {
  slot: 'image' | 'ornament';
  order: number;
  blob: Blob;
  name?: string;
}

/** Client-side check of an image upload; returns the error message or null. */
export function imageUploadError(file: { type: string; size: number }): string | null {
  if (!(IMAGE_UPLOAD_TYPES as readonly string[]).includes(file.type)) return IMAGE_TOO_BIG_MESSAGE;
  if (file.size > IMAGE_UPLOAD_MAX_BYTES) return IMAGE_TOO_BIG_MESSAGE;
  return null;
}

interface UseImageAssetsOptions {
  mode: 'create' | 'edit';
  templateId?: string;
  initialAssets?: StudioAssetItem[];
  persistence: Pick<
    StudioPersistence,
    'previewAssets' | 'upsertLocalAsset' | 'upsertSavedAsset' | 'setErrorMessage' | 'showToast'
  >;
  onUnauthorized: () => void;
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

function pick(assets: LocalAssetBlob[], slot: 'image' | 'ornament'): StudioImageAsset[] {
  return assets
    .filter((a) => a.slot === slot)
    .map((a) => ({ slot, order: a.order, blob: a.blob, name: a.name }))
    .sort(byOrder);
}

/**
 * Template `image` and `ornament` assets for the Aset panel and the Latar picker.
 * Edit mode uploads a photo right away (slot `image`); create mode keeps the blob locally,
 * the preview gets it through `assets`, and the package save uploads it.
 */
export function useImageAssets({ mode, templateId, initialAssets, persistence, onUnauthorized }: UseImageAssetsOptions) {
  const { previewAssets, upsertLocalAsset, upsertSavedAsset, setErrorMessage, showToast } = persistence;
  const [uploading, setUploading] = useState(false);
  const busyRef = useRef(false);

  const images = useMemo(() => pick(previewAssets, 'image'), [previewAssets]);
  const ornaments = useMemo(() => pick(previewAssets, 'ornament'), [previewAssets]);

  // Stored assets still loading into the preview also hold their order.
  const usedImageOrders = useMemo(() => {
    const orders = new Set(images.map((a) => a.order));
    for (const a of initialAssets ?? []) if (a.slot === 'image') orders.add(a.order);
    return [...orders];
  }, [images, initialAssets]);

  /** Validate and store a photo; resolves to its `image` order, or null on failure. */
  const uploadImage = useCallback(
    async (file: File): Promise<number | null> => {
      if (busyRef.current) return null;
      setErrorMessage(null);
      const invalid = imageUploadError(file);
      if (invalid) {
        setErrorMessage(invalid);
        return null;
      }
      const order = nextFreeImageOrder(usedImageOrders);
      if (order === null) {
        setErrorMessage(IMAGE_LIMIT_MESSAGE);
        return null;
      }

      if (mode !== 'edit' || !templateId) {
        upsertLocalAsset('image', order, file, file.name);
        showToast('Foto ditambahkan. Tersimpan ke server saat template disimpan.');
        return order;
      }

      busyRef.current = true;
      setUploading(true);
      try {
        const form = new FormData();
        form.append('asset_0', file, file.name || `image_${order}`);
        form.append('assets', JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order }]));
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
        if (!res.ok) throw new Error(data?.message || 'Upload foto gagal.');
        const stored = data?.assets?.find((a) => a.slot === 'image' && a.order === order);
        if (stored) {
          upsertSavedAsset({ id: stored.id, slot: 'image', order, blob: file, name: file.name });
        } else {
          // Response without the asset list: keep it dirty so the next save uploads it again.
          upsertLocalAsset('image', order, file, file.name);
        }
        showToast('Foto diunggah.');
        return order;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Upload foto gagal.');
        return null;
      } finally {
        busyRef.current = false;
        setUploading(false);
      }
    },
    [mode, templateId, usedImageOrders, upsertLocalAsset, upsertSavedAsset, setErrorMessage, showToast, onUnauthorized],
  );

  return { images, ornaments, uploading, uploadImage };
}

export type ImageAssets = ReturnType<typeof useImageAssets>;
