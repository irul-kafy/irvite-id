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
  loadStoredAssets,
  markAssetsStored,
  mergeLoadedAssets,
  pruneRemovedKeys,
  storedAssetIdToDelete,
} from '../../utils/load-stored-assets';
import { userFacingError } from '../../utils/user-facing-error';
import {
  buildPackageAssetDeclarations,
  configSizeError,
  friendlyPackageError,
  packageAssetTotalError,
  planAssetUploads,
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
  AUTOSAVE_DELAY_MS,
  autosaveConfigDirty,
  autosaveOutcome,
  createAutosaveScheduler,
  decideAutosave,
  displayAutosaveStatus,
  runAutosaveDraft,
  shouldArmAutosave,
  shouldFlushOnUnmount,
  snapshotAfterAutosave,
  type AutosaveOutcome,
  type AutosaveScheduler,
  type AutosaveState,
} from '../../utils/autosave';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';

export type StudioAssetSlot = 'thumbnail' | 'background' | 'ornament' | 'image' | 'music' | 'video' | 'videoPoster';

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
  /** Edit mode: the draft being edited (if any) and the latest published version. */
  initialVersions?: EditingSource;
  /** Edit mode: stored template status (publish sets AVAILABLE when it is not). */
  initialStatus?: string;
}

const NO_VERSIONS: EditingSource = { draft: null, published: null };

/** 401 anywhere in a save sequence: the hook sends the user to /login. */
class UnauthorizedError extends Error {}

function versionsUrl(templateId: string, suffix = ''): string {
  return `/api/templates/${encodeURIComponent(templateId)}/versions${suffix}`;
}

