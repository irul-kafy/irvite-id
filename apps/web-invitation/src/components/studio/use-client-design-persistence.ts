'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UnauthorizedError, useDraftAutosave } from 'studio/components/studio/use-draft-autosave';
import { useStudioAssets, type StudioAssetSlot } from 'studio/components/studio/use-studio-assets';
import { useStudioNotices, useUnsavedWarning } from 'studio/components/studio/use-studio-notices';
import {
  callApi,
  type DesignFiles,
  type StudioPersistence,
  type StudioPersistenceOptions,
} from 'studio/components/studio/use-studio-persistence';
import {
  AssetUploadUnauthorizedError,
  stagedCacheFrom,
  type StagedUploadCache,
} from 'studio/utils/asset-upload';
import { decideAutosave, displayAutosaveStatus } from 'studio/utils/autosave';
import { assetKey, markAssetsStored } from 'studio/utils/load-stored-assets';
import { configSizeError, packageAssetTotalError } from 'studio/utils/package-assets';
import { blobRevision } from 'studio/utils/preview-assets';
import { studioEndpoints } from 'studio/utils/studio-target';
import type { EditingSource } from 'studio/utils/studio-versions';
import {
  buildTemplatePayload,
  isEditorDirty,
  validateEditorState,
  type EditorSnapshot,
  type TemplateConfigV1,
} from 'studio/utils/template-studio-model';
import { uploadStudioAssets } from 'studio/utils/upload-studio-assets';
import { userFacingError } from 'studio/utils/user-facing-error';

interface DesignAssetRef {
  slot: string;
  order: number;
  assetId: string;
}

const NO_VERSIONS: EditingSource = { draft: null, published: null };
const designConfig = (snapshot: EditorSnapshot): TemplateConfigV1 =>
  buildTemplatePayload(snapshot, 'edit', 'GENERIC').config;
const noop = () => {};

function assetListKey(assets: readonly DesignAssetRef[]): string {
  return [...assets]
    .sort((a, b) => (a.slot === b.slot ? a.order - b.order : a.slot.localeCompare(b.slot)))
    .map((a) => `${a.slot}:${a.order}=${a.assetId}`)
    .join('|');
}

function assetListChanged(a: readonly DesignAssetRef[], b: readonly DesignAssetRef[]): boolean {
  return assetListKey(a) !== assetListKey(b);
}

function currentAssetList(
  saved: readonly DesignAssetRef[],
  preview: ReadonlyArray<{ id?: string; slot: string; order: number }>,
  removedKeys: ReadonlySet<string>,
): DesignAssetRef[] {
  const byPos = new Map<string, DesignAssetRef>();
  for (const item of saved) {
    const key = assetKey(item.slot, item.order);
    if (!removedKeys.has(key)) byPos.set(key, item);
  }
  for (const item of preview) {
    if (!item.id) continue;
    const key = assetKey(item.slot, item.order);
    if (!removedKeys.has(key)) {
      byPos.set(key, { slot: item.slot, order: item.order, assetId: item.id });
    }
  }
  return [...byPos.values()].sort((a, b) =>
    a.slot === b.slot ? a.order - b.order : a.slot.localeCompare(b.slot),
  );
}

interface SaveResult {
  ok: boolean;
  conflict?: boolean;
  message?: string;
  published?: { id: string; versionNo: number; eventStatus: string };
}

