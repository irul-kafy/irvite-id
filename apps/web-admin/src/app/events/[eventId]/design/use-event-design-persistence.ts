'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UnauthorizedError, useDraftAutosave } from '../../../templates/components/studio/use-draft-autosave';
import { useStudioAssets, type StudioAssetSlot } from '../../../templates/components/studio/use-studio-assets';
import { useStudioNotices, useUnsavedWarning } from '../../../templates/components/studio/use-studio-notices';
import {
  callApi,
  type DesignFiles,
  type StudioPersistence,
  type StudioPersistenceOptions,
} from '../../../templates/components/studio/use-studio-persistence';
import { AssetUploadUnauthorizedError, stagedCacheFrom, type StagedUploadCache } from '../../../templates/utils/asset-upload';
import { decideAutosave, displayAutosaveStatus } from '../../../templates/utils/autosave';
import { assetKey, markAssetsStored } from '../../../templates/utils/load-stored-assets';
import { configSizeError, packageAssetTotalError } from '../../../templates/utils/package-assets';
import { blobRevision } from '../../../templates/utils/preview-assets';
import { studioEndpoints } from '../../../templates/utils/studio-target';
import type { EditingSource } from '../../../templates/utils/studio-versions';
import {
  buildTemplatePayload,
  isEditorDirty,
  validateEditorState,
  type EditorSnapshot,
} from '../../../templates/utils/template-studio-model';
import { uploadStudioAssets } from '../../../templates/utils/upload-studio-assets';
import { userFacingError } from '../../../templates/utils/user-facing-error';
import {
  assetListChanged,
  assetListKey,
  currentAssetList,
  designVersionLabel,
  planDesignSave,
  publishedMessage,
  runDesignSave,
  type DesignAssetRef,
} from '../../utils/event-design';

const NO_VERSIONS: EditingSource = { draft: null, published: null };
const designConfig = (snapshot: EditorSnapshot) => buildTemplatePayload(snapshot, 'edit', 'GENERIC').config;
const noop = () => {};

/**
 * Saves the design of one event: always into its draft, which holds the config and the list of its
 * files. Removing a file only takes it off that list, so the live design never changes before
 * "Tayangkan desain".
 */
