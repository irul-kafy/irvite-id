'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { useRouter } from 'next/navigation';
import {
  buildTemplatePayload,
  deriveThemeCode,
  isEditorDirty,
  validateEditorState,
  type EditorSnapshot,
} from '../../utils/template-studio-model';
import { buildTemplatePackageFormData, parsePackageManifest } from '../../utils/template-package';
import { createPublishOutcome, withPublishStatus } from '../../utils/publish-status';
import {
  buildPackageAssetDeclarations,
  configSizeError,
  friendlyPackageError,
  remapConfigAssetOrders,
} from '../../utils/package-assets';

export type StudioAssetSlot = 'thumbnail' | 'background' | 'ornament' | 'image' | 'music';

export interface StudioAssetItem {
  id: string;
  slot: StudioAssetSlot;
  order: number;
  mimeType: string;
}

export interface LocalAssetBlob {
  id?: string;
  slot: StudioAssetSlot;
  order: number;
  blob: Blob;
  name?: string;
  dirty?: boolean;
}

export interface StudioToast {
  text: string;
  type: 'success' | 'error';
}

type AppRouter = ReturnType<typeof useRouter>;

export interface StudioPersistenceOptions {
  mode: 'create' | 'edit';
  templateId?: string;
  isSuperAdmin: boolean;
  initialThemeCode?: string;
  initialAssets?: StudioAssetItem[];
  /** Snapshot the DB currently holds (the ORIGINAL config, even when converted in the editor). */
  initialSnapshot: EditorSnapshot;
  /** Snapshot being edited. */
  snapshot: EditorSnapshot;
  router: AppRouter;
  /** Called when the template code is invalid, so the shell can reveal and focus its field. */
  onInvalidThemeCode?: () => void;
}

