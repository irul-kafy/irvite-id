'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fileMoves, settleFiles, type FileSwap } from '../../utils/file-steps';
import { assetKey, loadStoredAssets } from '../../utils/load-stored-assets';
import { buildOrigin, originChanges, planReset, type OriginChanges, type ResetPart } from '../../utils/origin-diff';
import { blockLabel } from '../../utils/studio-blocks';
import type { StudioAction, StudioState } from '../../utils/studio-reducer';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';
import type { LocalAssetBlob, StudioAssetItem } from './use-studio-assets';
import type { StudioPersistence } from './use-studio-persistence';

/** The design an event started from, as the server stores it. */
export interface StudioOrigin {
  /** Its template; null when that was deleted. */
  name: string | null;
  config: TemplateConfigV1;
  assets: StudioAssetItem[];
}

interface UseOriginResetOptions {
  origin?: StudioOrigin | null;
  /** The design as the studio opened it. */
  opened: TemplateConfigV1;
  state: Pick<StudioState, 'snapshot' | 'past' | 'future'>;
  dispatch: (action: StudioAction) => void;
  persistence: Pick<StudioPersistence, 'designFiles' | 'previewAssets' | 'saving' | 'showToast'>;
  assetFile: (id: string) => string;
}

export interface OriginReset {
  changes: OriginChanges;
  disabled: boolean;
  reset: (part: ResetPart) => void;
}

const FILES_FAILED = 'Berkas desain asal gagal dimuat. Desain belum berubah. Coba lagi.';

/**
 * Compares the design with the one it started from and puts parts of it back. A reset is one step
 * in the history; the files it swaps follow that step on undo and redo. Null without an origin.
 */
export function useOriginReset({
  origin: stored,
  opened,
  state: { snapshot, past, future },
  dispatch,
  persistence,
  assetFile,
}: UseOriginResetOptions): OriginReset | null {
  const { designFiles, previewAssets, saving, showToast } = persistence;
  const [origin] = useState(() => (stored ? buildOrigin(stored, opened) : null));
  const [busy, setBusy] = useState(false);
  const { config } = snapshot;
  const fileIds = designFiles?.ids;
  const changes = useMemo(
    () => (origin && fileIds ? originChanges(config, fileIds, origin) : null),
    [origin, config, fileIds],
  );

  // Files of each reset, by the config it made; they move whenever the history crosses that step.
  const [steps] = useState(() => new WeakMap<TemplateConfigV1, FileSwap[]>());
  const shownRef = useRef(snapshot);
  useEffect(() => {
    const from = shownRef.current;
    if (from === snapshot || !designFiles) return;
    shownRef.current = snapshot;
    const moves = fileMoves([...past, snapshot, ...future], from, snapshot, steps);
    for (const { slot, order, asset } of settleFiles(previewAssets, moves)) {
      if (asset) designFiles.put(asset);
      else designFiles.drop(slot, order);
    }
  }, [snapshot, past, future, steps, previewAssets, designFiles]);

  const latestRef = useRef({ config, fileIds, previewAssets });
  useEffect(() => {
    latestRef.current = { config, fileIds, previewAssets };
  }, [config, fileIds, previewAssets]);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(
    async (part: ResetPart) => {
      if (!origin) return;
      const fetched = new Map<string, LocalAssetBlob>();
      for (;;) {
        // Planned again after every load: the design can be edited while a file is on its way.
        const now = latestRef.current;
        const plan = planReset(now.config, now.fileIds ?? new Map(), origin, part);
        if (!plan.ok) {
          showToast(plan.message, 'error');
          return;
        }
        const missing: StudioAssetItem[] = [];
        const held = (item: StudioAssetItem | null): LocalAssetBlob | null => {
          if (!item) return null;
          const known = now.previewAssets.find((a) => a.id === item.id && !a.dirty) ?? fetched.get(item.id);
          if (!known) missing.push(item);
          return known ? { ...known, slot: item.slot, order: item.order } : null;
        };
        const swaps = plan.files.map(({ slot, order, asset }): FileSwap => {
          const id = now.fileIds?.get(assetKey(slot, order));
          const before =
            now.previewAssets.find((a) => a.slot === slot && a.order === order) ??
            held(id === undefined ? null : { id, slot, order, mimeType: '' });
          return { slot, order, before, after: held(asset) };
        });
        if (missing.length === 0) {
          steps.set(plan.config, swaps);
          dispatch({ type: 'updateConfig', recipe: () => plan.config });
          showToast(`${doneText(part, origin.config)} Urungkan dengan Ctrl+Z.`);
          return;
        }
        const { loaded, failed } = await loadStoredAssets(missing, (url, init) => fetch(url, init), undefined, assetFile);
        if (!mountedRef.current) return;
        if (failed > 0) {
          showToast(FILES_FAILED, 'error');
          return;
        }
        for (const asset of loaded) if (asset.id) fetched.set(asset.id, asset);
      }
    },
    [origin, steps, dispatch, showToast, assetFile],
  );

  if (!changes) return null;
  return {
    changes,
    disabled: busy || saving,
    reset: (part) => {
      if (busy || saving) return;
      if (part.kind === 'all' && !window.confirm(resetAllQuestion(stored?.name ?? null))) return;
      setBusy(true);
      void run(part).finally(() => {
        if (mountedRef.current) setBusy(false);
      });
    },
  };
}

function resetAllQuestion(name: string | null): string {
  return `Kembalikan seluruh desain ke ${name ?? 'desain asal'}? Semua ubahan di desain ini diganti. Data acara dan foto tambahan di Aset tetap ada, dan langkah ini masih bisa diurungkan.`;
}

function doneText(part: ResetPart, origin: TemplateConfigV1): string {
  if (part.kind === 'all') return 'Seluruh desain dikembalikan ke asalnya.';
  if (part.kind === 'style') return 'Gaya dikembalikan ke asalnya.';
  if (part.kind === 'music') return 'Lagu dikembalikan ke asalnya.';
  const block = origin.blocks?.find((b) => b.id === part.id);
  return `${block ? blockLabel(block) : 'Bagian'} dikembalikan ke asalnya.`;
}