/** JSON request for the save sequence; never throws on HTTP errors except 401. */
async function callApi(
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
  templateId,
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
  const [previewAssets, setPreviewAssets] = useState<LocalAssetBlob[]>([]);
  const [newThemeCode, setNewThemeCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<StudioToast | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stagedCacheRef = useRef<StagedUploadCache | null>(null);

  const snapshotDirty = isEditorDirty(initialSnapshot, currentSnapshot);
  const dirty = snapshotDirty || previewAssets.some((a) => a.dirty);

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

  // Load existing assets as blobs so the preview can show them. One failed asset (e.g. a large
  // video on a slow link) does not drop the others: it only raises a non-blocking toast.
  // Duplicate copies what the preview holds, so it waits for every stored asset.
  const storedAssetsStatusRef = useRef<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const stored = initialAssets ?? [];
    storedAssetsStatusRef.current = 'loading';
    // Keep marks only for slots this list still holds (their DELETE may be pending).
    removedWhileLoadingRef.current = pruneRemovedKeys(removedWhileLoadingRef.current, stored);
    loadStoredAssets(stored, (url, init) => fetch(url, init), controller.signal).then(({ loaded, failed }) => {
      if (controller.signal.aborted) return;
      storedAssetsStatusRef.current = failed > 0 ? 'failed' : 'ready';
      // Uploads made while loading win; assets removed while loading stay removed.
      setPreviewAssets((prev) => mergeLoadedAssets(prev, loaded, removedWhileLoadingRef.current));
      if (failed > 0 && loaded.length === 0) {
        setErrorMessage('Aset preview belum dapat dimuat. Muat ulang halaman.');
      } else if (failed > 0) {
        showToast(
          failed === 1
            ? 'Satu aset gagal dimuat. Muat ulang halaman untuk mencoba lagi.'
            : `${failed} aset gagal dimuat. Muat ulang halaman untuk mencoba lagi.`,
          'error',
        );
      }
    });
    return () => controller.abort();
  }, [initialAssets, showToast]);

  // Positions removed by the user, so a stored copy that finishes loading later doesn't return.
  const removedWhileLoadingRef = useRef<Set<string>>(new Set());

  const upsertLocalAsset = useCallback((slot: StudioAssetSlot, order: number, blob: Blob, name?: string) => {
    removedWhileLoadingRef.current.delete(assetKey(slot, order));
    setPreviewAssets((prev) => [
      ...prev.filter((a) => !(a.slot === slot && a.order === order)),
      { slot, order, blob, name, dirty: true },
    ]);
  }, []);

  /** Asset already stored on the server (edit-mode upload): shown in the preview, not re-uploaded on save. */
  const upsertSavedAsset = useCallback((asset: { id: string; slot: StudioAssetSlot; order: number; blob: Blob; name?: string }) => {
    removedWhileLoadingRef.current.delete(assetKey(asset.slot, asset.order));
    setPreviewAssets((prev) => [
      ...prev.filter((a) => !(a.slot === asset.slot && a.order === asset.order)),
      { ...asset, dirty: false },
    ]);
  }, []);

  const removeLocalAsset = useCallback(
    (slot: StudioAssetSlot, order: number) => {
      const targetId = storedAssetIdToDelete(previewAssets, initialAssets, slot, order);
      removedWhileLoadingRef.current.add(assetKey(slot, order));
      setPreviewAssets((prev) => prev.filter((a) => !(a.slot === slot && a.order === order)));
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
    [previewAssets, initialAssets, mode, templateId, showToast],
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

  // ── Autosave (edit mode, draft config only; never uploads assets, renames or publishes) ──
  const [autosaveState, setAutosaveStateRaw] = useState<AutosaveState>({ status: 'idle' });
  const autosaveStateRef = useRef<AutosaveState>(autosaveState);
  const savingRef = useRef(false);
  const conflictRef = useRef(false);
  const retryUsedRef = useRef(false);
  const schedulerRef = useRef<AutosaveScheduler | null>(null);
  // A save flushed on unmount still runs, but must not touch React state any more.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const setAutosaveState = useCallback((next: AutosaveState) => {
    autosaveStateRef.current = next;
    if (mountedRef.current) setAutosaveStateRaw(next);
  }, []);
  const latestRef = useRef({ snapshot: currentSnapshot, previewAssets });
  useEffect(() => {
    latestRef.current = { snapshot: currentSnapshot, previewAssets };
  }, [currentSnapshot, previewAssets]);

  const runAutosave = async () => {
    if (mode !== 'edit' || !templateId) return;
    const { snapshot, previewAssets: assets } = latestRef.current;
    const base = initialSnapshotRef.current;
    // The design only: the template name waits for the manual save.
    const snapshotChanged = autosaveConfigDirty(base, snapshot);
    const hasDirtyAssets = assets.some((a) => a.dirty);
    const cheapSkip = savingRef.current || conflictRef.current || !snapshotChanged;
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
      saving: savingRef.current,
      conflict: conflictRef.current,
      snapshotChanged,
      validationError,
      sizeError,
      hasDirtyAssets,
    });
    if (decision.action === 'blocked') {
      setAutosaveState({ status: 'blocked', message: decision.reason });
      return;
    }
    if (decision.action === 'skip' || !config) return;

    setAutosaveState({ status: 'saving' });
    const retried = retryUsedRef.current;
    let outcome: AutosaveOutcome;
    try {
      const result = await runAutosaveDraft({
        templateId,
        config,
        draft: versionSourceRef.current.draft,
        api: callApi,
        onDraft: (draft) => {
          if (mountedRef.current) setVersionSource({ ...versionSourceRef.current, draft });
        },
      });
      if (!result.ok && !result.conflict) console.error('[studio] autosave failed', result.message);
      outcome = autosaveOutcome(result, retried);
      if (result.ok && mountedRef.current) {
        // Only the config this run sent counts as saved; the name and asset dirty flags stay as they are.
        setInitialSnapshot(snapshotAfterAutosave(base, snapshot));
        setLastSavedAt(Date.now());
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) console.error('[studio] autosave failed', err);
      outcome = autosaveOutcome(err instanceof UnauthorizedError ? { unauthorized: true } : { thrown: true }, retried);
    }
    if (outcome.conflict) {
      // Same handling as the manual save: stop, never retry or overwrite the other tab's draft.
      conflictRef.current = true;
      schedulerRef.current?.cancel();
    }
    if (!mountedRef.current) return;
    if (outcome.banner) setErrorMessage(outcome.banner);
    setAutosaveState(outcome.state);
    if (outcome.state.status === 'saved') retryUsedRef.current = false;
    if (outcome.retryInMs !== null) {
      retryUsedRef.current = true;
      schedulerRef.current?.retryLater(
        outcome.retryInMs,
        () =>
          mountedRef.current &&
          autosaveStateRef.current.status === 'error' &&
          !conflictRef.current &&
          !savingRef.current,
      );
    }
  };
  const runAutosaveRef = useRef(runAutosave);
  useEffect(() => {
    runAutosaveRef.current = runAutosave;
  });

  const getScheduler = useCallback(() => {
    if (!schedulerRef.current) {
      schedulerRef.current = createAutosaveScheduler({
        delayMs: AUTOSAVE_DELAY_MS,
        run: () => runAutosaveRef.current(),
      });
    }
    return schedulerRef.current;
  }, []);
  // Leaving the studio in-app (no beforeunload) with an edit still waiting: send it instead of dropping
  // it. The run re-checks everything (assets, validation, size) and no longer updates React state.
  useEffect(
    () => () => {
      const scheduler = schedulerRef.current;
      if (!scheduler) return;
      if (shouldFlushOnUnmount({ pending: true, saving: savingRef.current, conflict: conflictRef.current })) {
        scheduler.flushPendingNow();
      } else {
        scheduler.cancel();
      }
    },
    [],
  );

  // Edit stopped for 2 s → save the draft. Re-armed when a manual save ends with newer edits.
  // Opening the studio is not an edit: a legacy template converted on load is not saved until changed.
  const openedSnapshotRef = useRef(currentSnapshot);
  const configDirty = autosaveConfigDirty(initialSnapshot, currentSnapshot);
  useEffect(() => {
    const arm = shouldArmAutosave({
      mode,
      saving,
      configDirty,
      conflict: conflictRef.current,
      isOpenedSnapshot: currentSnapshot === openedSnapshotRef.current,
    });
    if (!arm) return;
    retryUsedRef.current = false;
    getScheduler().touch();
  }, [mode, saving, configDirty, currentSnapshot, getScheduler]);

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
            const items = dirtyAssets.map((a, idx) => ({
              fieldName: `asset_${idx}`,
              slot: a.slot,
              order: a.order,
              blob: a.blob,
              name: a.name || `${a.slot}_${a.order}`,
            }));
            const staged = await stageAssets(items, {
              templateId,
              cache: stagedCacheFrom(stagedCacheRef),
            });
            if (staged.mode === 'blob') {
              const assetRes = await registerStaged(stagedCacheFrom(stagedCacheRef), () =>
                fetch(`/api/templates/${templateId}/assets`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ assets: JSON.stringify(staged.refs) }),
                }),
              );
              if (assetRes.status === 401) throw new UnauthorizedError();
              if (!assetRes.ok) {
                const errAsset = await assetRes.json().catch(() => ({}));
                console.error('[studio] asset upload failed', errAsset.message);
                throw new Error(
                  `Konfigurasi tersimpan, tetapi upload aset gagal. ${friendlyPackageError(errAsset.message, '')}`.trim(),
                );
              }
              const stored: unknown = await assetRes.json().catch(() => null);
              setPreviewAssets((prev) => markAssetsStored(prev, dirtyAssets, stored));
              break;
            }
            // Mode direct: one video (with its poster) per request, so each request fits the 36 MB asset route.
            for (const batch of planAssetUploads(dirtyAssets)) {
              const assetForm = new FormData();
              const meta = batch.map((a, idx) => {
                const fieldName = `asset_${idx}`;
                assetForm.append(fieldName, a.blob, a.name || `${a.slot}_${a.order}`);
                return { fieldName, slot: a.slot, order: a.order };
              });
              assetForm.append('assets', JSON.stringify(meta));
              const assetRes = await fetch(`/api/templates/${templateId}/assets`, {
                method: 'POST',
                body: assetForm,
              });
              if (assetRes.status === 401) throw new UnauthorizedError();
              if (!assetRes.ok) {
                const errAsset = await assetRes.json().catch(() => ({}));
                console.error('[studio] asset upload failed', errAsset.message);
                throw new Error(
                  `Konfigurasi tersimpan, tetapi upload aset gagal. ${friendlyPackageError(errAsset.message, '')}`.trim(),
                );
              }
              // Stored now: a later failing request must not upload this batch again.
              const stored: unknown = await assetRes.json().catch(() => null);
              setPreviewAssets((prev) => markAssetsStored(prev, batch, stored));
            }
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
          .filter((a) => !loadedKeys.has(assetKey(a.slot, a.order)) && !removedWhileLoadingRef.current.has(assetKey(a.slot, a.order)))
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

export type StudioPersistence = ReturnType<typeof useStudioPersistence>;
