'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { sniffContentType } from '../../utils/asset-upload';
import { packageAssetTotalError } from '../../utils/package-assets';
import { PREVIEW_ASSET_LIMITS } from '../../utils/preview-assets';
import type { LocalAssetBlob, StudioAssetItem } from './use-studio-assets';
import type { StudioPersistence } from './use-studio-persistence';

export const MUSIC_TYPE_MESSAGE = 'Format lagu tidak didukung. Gunakan file MP3.';
export const MUSIC_SIZE_MESSAGE = 'Ukuran lagu maksimal 10 MB.';
export const MUSIC_ACCEPT = '.mp3,audio/mpeg';

export interface StudioMusicAsset {
  blob: Blob;
  name?: string;
  /** Not on the server yet: stored with the next save. */
  unsaved: boolean;
}

export type MusicCheck = { blob: Blob } | { error: string };

/** The first bytes decide: a renamed WAV or M4A would be refused by the API after the upload. */
export async function checkMusicFile(file: Blob): Promise<MusicCheck> {
  if (file.size > PREVIEW_ASSET_LIMITS.audioBytes) return { error: MUSIC_SIZE_MESSAGE };
  const head = await file
    .slice(0, 12)
    .arrayBuffer()
    .catch(() => new ArrayBuffer(0));
  if (sniffContentType(new Uint8Array(head)) !== 'audio/mpeg') return { error: MUSIC_TYPE_MESSAGE };
  // The preview only accepts this exact type, whatever the browser reported for the file.
  return { blob: file.type === 'audio/mpeg' ? file : file.slice(0, file.size, 'audio/mpeg') };
}

const isMusic = (a: { slot: string; order: number }) => a.slot === 'music' && a.order === 0;

interface UseMusicAssetOptions {
  initialAssets?: StudioAssetItem[];
  /** How a new song gets stored, shown right after it is picked. */
  savedHint?: string;
  persistence: Pick<
    StudioPersistence,
    'previewAssets' | 'upsertLocalAsset' | 'upsertSavedAsset' | 'removeLocalAsset' | 'setErrorMessage' | 'showToast'
  >;
}

/**
 * The template's one song. Unlike photos, which get a new position on every upload, the song has
 * a fixed place that the published template plays too. So a new song stays in the studio, where
 * it can be heard in the preview, until the template is saved.
 */
export function useMusicAsset({
  initialAssets,
  persistence,
  savedHint = 'Pilih “Simpan draft” di menu ⋯ supaya tersimpan.',
}: UseMusicAssetOptions) {
  const { previewAssets, upsertLocalAsset, upsertSavedAsset, removeLocalAsset, setErrorMessage, showToast } = persistence;
  const [checking, setChecking] = useState(false);
  const busyRef = useRef(false);
  /** The stored song an unsaved one replaced, to go back to when that one is dropped. */
  const replacedRef = useRef<(LocalAssetBlob & { id: string }) | null>(null);

  const current = useMemo(() => previewAssets.find(isMusic), [previewAssets]);
  const music = useMemo<StudioMusicAsset | null>(
    () => (current ? { blob: current.blob, name: current.name, unsaved: Boolean(current.dirty) } : null),
    [current],
  );

  const setMusic = useCallback(
    async (file: File): Promise<boolean> => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setChecking(true);
      setErrorMessage(null);
      try {
        const checked = await checkMusicFile(file);
        const error =
          'error' in checked
            ? checked.error
            : packageAssetTotalError([...previewAssets.filter((a) => !isMusic(a)), checked]);
        if (error || 'error' in checked) {
          setErrorMessage(error);
          return false;
        }
        if (current && !current.dirty) {
          replacedRef.current = current.id ? { ...current, id: current.id } : null;
        }
        upsertLocalAsset('music', 0, checked.blob, file.name || 'lagu.mp3');
        showToast(`Lagu dipasang. ${savedHint}`);
        return true;
      } finally {
        busyRef.current = false;
        setChecking(false);
      }
    },
    [current, previewAssets, savedHint, upsertLocalAsset, setErrorMessage, showToast],
  );

  /** Drops an unsaved song (the stored one returns), or deletes the stored song on the server. */
  const removeMusic = useCallback(() => {
    if (!current) return;
    if (current.dirty) {
      const replaced = replacedRef.current;
      replacedRef.current = null;
      if (replaced) {
        upsertSavedAsset(replaced);
        showToast('Lagu baru dibatalkan. Lagu lama dipakai lagi.');
        return;
      }
      removeLocalAsset('music', 0);
      const storedNotShown = (initialAssets ?? []).some(isMusic);
      showToast(storedNotShown ? 'Lagu baru dibatalkan. Muat ulang halaman untuk melihat lagu lama.' : 'Lagu dihapus.');
      return;
    }
    removeLocalAsset('music', 0);
    showToast('Lagu dihapus.');
  }, [current, initialAssets, removeLocalAsset, upsertSavedAsset, showToast]);

  return { music, checking, setMusic, removeMusic };
}