async function saveClientDesign(opts: {
  eventId: string;
  config: TemplateConfigV1;
  assets: DesignAssetRef[];
  draft: EditingSource['draft'];
  publishedId?: string;
  publish: boolean;
  uploadAssets?: () => Promise<DesignAssetRef[]>;
  onDraft: (draft: NonNullable<EditingSource['draft']>) => void;
  onSaved: (assets: DesignAssetRef[]) => void;
}): Promise<SaveResult> {
  const base = `/api/client/events/${encodeURIComponent(opts.eventId)}/design`;
  let draft = opts.draft;

  if (!draft) {
    const created = await callApi(`${base}/draft`, 'POST', {
      from: 'current',
      ...(opts.publishedId ? { expectedPublishedId: opts.publishedId } : {}),
    });
    if (created.status === 409) {
      return {
        ok: false,
        conflict: true,
        message: 'Desain baru saja diubah di tab lain. Muat ulang halaman ini.',
      };
    }
    if (!created.ok) {
      return {
        ok: false,
        message: typeof created.data?.message === 'string' && created.data.message
          ? created.data.message
          : 'Draf desain belum bisa dibuat.',
      };
    }
    const createdData = created.data as { id: string; versionNo: number; updatedAt: string };
    draft = { id: createdData.id, versionNo: createdData.versionNo, updatedAt: createdData.updatedAt };
    opts.onDraft(draft);
  }

  let finalAssets = opts.assets;
  if (opts.uploadAssets) {
    finalAssets = await opts.uploadAssets();
  }

  const saved = await callApi(`${base}/draft`, 'PATCH', {
    config: opts.config,
    assets: finalAssets,
    expectedUpdatedAt: draft.updatedAt,
  });
  if (saved.status === 409) {
    return {
      ok: false,
      conflict: true,
      message: 'Desain telah diubah di perangkat lain. Muat ulang halaman agar tidak menimpa.',
    };
  }
  if (!saved.ok) {
    return {
      ok: false,
      message: typeof saved.data?.message === 'string' && saved.data.message
        ? saved.data.message
        : 'Draf desain gagal disimpan.',
    };
  }
  const savedData = saved.data as { id: string; versionNo: number; updatedAt: string };
  draft = { id: savedData.id, versionNo: savedData.versionNo, updatedAt: savedData.updatedAt };
  opts.onDraft(draft);
  opts.onSaved(finalAssets);

  if (!opts.publish) return { ok: true };

  const pub = await callApi(`${base}/draft/publish`, 'POST', {
    expectedUpdatedAt: draft.updatedAt,
  });
  if (pub.status === 409) {
    return {
      ok: false,
      conflict: true,
      message: 'Desain telah diubah di perangkat lain. Muat ulang halaman.',
    };
  }
  if (!pub.ok) {
    return {
      ok: false,
      message: typeof pub.data?.message === 'string' && pub.data.message
        ? pub.data.message
        : 'Desain belum bisa disimpan sebagai versi aktif.',
    };
  }
  const pubData = pub.data as { id: string; versionNo: number; eventStatus: string };
  return { ok: true, published: pubData };
}

