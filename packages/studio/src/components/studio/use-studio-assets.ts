'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  assetKey,
  loadStoredAssets,
  markAssetsStored,
  mergeLoadedAssets,
  pruneRemovedKeys,
} from '../../utils/load-stored-assets';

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

export interface UseStudioAssetsOptions {
  initialAssets?: StudioAssetItem[];
  /** Address of a stored file; must keep its identity between renders. */
  assetFile: (id: string) => string;
  setErrorMessage: (message: string | null) => void;
  showToast: (text: string, type?: 'success' | 'error') => void;
}

const NOTHING_REMOVED: ReadonlySet<string> = new Set();

/** The files the studio holds: the stored ones it loads, and the ones picked here. */
export function useStudioAssets({ initialAssets, assetFile, setErrorMessage, showToast }: UseStudioAssetsOptions) {
  const [previewAssets, setPreviewAssets] = useState<LocalAssetBlob[]>([]);
  // Positions removed by the user, so a stored copy that finishes loading later doesn't return.
  const removedRef = useRef<ReadonlySet<string>>(NOTHING_REMOVED);
  const [removedKeys, setRemovedKeysState] = useState<ReadonlySet<string>>(NOTHING_REMOVED);
  const setRemovedKeys = useCallback((next: ReadonlySet<string>) => {
    removedRef.current = next;
    setRemovedKeysState(next);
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
    setRemovedKeys(pruneRemovedKeys(removedRef.current, stored));
    loadStoredAssets(stored, (url, init) => fetch(url, init), controller.signal, assetFile).then(({ loaded, failed }) => {
      if (controller.signal.aborted) return;
      storedAssetsStatusRef.current = failed > 0 ? 'failed' : 'ready';
      // Uploads made while loading win; assets removed while loading stay removed.
      setPreviewAssets((prev) => mergeLoadedAssets(prev, loaded, removedRef.current));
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
  }, [initialAssets, assetFile, setErrorMessage, showToast, setRemovedKeys]);

  const unmarkRemoved = useCallback(
    (slot: StudioAssetSlot, order: number) => {
      const key = assetKey(slot, order);
      if (removedRef.current.has(key)) setRemovedKeys(new Set([...removedRef.current].filter((k) => k !== key)));
    },
    [setRemovedKeys],
  );

  const putAsset = useCallback(
    (asset: LocalAssetBlob) => {
      unmarkRemoved(asset.slot, asset.order);
      setPreviewAssets((prev) => [...prev.filter((a) => !(a.slot === asset.slot && a.order === asset.order)), asset]);
    },
    [unmarkRemoved],
  );

  const upsertLocalAsset = useCallback(
    (slot: StudioAssetSlot, order: number, blob: Blob, name?: string) => putAsset({ slot, order, blob, name, dirty: true }),
    [putAsset],
  );

  /** Asset already stored on the server (edit-mode upload): shown in the preview, not re-uploaded on save. */
  const upsertSavedAsset = useCallback(
    (asset: { id: string; slot: StudioAssetSlot; order: number; blob: Blob; name?: string }) => putAsset({ ...asset, dirty: false }),
    [putAsset],
  );

  /**
   * Takes an asset out of the studio only; what happens to the stored copy is the caller's decision.
   * `keepStored`: only the local file goes, the stored one at that place is not marked removed.
   */
  const dropAsset = useCallback(
    (slot: StudioAssetSlot, order: number, keepStored = false) => {
      if (!keepStored) setRemovedKeys(new Set(removedRef.current).add(assetKey(slot, order)));
      setPreviewAssets((prev) => prev.filter((a) => !(a.slot === slot && a.order === order)));
    },
    [setRemovedKeys],
  );

  const markStored = useCallback((uploaded: readonly LocalAssetBlob[], response: unknown) => {
    setPreviewAssets((prev) => markAssetsStored(prev, uploaded, response));
  }, []);

  return {
    previewAssets,
    setPreviewAssets,
    /** Removed here: `slot:order` keys (see assetKey). */
    removedKeys,
    storedAssetsStatusRef,
    upsertLocalAsset,
    upsertSavedAsset,
    /** Puts a file back exactly as it was held, saved or not. */
    putAsset,
    dropAsset,
    markStored,
  };
}
