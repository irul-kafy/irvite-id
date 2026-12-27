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
import { buildTemplatePackageFormData, parsePackageManifest } from '../../utils/template-package-contract';
import { TEMPLATE_PUBLISH_STATUS, createPublishOutcome, withPublishStatus } from '../../utils/publish-status';
import {
  VERSION_CONFLICT_MESSAGE,
  describeVersionStatus,
  isVersionConflict,
  planStudioSave,
  publishedToast,
  type EditingSource,
} from '../../utils/studio-versions';
import { compressImageForUpload } from '../../utils/image-compression';
import {
  assetKey,
  storedAssetIdToDelete,
} from '../../utils/load-stored-assets';
import { userFacingError } from '../../utils/user-facing-error';
import {
  buildPackageAssetDeclarations,
  configSizeError,
  friendlyPackageError,
  packageAssetTotalError,
  remapConfigAssetOrders,
} from '../../utils/package-assets';
import {
  AssetUploadUnauthorizedError,
  buildStagedPackageBody,
  registerStaged,
  stagedCacheFrom,
  StagedUploadCache,
  stageAssets,
} from '../../utils/asset-upload';
import {
  autosaveConfigDirty,
  decideAutosave,
  displayAutosaveStatus,
  runAutosaveDraft,
  snapshotAfterAutosave,
  type AutosaveState,
} from '../../utils/autosave';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';
import { studioEndpoints, type StudioTarget } from '../../utils/studio-target';
import { uploadStudioAssets } from '../../utils/upload-studio-assets';
import { UnauthorizedError, useDraftAutosave } from './use-draft-autosave';
import { useStudioAssets, type LocalAssetBlob, type StudioAssetItem, type StudioAssetSlot } from './use-studio-assets';
import { useStudioNotices, useUnsavedWarning } from './use-studio-notices';

export type { LocalAssetBlob, StudioAssetItem, StudioAssetSlot } from './use-studio-assets';
export type { StudioToast } from './use-studio-notices';

type AppRouter = ReturnType<typeof useRouter>;

export interface StudioPersistenceOptions {
  mode: 'create' | 'edit';
  /** What is edited; without an id the template is new. */
  target: StudioTarget;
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
  /** Edit mode: the draft being edited (if any) and the latest published version. */
  initialVersions?: EditingSource;
  /** Edit mode: stored template status (publish sets AVAILABLE when it is not). */
  initialStatus?: string;
}

const NO_VERSIONS: EditingSource = { draft: null, published: null };

function versionsUrl(templateId: string, suffix = ''): string {
  return `/api/templates/${encodeURIComponent(templateId)}/versions${suffix}`;
}

/** JSON request for the save sequence; never throws on HTTP errors except 401. */
export async function callApi(
  url: string,
  method: 'POST' | 'PATCH',
  body: unknown,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new UnauthorizedError();
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> | null;
  return { ok: res.ok, status: res.status, data: data && typeof data === 'object' ? data : {} };
}

/** Thumbnail and photo uploads share the same compression rules. */
export async function compressImageIfNeeded(file: File): Promise<Blob> {
  return compressImageForUpload(file);
}

/**
 * Package create manifest & ordered assets: the manifest declares the local assets (the API checks
 * the uploaded files against it) and the config references follow any renumbered image/ornament orders.
 */
function prepareCreatePackage(
  payload: { name: string; themeCode?: string; config: EditorSnapshot['config'] },
  assets: LocalAssetBlob[],
  sourceName: string,
) {
  const { manifestAssets, orderedAssets, imageOrderMap, ornamentOrderMap, videoOrderMap } =
    buildPackageAssetDeclarations(assets);
  const config = remapConfigAssetOrders(payload.config, imageOrderMap, ornamentOrderMap, videoOrderMap);
  const manifestJson = JSON.stringify({
    ...payload,
    config,
    schemaVersion: 1,
    renderer: 'GENERIC',
    ...(manifestAssets ? { assets: manifestAssets } : {}),
  });
  return {
    manifestJson,
    orderedAssets,
    toFormData: () =>
      buildTemplatePackageFormData({
        manifest: parsePackageManifest(manifestJson),
        manifestJson,
        assets: orderedAssets,
        sourceName,
      }),
  };
}