export function useEventDesignPersistence({
  target,
  initialAssets,
  initialSnapshot: initialSnapshotArg,
  snapshot: currentSnapshot,
  router,
  initialVersions,
}: StudioPersistenceOptions): StudioPersistence {
  const eventId = target.kind === 'event' ? target.eventId : '';
  const [endpoints] = useState(() => studioEndpoints(target));
  const [versionSource, setVersionSourceState] = useState<EditingSource>(initialVersions ?? NO_VERSIONS);
  const [initialSnapshot, setInitialSnapshotState] = useState(initialSnapshotArg);
  const [savedAssets, setSavedAssetsState] = useState<readonly DesignAssetRef[]>(() =>
    (initialAssets ?? []).map(({ id, slot, order }) => ({ slot, order, assetId: id })),
  );
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  // Mirrors read after an await: a manual save that waited for an autosave needs what that one stored.
  const versionSourceRef = useRef(versionSource);
  const initialSnapshotRef = useRef(initialSnapshot);
  const savedAssetsRef = useRef(savedAssets);
  const setVersionSource = useCallback((next: EditingSource) => {
    versionSourceRef.current = next;
    setVersionSourceState(next);
  }, []);
  const markSaved = useCallback((snapshot: EditorSnapshot, assets: readonly DesignAssetRef[]) => {
    initialSnapshotRef.current = snapshot;
    savedAssetsRef.current = assets;
    setInitialSnapshotState(snapshot);
    setSavedAssetsState(assets);
    setLastSavedAt(Date.now());
  }, []);
  const stagedCacheRef = useRef<StagedUploadCache | null>(null);
  const { errorMessage, setErrorMessage, toastMessage, showToast } = useStudioNotices();
  const { previewAssets, removedKeys, upsertLocalAsset, upsertSavedAsset, putAsset, dropAsset, markStored } = useStudioAssets({
    initialAssets,
    assetFile: endpoints.assetFile,
    setErrorMessage,
    showToast,
  });

  const assetList = useMemo(
    () => currentAssetList(savedAssets, previewAssets, removedKeys),
    [savedAssets, previewAssets, removedKeys],
  );
  const hasDirtyAssets = previewAssets.some((a) => a.dirty);
  const designFiles = useMemo<DesignFiles>(
    () => ({
      ids: new Map([
        ...assetList.map((a): [string, string] => [assetKey(a.slot, a.order), a.assetId]),
        ...previewAssets
          .filter((a) => a.dirty)
          .map((a): [string, string] => [assetKey(a.slot, a.order), `belum-tersimpan-${blobRevision(a.blob)}`]),
      ]),
      put: putAsset,
      drop: dropAsset,
    }),
    [assetList, previewAssets, putAsset, dropAsset],
  );
  const listChanged = assetListChanged(savedAssets, assetList);
  const designDirty = isEditorDirty(initialSnapshot, currentSnapshot) || listChanged;
  const dirty = designDirty || hasDirtyAssets;
  useUnsavedWarning(dirty);

  // Ids of every stored file this tab has shown.
  const shownIdsRef = useRef(new Set<string>());
  useEffect(() => {
    for (const asset of previewAssets) if (asset.id) shownIdsRef.current.add(asset.id);
  }, [previewAssets]);

  const removeLocalAsset = useCallback(
    (slot: StudioAssetSlot, order: number) => {
      const at = (a: { slot: string; order: number }) => a.slot === slot && a.order === order;
      const stored = savedAssetsRef.current.find(at);
      // Dropping an unsaved file over a stored one that never loaded: the stored one stays.
      const keepStored = Boolean(
        previewAssets.find(at)?.dirty && stored && !shownIdsRef.current.has(stored.assetId),
      );
      dropAsset(slot, order, keepStored);
    },
    [previewAssets, dropAsset],
  );

  const latestRef = useRef({ snapshot: currentSnapshot, assetList, hasDirtyAssets });
  useEffect(() => {
    latestRef.current = { snapshot: currentSnapshot, assetList, hasDirtyAssets };
  }, [currentSnapshot, assetList, hasDirtyAssets]);

  // Opening the studio is not an edit: a design converted on load is not saved until it changes.
  const [openedSnapshot] = useState(currentSnapshot);
  const listKey = assetListKey(assetList);
  const trigger = useMemo(() => ({ snapshot: currentSnapshot, listKey }), [currentSnapshot, listKey]);
  const { autosaveState, setAutosaveState, savingRef, conflictRef, mountedRef, getScheduler } = useDraftAutosave({
    enabled: Boolean(eventId),
    saving,
    dirty: designDirty,
    edited: currentSnapshot !== openedSnapshot || listChanged,
    trigger,
    onBanner: setErrorMessage,
    prepare: ({ saving: savingNow, conflict }) => {
      const latest = latestRef.current;
      const changed =
        isEditorDirty(initialSnapshotRef.current, latest.snapshot) ||
        assetListChanged(savedAssetsRef.current, latest.assetList);
      const validation = validateEditorState(latest.snapshot);
      const config = designConfig(latest.snapshot);
      return {
        decision: decideAutosave({
          mode: 'edit',
          saving: savingNow,
          conflict,
          snapshotChanged: changed,
          validationError: validation.valid ? null : validation.errors[0]?.message || 'Validasi gagal',
          sizeError: configSizeError(config),
          hasDirtyAssets: latest.hasDirtyAssets,
        }),
        send: () =>
          runDesignSave({
            eventId,
            steps: planDesignSave({ hasDraft: versionSourceRef.current.draft !== null, hasDirtyAssets: false, publish: false }),
            config,
            assets: latest.assetList,
            draft: versionSourceRef.current.draft,
            publishedId: versionSourceRef.current.published?.id,
            api: callApi,
            onDraft: (draft) => {
              if (mountedRef.current) setVersionSource({ ...versionSourceRef.current, draft });
            },
            onSaved: (assets) => {
              if (mountedRef.current) markSaved(latest.snapshot, assets);
            },
          }),
      };
    },
  });

  const handleSave = async (publish = false) => {
    setErrorMessage(null);
    const validation = validateEditorState(currentSnapshot);
    const config = designConfig(currentSnapshot);
    const dirtyAssets = previewAssets.filter((a) => a.dirty);
    const refusal = validation.valid
      ? (configSizeError(config) ?? packageAssetTotalError(dirtyAssets))
      : validation.errors[0]?.message || 'Validasi gagal';
    if (refusal) {
      setErrorMessage(refusal);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setAutosaveState({ status: 'idle' });
    try {
      // Never two saves in flight: the draft a running autosave writes is read from the refs below.
      await getScheduler().settle();
      const { draft, published } = versionSourceRef.current;
      if (!dirty && !draft && published) {
        showToast(publish ? 'Desain ini sudah tayang.' : 'Belum ada perubahan.');
        return;
      }
      const result = await runDesignSave({
        eventId,
        steps: planDesignSave({ hasDraft: draft !== null, hasDirtyAssets: dirtyAssets.length > 0, publish }),
        config,
        assets: assetList,
        draft,
        publishedId: published?.id,
        api: callApi,
        uploadAssets: async () => {
          let assets = previewAssets;
          await uploadStudioAssets(dirtyAssets, {
            endpoints,
            cache: stagedCacheFrom(stagedCacheRef),
            failure: 'Berkas desain gagal diunggah.',
            onStored: (batch, response) => {
              assets = markAssetsStored(assets, batch, response);
              markStored(batch, response);
            },
          });
          return currentAssetList(savedAssetsRef.current, assets, removedKeys);
        },
        onDraft: (next) => setVersionSource({ ...versionSourceRef.current, draft: next }),
        onSaved: (assets) => markSaved(currentSnapshot, assets),
      });
      if (!result.ok) {
        if (result.conflict) conflictRef.current = true;
        setErrorMessage(result.message);
        return;
      }
      if (result.published) {
        const { id, versionNo, eventStatus } = result.published;
        setVersionSource({ draft: null, published: { id, versionNo } });
        showToast(publishedMessage(versionNo, eventStatus));
      } else {
        showToast('Draf tersimpan. Undangan yang tayang belum berubah.');
      }
    } catch (error) {
      if (error instanceof UnauthorizedError || error instanceof AssetUploadUnauthorizedError) {
        router.push('/login');
        return;
      }
      setErrorMessage(userFacingError(error, 'Terjadi kesalahan saat menyimpan.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
      setAutosaveState({ status: 'idle' });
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
    designFiles,
    errorMessage,
    setErrorMessage,
    toastMessage,
    showToast,
    handleSave,
    versionSource,
    autosave: displayAutosaveStatus(autosaveState, { configDirty: designDirty, nameDirty: false, hasDirtyAssets }),
    versionLabel: designVersionLabel(versionSource),
    // Catalog only: the studio of an event shows none of these.
    newThemeCode: '',
    setNewThemeCode: noop,
    handleThumbnailUpload: async () => {},
    handleUseBgAsThumbnail: noop,
    handleDuplicate: async () => {},
  };
}