export async function compressImageIfNeeded(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size <= 1.5 * 1024 * 1024 || file.type === 'image/png') {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => resolve(blob && blob.size < file.size ? blob : file),
        'image/webp',
        0.86,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

/**
 * Package create body: the manifest declares the local assets (the API checks the uploaded files
 * against it) and the config references follow any renumbered image/ornament orders.
 */
function buildCreatePackage(
  payload: { name: string; themeCode?: string; config: EditorSnapshot['config'] },
  assets: LocalAssetBlob[],
  sourceName: string,
) {
  const { manifestAssets, orderedAssets, imageOrderMap, ornamentOrderMap } = buildPackageAssetDeclarations(assets);
  const config = remapConfigAssetOrders(payload.config, imageOrderMap, ornamentOrderMap);
  const manifestJson = JSON.stringify({
    ...payload,
    config,
    schemaVersion: 1,
    renderer: 'GENERIC',
    ...(manifestAssets ? { assets: manifestAssets } : {}),
  });
  return buildTemplatePackageFormData({
    manifest: parsePackageManifest(manifestJson),
    manifestJson,
    assets: orderedAssets,
    sourceName,
  });
}

/**
 * Save / publish / duplicate / asset persistence for the studio.
 * Behavior is copied from the previous TemplateStudio handleSave & friends.
 */
export function useStudioPersistence({
  mode,
  templateId,
  isSuperAdmin,
  initialThemeCode,
  initialAssets,
  initialSnapshot: initialSnapshotArg,
  snapshot: currentSnapshot,
  router,
  onInvalidThemeCode,
}: StudioPersistenceOptions) {
  const [initialSnapshot, setInitialSnapshot] = useState<EditorSnapshot>(initialSnapshotArg);
  const [saving, setSaving] = useState(false);
  const [previewAssets, setPreviewAssets] = useState<LocalAssetBlob[]>([]);
  const [newThemeCode, setNewThemeCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<StudioToast | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dirty = isEditorDirty(initialSnapshot, currentSnapshot) || previewAssets.some((a) => a.dirty);

  // Load existing assets as blobs so the preview can show them.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      (initialAssets ?? []).map(async (asset) => {
        const response = await fetch(`/api/template-assets/${encodeURIComponent(asset.id)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Aset preview belum dapat dimuat. Muat ulang halaman.');
        return {
          id: asset.id,
          slot: asset.slot,
          order: asset.order,
          blob: await response.blob(),
          dirty: false,
        } as LocalAssetBlob;
      }),
    )
      .then((assets) => {
        if (controller.signal.aborted) return;
        // Assets added while loading (an upload) win over the stored copy of the same slot/order.
        setPreviewAssets((prev) => [
          ...assets.filter((a) => !prev.some((p) => p.slot === a.slot && p.order === a.order)),
          ...prev,
        ]);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setErrorMessage(error instanceof Error ? error.message : 'Preview gagal dimuat.');
        }
      });
    return () => controller.abort();
  }, [initialAssets]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const upsertLocalAsset = useCallback((slot: StudioAssetSlot, order: number, blob: Blob, name?: string) => {
    setPreviewAssets((prev) => [
      ...prev.filter((a) => !(a.slot === slot && a.order === order)),
      { slot, order, blob, name, dirty: true },
    ]);
  }, []);

  /** Asset already stored on the server (edit-mode upload): shown in the preview, not re-uploaded on save. */
  const upsertSavedAsset = useCallback((asset: { id: string; slot: StudioAssetSlot; order: number; blob: Blob; name?: string }) => {
    setPreviewAssets((prev) => [
      ...prev.filter((a) => !(a.slot === asset.slot && a.order === asset.order)),
      { ...asset, dirty: false },
    ]);
  }, []);

  const removeLocalAsset = useCallback(
    (slot: StudioAssetSlot, order: number) => {
      const target = previewAssets.find((a) => a.slot === slot && a.order === order);
      setPreviewAssets((prev) => prev.filter((a) => !(a.slot === slot && a.order === order)));
      if (mode === 'edit' && templateId && target?.id) {
        void fetch(`/api/templates/${encodeURIComponent(templateId)}/assets/${encodeURIComponent(target.id)}`, {
          method: 'DELETE',
        }).catch(() => undefined);
      }
    },
    [previewAssets, mode, templateId],
  );

  const handleThumbnailUpload = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        setErrorMessage('Thumbnail hanya mendukung PNG, JPEG, atau WebP.');
        return;
      }
      const processed = await compressImageIfNeeded(file);
      upsertLocalAsset('thumbnail', 0, processed, file.name);
      showToast('Thumbnail katalog diperbarui.');
    },
    [upsertLocalAsset, showToast],
  );

  const handleUseBgAsThumbnail = useCallback(() => {
    const bg = previewAssets.find((a) => a.slot === 'background' && a.order === 0);
    if (!bg || bg.blob.type.startsWith('video/')) {
      setErrorMessage('Pilih foto background terlebih dahulu untuk dijadikan thumbnail.');
      return;
    }
    upsertLocalAsset('thumbnail', 0, bg.blob, 'thumbnail-from-bg.webp');
    showToast('Foto latar disalin menjadi thumbnail katalog.');
  }, [previewAssets, upsertLocalAsset, showToast]);

  const handleSave = async (publishAfterSave = false) => {
    setErrorMessage(null);
    const validation = validateEditorState(currentSnapshot);
    if (!validation.valid) {
      setErrorMessage(validation.errors[0]?.message || 'Validasi gagal');
      return;
    }
    let effectiveThemeCode = newThemeCode.trim();
    if (mode === 'create' && !effectiveThemeCode) {
      // Code left empty: generate one from the template name.
      effectiveThemeCode = deriveThemeCode(currentSnapshot.name, Date.now().toString(36).slice(-4));
      setNewThemeCode(effectiveThemeCode);
    }
    if (mode === 'create' && !/^[A-Z][A-Z0-9_]{2,59}$/.test(effectiveThemeCode)) {
      setErrorMessage('Kode template wajib 3-60 karakter huruf kapital, angka, atau underscore (contoh: FANTASY_LAKE).');
      onInvalidThemeCode?.();
      return;
    }

    const themeCode = mode === 'create' ? effectiveThemeCode : initialThemeCode || 'GENERIC';
    const payload = buildTemplatePayload(currentSnapshot, mode, themeCode);
    const sizeError = configSizeError(payload.config);
    if (sizeError) {
      setErrorMessage(sizeError);
      return;
    }

    setSaving(true);
    try {

      if (mode === 'create') {
        const formData = buildCreatePackage(payload, previewAssets, 'Studio');
        const res = await fetch('/api/templates/package', { method: 'POST', body: formData });
        if (res.status === 401) {
          router.push('/login');
          return;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          console.error('[studio] POST /api/templates/package failed', errData.message);
          throw new Error(friendlyPackageError(errData.message, 'Gagal menyimpan draft template'));
        }
        const created = await res.json().catch(() => null);
        const outcome = createPublishOutcome({
          publishRequested: publishAfterSave,
          isSuperAdmin,
          createdId: created?.id,
        });
        if (outcome === 'missing-id') {
          throw new Error('Template tersimpan, tetapi tidak dapat ditayangkan otomatis. Buka daftar template untuk menayangkannya.');
        }
        let published = false;
        if (outcome === 'publish') {
          let publishFailed = false;
          try {
            const publishRes = await fetch(`/api/templates/${created.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(withPublishStatus({}, true)),
            });
            if (publishRes.status === 401) {
              router.push('/login');
              return;
            }
            if (!publishRes.ok) {
              const pubErr = await publishRes.json().catch(() => ({}));
              console.error('[studio] publish after create failed', pubErr.message);
              publishFailed = true;
            }
          } catch (publishError) {
            console.error('[studio] publish after create failed', publishError);
            publishFailed = true;
          }
          if (publishFailed) {
            // The draft exists: continue in edit mode so another save cannot create a duplicate.
            // The toast lives in this hook, so keep it on screen before navigating away.
            showToast('Draft tersimpan, tetapi template gagal ditayangkan. Silakan tayangkan lagi.', 'error');
            setInitialSnapshot(currentSnapshot);
            setTimeout(() => router.push(`/templates/${created.id}/edit`), 2500);
            return;
          }
          published = true;
        }
        setInitialSnapshot(currentSnapshot);
        setLastSavedAt(Date.now());
        showToast(published ? 'Template disimpan & ditayangkan.' : 'Draft template berhasil disimpan.');
        setTimeout(() => router.push('/templates'), 900);
        return;
      }

      // Edit mode
      const patchRes = await fetch(`/api/templates/${templateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withPublishStatus(payload, publishAfterSave && isSuperAdmin)),
      });
      if (patchRes.status === 401) {
        router.push('/login');
        return;
      }
      if (!patchRes.ok) {
        const errData = await patchRes.json().catch(() => ({}));
        console.error('[studio] PATCH template failed', errData.message);
        throw new Error('Gagal memperbarui template. Periksa isian lalu coba lagi.');
      }

      const dirtyAssets = previewAssets.filter((a) => a.dirty);
      if (dirtyAssets.length > 0 && templateId) {
        const assetForm = new FormData();
        const meta = dirtyAssets.map((a, idx) => {
          const fieldName = `asset_${idx}`;
          assetForm.append(fieldName, a.blob, a.name || `${a.slot}_${a.order}`);
          return { fieldName, slot: a.slot, order: a.order };
        });
        assetForm.append('assets', JSON.stringify(meta));
        const assetRes = await fetch(`/api/templates/${templateId}/assets`, {
          method: 'POST',
          body: assetForm,
        });
        if (!assetRes.ok) {
          const errAsset = await assetRes.json().catch(() => ({}));
          throw new Error(errAsset.message || 'Konfigurasi tersimpan, tetapi upload aset gagal.');
        }
      }

      setPreviewAssets((prev) => prev.map((a) => ({ ...a, dirty: false })));
      setInitialSnapshot(currentSnapshot);
      setLastSavedAt(Date.now());
      showToast(publishAfterSave ? 'Perubahan disimpan & ditayangkan.' : 'Perubahan template tersimpan.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (mode !== 'edit' || !initialThemeCode) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      const dupCode = `${initialThemeCode.slice(0, 48)}_COPY_${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const dupSnapshot: EditorSnapshot = {
        name: `${currentSnapshot.name} (Salinan)`,
        config: currentSnapshot.config,
      };
      const payload = buildTemplatePayload(dupSnapshot, 'create', dupCode);
      const sizeError = configSizeError(payload.config);
      if (sizeError) throw new Error(sizeError);
      const formData = buildCreatePackage(payload, previewAssets, 'StudioDuplicate');
      const res = await fetch('/api/templates/package', { method: 'POST', body: formData });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error('[studio] duplicate package failed', err.message);
        throw new Error(friendlyPackageError(err.message, 'Gagal menduplikat template'));
      }
      const created = await res.json();
      showToast('Template berhasil diduplikat.');
      if (created?.id) {
        router.push(`/templates/${created.id}/edit`);
      } else {
        router.push('/templates');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menduplikat template');
    } finally {
      setSaving(false);
    }
  };

  return {
    dirty,
    saving,
    lastSavedAt,
    previewAssets,
    upsertLocalAsset,
    upsertSavedAsset,
    removeLocalAsset,
    handleThumbnailUpload,
    handleUseBgAsThumbnail,
    newThemeCode,
    setNewThemeCode,
    errorMessage,
    setErrorMessage,
    toastMessage,
    showToast,
    handleSave,
    handleDuplicate,
  };
}

export type StudioPersistence = ReturnType<typeof useStudioPersistence>;