/**
 * Save / publish / duplicate / asset persistence for the studio.
 * Behavior is copied from the previous TemplateStudio handleSave & friends.
 */
export function useStudioPersistence({
  mode,
  target,
  isSuperAdmin,
  initialThemeCode,
  initialAssets,
  initialSnapshot: initialSnapshotArg,
  snapshot: currentSnapshot,
  router,
  onInvalidThemeCode,
  initialVersions,
  initialStatus,
}: StudioPersistenceOptions) {
  const templateId = target.kind === 'template' ? target.templateId : undefined;
  const [versionSource, setVersionSourceState] = useState<EditingSource>(initialVersions ?? NO_VERSIONS);
  const [templateStatus, setTemplateStatus] = useState<string | undefined>(initialStatus);
  const [initialSnapshot, setInitialSnapshotState] = useState<EditorSnapshot>(initialSnapshotArg);
  // Mirrors read after an await (a manual save that waited for autosave must see its draft.updatedAt).
  const versionSourceRef = useRef<EditingSource>(versionSource);
  const initialSnapshotRef = useRef<EditorSnapshot>(initialSnapshot);
  const setVersionSource = useCallback((next: EditingSource) => {
    versionSourceRef.current = next;
    setVersionSourceState(next);
  }, []);
  const setInitialSnapshot = useCallback((next: EditorSnapshot) => {
    initialSnapshotRef.current = next;
    setInitialSnapshotState(next);
  }, []);
  const [saving, setSaving] = useState(false);
  const [newThemeCode, setNewThemeCode] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const stagedCacheRef = useRef<StagedUploadCache | null>(null);
  const { errorMessage, setErrorMessage, toastMessage, showToast } = useStudioNotices();
  const [endpoints] = useState(() => studioEndpoints(target));
  const {
    previewAssets,
    setPreviewAssets,
    removedKeys,
    storedAssetsStatusRef,
    upsertLocalAsset,
    upsertSavedAsset,
    dropAsset,
    markStored,
  } = useStudioAssets({ initialAssets, assetFile: endpoints.assetFile, setErrorMessage, showToast });

  const snapshotDirty = isEditorDirty(initialSnapshot, currentSnapshot);
  const dirty = snapshotDirty || previewAssets.some((a) => a.dirty);

  useUnsavedWarning(dirty);

  const removeLocalAsset = useCallback(
    (slot: StudioAssetSlot, order: number) => {
      const targetId = storedAssetIdToDelete(previewAssets, initialAssets, slot, order);
      dropAsset(slot, order);
      if (mode === 'edit' && templateId && targetId) {
        const failed = () =>
          showToast('Aset belum terhapus di server. Muat ulang halaman lalu hapus lagi.', 'error');
        void fetch(`/api/templates/${encodeURIComponent(templateId)}/assets/${encodeURIComponent(targetId)}`, {
          method: 'DELETE',
        })
          .then((res) => {
            if (!res.ok && res.status !== 404) failed();
          })
          .catch(failed);
      }
    },
    [previewAssets, initialAssets, mode, templateId, dropAsset, showToast],
  );

  const handleThumbnailUpload = useCallback(
    async (file: File, order: 0 | 1 = 0) => {
      setErrorMessage(null);
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        setErrorMessage('Thumbnail hanya mendukung PNG, JPEG, atau WebP.');
        return;
      }
      const processed = await compressImageIfNeeded(file);
      upsertLocalAsset('thumbnail', order, processed, file.name);
      showToast(order === 0 ? 'Sampul katalog (HP 1) diperbarui.' : 'Gambar isi katalog (HP 2) diperbarui.');
    },
    [upsertLocalAsset, setErrorMessage, showToast],
  );

  const handleRemoveThumbnail = useCallback(
    (order: 0 | 1) => {
      removeLocalAsset('thumbnail', order);
      showToast(order === 0 ? 'HP 1 kembali ke mode otomatis.' : 'HP 2 kembali ke mode otomatis.');
    },
    [removeLocalAsset, showToast],
  );

  const handleUseBgAsThumbnail = useCallback(() => {
    const bg = previewAssets.find((a) => a.slot === 'background' && a.order === 0);
    if (!bg || bg.blob.type.startsWith('video/')) {
      setErrorMessage('Pilih foto background terlebih dahulu untuk dijadikan thumbnail.');
      return;
    }
    upsertLocalAsset('thumbnail', 0, bg.blob, 'thumbnail-from-bg.webp');
    showToast('Foto latar disalin menjadi thumbnail katalog.');
  }, [previewAssets, upsertLocalAsset, setErrorMessage, showToast]);

  // ── Autosave (edit mode, draft config only; never uploads assets, renames or publishes) ──
  const latestRef = useRef({ snapshot: currentSnapshot, previewAssets });
  useEffect(() => {
    latestRef.current = { snapshot: currentSnapshot, previewAssets };
  }, [currentSnapshot, previewAssets]);

  // Opening the studio is not an edit: a legacy template converted on load is not saved until changed.
  const [openedSnapshot] = useState(currentSnapshot);
  const configDirty = autosaveConfigDirty(initialSnapshot, currentSnapshot);
  const { autosaveState, setAutosaveState, savingRef, conflictRef, mountedRef, getScheduler } = useDraftAutosave({
    enabled: mode === 'edit' && Boolean(templateId),
    saving,
    dirty: configDirty,
    edited: currentSnapshot !== openedSnapshot,
    trigger: currentSnapshot,
    onBanner: setErrorMessage,
    prepare: ({ saving: savingNow, conflict }) => {
      const { snapshot, previewAssets: assets } = latestRef.current;
      const base = initialSnapshotRef.current;
      // The design only: the template name waits for the manual save.
      const snapshotChanged = autosaveConfigDirty(base, snapshot);
      const hasDirtyAssets = assets.some((a) => a.dirty);
      const cheapSkip = savingNow || conflict || !snapshotChanged;
      let config: TemplateConfigV1 | null = null;
      let validationError: string | null = null;
      let sizeError: string | null = null;
      if (!cheapSkip && !hasDirtyAssets) {
        const validation = validateEditorState(snapshot);
        if (!validation.valid) {
          validationError = validation.errors[0]?.message || 'Validasi gagal';
        } else {
          config = buildTemplatePayload(snapshot, 'edit', initialThemeCode || 'GENERIC').config;
          sizeError = configSizeError(config);
        }
      }
      const decision = decideAutosave({
        mode,
        saving: savingNow,
        conflict,
        snapshotChanged,
        validationError,
        sizeError,
        hasDirtyAssets,
      });
      return {
        decision,
        send: async () => {
          const result = await runAutosaveDraft({
            templateId: templateId as string,
            config: config as TemplateConfigV1,
            draft: versionSourceRef.current.draft,
            api: callApi,
            onDraft: (draft) => {
              if (mountedRef.current) setVersionSource({ ...versionSourceRef.current, draft });
            },
          });
          if (result.ok && mountedRef.current) {
            // Only the config this run sent counts as saved; the name and asset dirty flags stay as they are.
            setInitialSnapshot(snapshotAfterAutosave(base, snapshot));
            setLastSavedAt(Date.now());
          }
          return result;
        },
      };
    },
  });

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
    const sizeError =
      configSizeError(payload.config) ??
      packageAssetTotalError(mode === 'create' ? previewAssets : previewAssets.filter((a) => a.dirty));
    if (sizeError) {
      setErrorMessage(sizeError);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setAutosaveState({ status: 'idle' });
    try {
      // Never two PATCHes in flight: drop a pending autosave and wait for a running one, then read
      // the draft (and its updatedAt) it may have just written from the refs below.
      await getScheduler().settle();

      if (mode === 'create') {
        const prepared = prepareCreatePackage(payload, previewAssets, 'Studio');
        const staged = await stageAssets(prepared.orderedAssets, {
          cache: stagedCacheFrom(stagedCacheRef),
        });
        const res =
          staged.mode === 'blob'
            ? await registerStaged(stagedCacheFrom(stagedCacheRef), () =>
                fetch('/api/templates/package', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(buildStagedPackageBody(prepared.manifestJson, staged.refs)),
                }),
              )
            : await fetch('/api/templates/package', {
                method: 'POST',
                body: prepared.toFormData(),
              });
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
        let publishedVersionNo: number | null = null;
        if (outcome === 'publish') {
          // A new draft copies templates.config (the package config); publishing it pins it for new events.
          try {
            const draftRes = await callApi(versionsUrl(created.id, '/draft'), 'POST', {});
            if (!draftRes.ok) throw new Error(`create draft ${draftRes.status} ${String(draftRes.data.message ?? '')}`);
            const pubRes = await callApi(versionsUrl(created.id, `/${String(draftRes.data.id)}/publish`), 'POST', {});
            if (!pubRes.ok) throw new Error(`publish ${pubRes.status} ${String(pubRes.data.message ?? '')}`);
            const statusRes = await callApi(`/api/templates/${encodeURIComponent(created.id)}`, 'PATCH', withPublishStatus({}, true));
            if (!statusRes.ok) throw new Error(`status ${statusRes.status} ${String(statusRes.data.message ?? '')}`);
            publishedVersionNo = Number(pubRes.data.versionNo) || 1;
          } catch (publishError) {
            if (publishError instanceof UnauthorizedError) throw publishError;
            console.error('[studio] publish after create failed', publishError);
            // The draft exists: continue in edit mode so another save cannot create a duplicate.
            // The toast lives in this hook, so keep it on screen before navigating away.
            showToast('Draft tersimpan, tetapi template gagal ditayangkan. Silakan tayangkan lagi.', 'error');
            setInitialSnapshot(currentSnapshot);
            setTimeout(() => router.push(`/templates/${created.id}/edit`), 2500);
            return;
          }
        }
        setInitialSnapshot(currentSnapshot);
        setLastSavedAt(Date.now());
        showToast(publishedVersionNo !== null ? publishedToast(publishedVersionNo) : 'Draft template berhasil disimpan.');
        setTimeout(() => router.push('/templates'), 900);
        return;
      }

      // Edit mode: config goes to a DRAFT version only; templates.config changes on "Tayangkan" (publish).
      if (!templateId) throw new Error('Template tidak ditemukan. Muat ulang halaman.');
      const dirtyAssets = previewAssets.filter((a) => a.dirty);
      const steps = planStudioSave({
        mode: 'edit',
        isSuperAdmin,
        publish: publishAfterSave,
        hasDraft: versionSourceRef.current.draft !== null,
        fieldsChanged: currentSnapshot.name !== initialSnapshotRef.current.name,
        hasDirtyAssets: dirtyAssets.length > 0,
        isAvailable: templateStatus === TEMPLATE_PUBLISH_STATUS,
      });
      let draft = versionSourceRef.current.draft;
      let published = versionSourceRef.current.published;
      let publishedNow = false;
      const commitVersions = () => setVersionSource({ draft, published });
      const markSaved = () => {
        // Only what this save uploaded: a file picked while it ran is still unsaved.
        setPreviewAssets((prev) => prev.map((a) => (dirtyAssets.includes(a) ? { ...a, dirty: false } : a)));
        setInitialSnapshot(currentSnapshot);
        setLastSavedAt(Date.now());
      };

      for (const step of steps) {
        switch (step) {
          case 'createDraft': {
            const res = await callApi(versionsUrl(templateId, '/draft'), 'POST', {});
            if (isVersionConflict(res.status, res.data)) {
              // Another tab started the draft since this one opened: saving into it would overwrite
              // that work, and a second draft would hide it. Same as a stale PATCH: reload.
              console.error('[studio] POST versions/draft conflict', res.data);
              conflictRef.current = true;
              throw new Error(VERSION_CONFLICT_MESSAGE);
            }
            if (!res.ok) {
              console.error('[studio] POST versions/draft failed', res.status, res.data.message);
              throw new Error(friendlyPackageError(res.data.message, 'Gagal membuat draft versi. Coba lagi.'));
            }
            draft = { id: String(res.data.id), versionNo: Number(res.data.versionNo), updatedAt: String(res.data.updatedAt) };
            commitVersions();
            break;
          }
          case 'saveDraft': {
            if (!draft) throw new Error('Draft versi tidak ditemukan. Muat ulang halaman.');
            const res = await callApi(versionsUrl(templateId, `/${draft.id}`), 'PATCH', {
              config: payload.config,
              expectedUpdatedAt: draft.updatedAt,
            });
            if (isVersionConflict(res.status, res.data)) {
              console.error('[studio] PATCH version conflict', res.data);
              conflictRef.current = true;
              throw new Error(VERSION_CONFLICT_MESSAGE);
            }
            if (!res.ok) {
              console.error('[studio] PATCH version failed', res.status, res.data.message);
              throw new Error(
                friendlyPackageError(res.data.message, 'Gagal menyimpan draft. Periksa isian lalu coba lagi.'),
              );
            }
            draft = { ...draft, updatedAt: String(res.data.updatedAt) };
            commitVersions();
            break;
          }
          case 'patchTemplateFields': {
            // Template fields outside the version (name) still go to the template, WITHOUT config.
            const res = await callApi(`/api/templates/${encodeURIComponent(templateId)}`, 'PATCH', {
              name: currentSnapshot.name,
            });
            if (!res.ok) {
              console.error('[studio] PATCH template name failed', res.status, res.data.message);
              throw new Error(
                `Draft tersimpan, tetapi nama template gagal diperbarui. ${friendlyPackageError(res.data.message, '')}`.trim(),
              );
            }
            break;
          }
          case 'uploadAssets': {
            await uploadStudioAssets(dirtyAssets, {
              endpoints,
              cache: stagedCacheFrom(stagedCacheRef),
              failure: 'Konfigurasi tersimpan, tetapi upload aset gagal.',
              onStored: markStored,
            });
            break;
          }
          case 'publishVersion': {
            if (!draft) throw new Error('Draft versi tidak ditemukan. Muat ulang halaman.');
            // Everything before publish succeeded: the draft is saved even if publishing fails.
            markSaved();
            const res = await callApi(versionsUrl(templateId, `/${draft.id}/publish`), 'POST', {});
            if (!res.ok) {
              console.error('[studio] publish version failed', res.status, res.data.message);
              throw new Error('Draft tersimpan, tetapi template gagal ditayangkan. Silakan tayangkan lagi.');
            }
            published = { id: String(res.data.id), versionNo: Number(res.data.versionNo) };
            draft = null;
            publishedNow = true;
            commitVersions();
            break;
          }
          case 'setAvailable': {
            const res = await callApi(`/api/templates/${encodeURIComponent(templateId)}`, 'PATCH', withPublishStatus({}, true));
            if (!res.ok) {
              console.error('[studio] PATCH template status failed', res.status, res.data.message);
              throw new Error('Versi sudah ditayangkan, tetapi template belum muncul di katalog. Coba tayangkan lagi.');
            }
            setTemplateStatus(TEMPLATE_PUBLISH_STATUS);
            break;
          }
          default:
            break;
        }
      }

      markSaved();
      showToast(
        publishedNow && published
          ? publishedToast(published.versionNo)
          : 'Draft tersimpan. Undangan yang sudah tayang tidak berubah.',
      );
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError || err instanceof AssetUploadUnauthorizedError) {
        router.push('/login');
        return;
      }
      setErrorMessage(userFacingError(err, 'Terjadi kesalahan saat menyimpan.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
      setAutosaveState({ status: 'idle' });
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
      const cfgError = configSizeError(payload.config);
      if (cfgError) throw new Error(cfgError);

      // Include stored initialAssets that have not finished loading yet as sourceAssetId entries
      // so blob-mode duplicate can copy them server-side without waiting for client download.
      const loadedKeys = new Set(previewAssets.map((a) => assetKey(a.slot, a.order)));
      const duplicateAssets: LocalAssetBlob[] = [
        ...previewAssets,
        ...(initialAssets ?? [])
          .filter((a) => !loadedKeys.has(assetKey(a.slot, a.order)) && !removedKeys.has(assetKey(a.slot, a.order)))
          .map((a) => ({
            id: a.id,
            slot: a.slot,
            order: a.order,
            blob: new Blob([], { type: a.mimeType }),
            dirty: false,
          })),
      ];

      const prepared = prepareCreatePackage(payload, duplicateAssets, 'StudioDuplicate');
      const staged = await stageAssets(prepared.orderedAssets, {
        cache: stagedCacheFrom(stagedCacheRef),
      });

      let res: Response;
      if (staged.mode === 'blob') {
        res = await registerStaged(stagedCacheFrom(stagedCacheRef), () =>
          fetch('/api/templates/package', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildStagedPackageBody(prepared.manifestJson, staged.refs)),
          }),
        );
      } else {
        if (storedAssetsStatusRef.current === 'loading') {
          setErrorMessage('Aset template masih dimuat. Tunggu sebentar lalu duplikat lagi.');
          return;
        }
        if (storedAssetsStatusRef.current === 'failed') {
          setErrorMessage('Ada aset yang gagal dimuat, jadi salinannya tidak lengkap. Muat ulang halaman lalu duplikat lagi.');
          return;
        }
        const totalErr = packageAssetTotalError(previewAssets);
        if (totalErr) throw new Error(totalErr);
        const directPrepared = prepareCreatePackage(payload, previewAssets, 'StudioDuplicate');
        res = await fetch('/api/templates/package', { method: 'POST', body: directPrepared.toFormData() });
      }
      if (res.status === 401) {
        router.push('/login');
        return;
      }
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
      if (err instanceof AssetUploadUnauthorizedError) {
        router.push('/login');
        return;
      }
      setErrorMessage(userFacingError(err, 'Gagal menduplikat template'));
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
    handleRemoveThumbnail,
    handleUseBgAsThumbnail,
    newThemeCode,
    setNewThemeCode,
    errorMessage,
    setErrorMessage,
    toastMessage,
    showToast,
    handleSave,
    handleDuplicate,
    versionSource,
    autosave:
      mode === 'edit'
        ? displayAutosaveStatus(autosaveState, {
            configDirty,
            nameDirty: currentSnapshot.name !== initialSnapshot.name,
            hasDirtyAssets: previewAssets.some((a) => a.dirty),
          })
        : ({ status: 'idle' } as AutosaveState),
    versionLabel: mode === 'edit' ? describeVersionStatus(versionSource) : null,
  };
}

/** The files of a design as they are now, saved or not, and a way to swap one. */
export interface DesignFiles {
  /** `slot:order` (see assetKey) to an id of the file there. */
  ids: ReadonlyMap<string, string>;
  put: (asset: LocalAssetBlob) => void;
  drop: (slot: StudioAssetSlot, order: number) => void;
}

/** `designFiles`: only for the design of an event, which has an origin to go back to. */
export type StudioPersistence = ReturnType<typeof useStudioPersistence> & { designFiles?: DesignFiles };
