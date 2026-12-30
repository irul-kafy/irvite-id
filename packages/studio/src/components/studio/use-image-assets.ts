'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { nextFreeImageOrder, nextFreeOrnamentOrder } from '../../utils/studio-blocks';
import { compressImageForUpload } from '../../utils/image-compression';
import { convertHeicToJpeg, isHeicFile } from '../../utils/heic';
import { friendlyPackageError, packageAssetTotalError } from '../../utils/package-assets';
import { AssetUploadUnauthorizedError, stageAssets } from '../../utils/asset-upload';
import { userFacingError } from '../../utils/user-facing-error';
import type { StudioEndpoints } from '../../utils/studio-target';
import type { LocalAssetBlob, StudioAssetItem } from './use-studio-assets';
import type { StudioPersistence } from './use-studio-persistence';

export const IMAGE_UPLOAD_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const IMAGE_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_STILL_TOO_BIG_MESSAGE = 'Foto masih lebih dari 5 MB setelah dikompres. Pilih foto yang lebih kecil.';
export const IMAGE_UNSUPPORTED_MESSAGE = 'Format foto tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.';
export const HEIC_FAILED_MESSAGE = 'Foto HEIC gagal diproses. Ubah ke JPG lalu unggah lagi.';
export const IMAGE_SOURCE_TOO_BIG_MESSAGE = 'Foto maksimal 25 MB.';
export const IMAGE_LIMIT_MESSAGE = 'Maksimal 24 foto';
export const ORNAMENT_LIMIT_MESSAGE = 'Maksimal 8 hiasan';
/** Raw files above this are not decoded for compression. */
export const IMAGE_SOURCE_MAX_BYTES = 25 * 1024 * 1024;