/** Persistence hook for the client Studio in web-invitation (/api/client/events/:id/design). */
export function useClientDesignPersistence({
  target,
  initialAssets,
  initialSnapshot: initialSnapshotArg,
  snapshot: currentSnapshot,
  router,
  initialVersions,
}: StudioPersistenceOptions): StudioPersistence {
  const eventId = target.kind === 'event' ? target.eventId : '';
  const apiPrefix = target.kind === 'event' && target.apiPrefix ? target.apiPrefix : '/api/client/events';
  const [endpoints] = useState(() => studioEndpoints({ kind: 'event', eventId, apiPrefix }));
  const [versionSource, setVersionSourceState] = useState<EditingSource>(initialVersions ?? NO_VERSIONS);
  const [initialSnapshot, setInitialSnapshotState] = useState(initialSnapshotArg);
  const [savedAssets, setSavedAssetsState] = useState<readonly DesignAssetRef[]>(() =>
    (initialAssets ?? []).map(({ id, slot, order }) => ({ slot, order, assetId: id })),
  );
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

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
  const { previewAssets, removedKeys, upsertLocalAsset, upsertSavedAsset, putAsset, dropAsset, markStored } =
    useStudioAssets({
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

  const shownIdsRef = useRef(new Set<string>());
  useEffect(() => {
    for (const asset of previewAssets) if (asset.id) shownIdsRef.current.add(asset.id);
  }, [previewAssets]);

  const removeLocalAsset = useCallback(
    (slot: StudioAssetSlot, order: number) => {
      const at = (a: { slot: string; order: number }) => a.slot === slot && a.order === order;
      const stored = savedAssetsRef.current.find(at);
      const keepStored = Boolean(
        previewAssets.find(at)?.dirty && stored && !shownIdsRef.current.has(stored.assetId),
      );
      dropAsset(slot, order, keepStored);
    },
    [previewAssets, dropAsset],
  );

  const redirectToLogin = useCallback(() => {
    const back = encodeURIComponent(`/undangan-saya/${eventId}/studio`);
    router.push(`/masuk?kembali=${back}`);
  }, [eventId, router]);

  const latestRef = useRef({ snapshot: currentSnapshot, assetList, hasDirtyAssets });
  useEffect(() => {
    latestRef.current = { snapshot: currentSnapshot, assetList, hasDirtyAssets };
  }, [currentSnapshot, assetList, hasDirtyAssets]);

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
        send: async () => {
          const res = await saveClientDesign({
            eventId,
            config,
            assets: latest.assetList,
            draft: versionSourceRef.current.draft,
            publishedId: versionSourceRef.current.published?.id,
            publish: false,
            onDraft: (draft) => {
              if (mountedRef.current) setVersionSource({ ...versionSourceRef.current, draft });
            },
            onSaved: (assets) => {
              if (mountedRef.current) markSaved(latest.snapshot, assets);
            },
          });
          if (!res.ok) {
            return {
              ok: false,
              conflict: Boolean(res.conflict),
              message: res.message ?? 'Gagal menyimpan.',
            };
          }
          return { ok: true };
        },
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
      await getScheduler().settle();
      const { draft, published } = versionSourceRef.current;
      if (!dirty && !draft && published) {
        showToast(publish ? 'Desain ini sudah tayang.' : 'Belum ada perubahan.');
        return;
      }
      const result = await saveClientDesign({
        eventId,
        config,
        assets: assetList,
        draft,
        publishedId: published?.id,
        publish,
        uploadAssets:
          dirtyAssets.length > 0
            ? async () => {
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
              }
            : undefined,
        onDraft: (next) => setVersionSource({ ...versionSourceRef.current, draft: next }),
        onSaved: (assets) => markSaved(currentSnapshot, assets),
      });
      if (!result.ok) {
        if (result.conflict) conflictRef.current = true;
        setErrorMessage(result.message ?? 'Desain gagal disimpan.');
        return;
      }
      if (result.published) {
        const { id, versionNo, eventStatus } = result.published;
        setVersionSource({ draft: null, published: { id, versionNo } });
        showToast(
          eventStatus === 'PUBLISHED'
            ? `Desain v${versionNo} tayang dan langsung terlihat tamu.`
            : `Desain v${versionNo} disimpan. Aktifkan undangan supaya bisa dibuka tamu.`,
        );
      } else {
        showToast('Draf tersimpan.');
      }
    } catch (error) {
      if (error instanceof UnauthorizedError || error instanceof AssetUploadUnauthorizedError) {
        redirectToLogin();
        return;
      }
      setErrorMessage(userFacingError(error, 'Terjadi kesalahan saat menyimpan.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
      setAutosaveState({ status: 'idle' });
    }
  };

  const versionLabel = versionSource.draft
    ? `Draf v${versionSource.draft.versionNo}`
    : versionSource.published
      ? `Versi v${versionSource.published.versionNo}`
      : 'Draf';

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
    versionLabel,
    newThemeCode: '',
    setNewThemeCode: noop,
    handleThumbnailUpload: async () => {},
    handleRemoveThumbnail: noop,
    handleUseBgAsThumbnail: noop,
    handleDuplicate: async () => {},
  };
}