/** File name matching the (possibly re-encoded) blob type. */
export function nameForBlob(name: string, type: string): string {
  const ext = ({ 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' } as Record<string, string>)[type];
  if (!ext) return name;
  const base = name.replace(/\.[^./\\]*$/, '') || 'foto';
  return `${base}.${ext}`;
}

export interface StudioImageAsset {
  slot: 'image' | 'ornament';
  order: number;
  blob: Blob;
  name?: string;
}

/** Check of the final (compressed) photo against the 5 MB result limit; returns the error message or null. */
export function compressedImageError(blob: { size: number }): string | null {
  return blob.size > IMAGE_UPLOAD_MAX_BYTES ? IMAGE_STILL_TOO_BIG_MESSAGE : null;
}

/** Check of the picked file before any conversion/compression; returns the error message or null. */
export function imageSourceError(file: { name: string; type: string; size: number }): string | null {
  if (!isHeicFile(file) && !(IMAGE_UPLOAD_TYPES as readonly string[]).includes(file.type)) {
    return IMAGE_UNSUPPORTED_MESSAGE;
  }
  if (file.size > IMAGE_SOURCE_MAX_BYTES) return IMAGE_SOURCE_TOO_BIG_MESSAGE;
  return null;
}

interface UseImageAssetsOptions {
  endpoints: StudioEndpoints;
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
 * The design's `image` and `ornament` assets for the Aset panel and the Latar picker.
 * Edit mode uploads a photo right away (slot `image`); create mode keeps the blob locally,
 * the preview gets it through `assets`, and the package save uploads it.
 */
export function useImageAssets({ endpoints, initialAssets, persistence, onUnauthorized }: UseImageAssetsOptions) {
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

  const usedOrnamentOrders = useMemo(() => {
    const orders = new Set(ornaments.map((a) => a.order));
    for (const a of initialAssets ?? []) if (a.slot === 'ornament') orders.add(a.order);
    return [...orders];
  }, [ornaments, initialAssets]);

  /** Validate and store a photo or custom ornament; resolves to its order, or null on failure. */
  const uploadSlot = useCallback(
    async (slot: 'image' | 'ornament', file: File): Promise<number | null> => {
      if (busyRef.current) return null;
      const isOrnament = slot === 'ornament';
      const label = isOrnament ? 'Hiasan' : 'Foto';
      const failLabel = isOrnament ? 'Upload hiasan gagal.' : 'Upload foto gagal.';
      setErrorMessage(null);
      // Type and 25 MB source limit first; the 5 MB limit is checked after compression.
      const sourceError = imageSourceError(file);
      if (sourceError) {
        setErrorMessage(sourceError);
        return null;
      }
      const order = isOrnament
        ? nextFreeOrnamentOrder(usedOrnamentOrders)
        : nextFreeImageOrder(usedImageOrders);
      if (order === null) {
        setErrorMessage(isOrnament ? ORNAMENT_LIMIT_MESSAGE : IMAGE_LIMIT_MESSAGE);
        return null;
      }
      // Busy from here on: compression is async, so a second pick must not take the same order.
      busyRef.current = true;
      setUploading(true);
      try {
        let source: File = file;
        if (isHeicFile(file)) {
          try {
            const jpeg = await convertHeicToJpeg(file);
            source = new File([jpeg], nameForBlob(file.name || `${slot}_${order}`, 'image/jpeg'), { type: 'image/jpeg' });
          } catch {
            setErrorMessage(HEIC_FAILED_MESSAGE);
            return null;
          }
        }
        const blob = await compressImageForUpload(source);
        const invalid = compressedImageError(blob);
        if (invalid) {
          setErrorMessage(invalid);
          return null;
        }
        const name = nameForBlob(source.name || `${slot}_${order}`, blob.type);

        const uploadUrl = endpoints.assets;
        if (!uploadUrl) {
          upsertLocalAsset(slot, order, blob, name);
          const totalWarning = packageAssetTotalError([
            ...previewAssets.filter((a) => !(a.slot === slot && a.order === order)),
            { blob },
          ]);
          if (totalWarning) showToast(totalWarning, 'error');
          else showToast(`${label} ditambahkan. Tersimpan ke server saat template disimpan.`);
          return order;
        }

        const staged = await stageAssets(
          [{ fieldName: 'asset_0', slot, order, blob, name }],
          { endpoints },
        );
        let res: Response;
        if (staged.mode === 'blob') {
          res = await fetch(uploadUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assets: JSON.stringify(staged.refs) }),
          });
        } else {
          const form = new FormData();
          form.append('asset_0', blob, name);
          form.append('assets', JSON.stringify([{ fieldName: 'asset_0', slot, order }]));
          res = await fetch(uploadUrl, {
            method: 'POST',
            body: form,
          });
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
          console.error(`[studio] ${slot} upload failed`, data?.message);
          throw new Error(friendlyPackageError(data?.message, failLabel));
        }
        const stored = data?.assets?.find((a) => a.slot === slot && a.order === order);
        if (stored) {
          upsertSavedAsset({ id: stored.id, slot, order, blob, name });
        } else {
          // Response without the asset list: keep it dirty so the next save uploads it again.
          upsertLocalAsset(slot, order, blob, name);
        }
        showToast(`${label} diunggah.`);
        return order;
      } catch (err) {
        if (err instanceof AssetUploadUnauthorizedError) {
          onUnauthorized();
          return null;
        }
        setErrorMessage(userFacingError(err, failLabel));
        return null;
      } finally {
        busyRef.current = false;
        setUploading(false);
      }
    },
    [endpoints, usedImageOrders, usedOrnamentOrders, previewAssets, upsertLocalAsset, upsertSavedAsset, setErrorMessage, showToast, onUnauthorized],
  );

  const uploadImage = useCallback((file: File) => uploadSlot('image', file), [uploadSlot]);
  const uploadOrnament = useCallback((file: File) => uploadSlot('ornament', file), [uploadSlot]);

  return { images, ornaments, uploading, uploadImage, uploadOrnament };
}

export type ImageAssets = ReturnType<typeof useImageAssets>;
